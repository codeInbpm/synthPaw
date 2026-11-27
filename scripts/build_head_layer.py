"""从 Codex v1 图集提取「头部图层」，供宠物做真正的转头动作。

思路（对 chibi 立绘成立）：头部与身体在颜色上分界清楚 —— 头发/皮肤在上，衣服在下。
所以先找身体主色（底部 35% 的众数色），再自上而下扫描，第一行「身体主色占比 > 55%」
即为颈部线 neckY；把 neckY 以上的所有不透明像素切成头层，并向下多留 2px 重叠，
避免转头时露缝。

对头部与身体同色相连的模型（如耿鬼），neckY 检测会失败，脚本直接跳过该模型，
运行时自动退回整体变换，不会坏效果。

用法：
  python scripts/build_head_layer.py public/models/shinchan
  python scripts/build_head_layer.py public/models/shinchan --rows 0,1,6,8
输出：
  <dir>/head.webp        同尺寸透明图层
  <dir>/head-pivot.txt   颈部轴心 "x%,y%"，填进 meta.json 的 headPivot
"""

import sys, os, argparse
from collections import Counter, deque
from PIL import Image

CELL_W, CELL_H = 192, 208
TOP_BAND = 0.42       # 取样头部颜色：bbox 顶部 42%
BODY_BAND = 0.55      # 取样身体颜色：bbox 55% 以下
COLOR_SHARE = 0.03    # 颜色占比低于此值忽略（抗抗锯齿噪点）
NECK_RATIO = 0.50     # 该行身体主色占比超过此值即判定为身体
OVERLAP = 2           # 头层向下多留的像素，盖住接缝
COLLAR_BAND = 7       # 颈口带高度：挖空区这段用领口色补底


def quant(c):
    return (c[0] >> 4 << 4, c[1] >> 4 << 4, c[2] >> 4 << 4)


def body_palette(cell, bbox):
    """身体主色 = 下半身主色 减去 头部主色（避免头发/皮肤被当成衣服）。"""
    x0, y0, x1, y1 = bbox
    h = y1 - y0
    px = cell.load()
    top, bot = Counter(), Counter()
    for y in range(y0, int(y0 + h * TOP_BAND)):
        for x in range(x0, x1):
            if px[x, y][3] > 16:
                top[quant(px[x, y])] += 1
    for y in range(int(y0 + h * BODY_BAND), y1):
        for x in range(x0, x1):
            if px[x, y][3] > 16:
                bot[quant(px[x, y])] += 1
    tt = sum(top.values()) or 1
    bt = sum(bot.values()) or 1
    head_colors = [c for c, n in top.most_common(8) if n / tt > COLOR_SHARE]
    return [c for c, n in bot.most_common(8)
            if n / bt > COLOR_SHARE and not near(c, head_colors, 26)]


def near(c, palette, tol=24):
    return any(abs(c[0] - p[0]) <= tol and abs(c[1] - p[1]) <= tol and abs(c[2] - p[2]) <= tol
               for p in palette)


def find_neck(cell, bbox, palette):
    x0, y0, x1, y1 = bbox
    px = cell.load()
    h = y1 - y0
    for y in range(int(y0 + h * 0.35), y1):
        xs = [x for x in range(x0, x1) if px[x, y][3] > 16]
        if not xs:
            continue
        body = sum(1 for x in xs if near(quant(px[x, y]), palette))
        if body / len(xs) > NECK_RATIO:
            return y
    return None


def head_palette(cell, bbox):
    """头部主色：bbox 顶部 42% 的常见颜色（头发、皮肤、眼白）。"""
    x0, y0, x1, y1 = bbox
    h = y1 - y0
    px = cell.load()
    cnt = Counter()
    for y in range(y0, int(y0 + h * TOP_BAND)):
        for x in range(x0, x1):
            if px[x, y][3] > 16:
                cnt[quant(px[x, y])] += 1
    total = sum(cnt.values()) or 1
    return [c for c, n in cnt.most_common(10) if n / total > COLOR_SHARE]


def collar_color(cell, cut, x0, x1):
    """取颈部线下方衣领的代表色，用于补掉挖空后露出的洞。"""
    px = cell.load()
    vals = []
    for y in range(cut, min(CELL_H, cut + 8)):
        for x in range(max(0, x0), min(CELL_W, x1)):
            if px[x, y][3] > 200:
                vals.append(px[x, y][:3])
    if not vals:
        return (0, 0, 0, 0)
    vals.sort(key=lambda c: c[0] + c[1] + c[2])
    return vals[len(vals) // 2] + (255,)


def dilate(mask, w, h, steps=1):
    """向外扩 n 像素。用于挖空时多削一圈，把原图的半透明描边一起削掉，避免转后留下白边。"""
    cur = mask
    for _ in range(steps):
        nxt = [[cur[x][y] for y in range(h)] for x in range(w)]
        for x in range(w):
            for y in range(h):
                if cur[x][y]:
                    continue
                if (x and cur[x - 1][y]) or (x + 1 < w and cur[x + 1][y]) or \
                   (y and cur[x][y - 1]) or (y + 1 < h and cur[x][y + 1]):
                    nxt[x][y] = True
        cur = nxt
    return cur


def fill_holes(mask, w, h):
    """把 mask 内部空洞（眼睛、嘴）补上：从四边泛洪外部，剩下没被淹的即内部。"""
    outside = [[False] * h for _ in range(w)]
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if not mask[x][y] and not outside[x][y]:
                outside[x][y] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not mask[x][y] and not outside[x][y]:
                outside[x][y] = True
                q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not mask[nx][ny] and not outside[nx][ny]:
                outside[nx][ny] = True
                q.append((nx, ny))
    for x in range(w):
        for y in range(h):
            if not outside[x][y]:
                mask[x][y] = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('--rows', default='')
    a = ap.parse_args()
    only = {int(x) for x in a.rows.split(',') if x.strip() != ''}

    im = Image.open(os.path.join(a.dir, 'spritesheet.webp')).convert('RGBA')
    cols, rows = im.width // CELL_W, im.height // CELL_H
    head = Image.new('RGBA', im.size, (0, 0, 0, 0))
    body = im.copy()
    necks, centers = [], []
    table = []
    for r in range(rows):
        info = []
        for c in range(cols):
            if only and r not in only:
                continue
            box = (c * CELL_W, r * CELL_H, (c + 1) * CELL_W, (r + 1) * CELL_H)
            cell = im.crop(box)
            bb = cell.getbbox()
            if not bb:
                continue
            pal = body_palette(cell, bb)
            neck = find_neck(cell, bb, pal)
            if neck is None:
                continue
            sp = cell.load()
            cut = min(CELL_H, neck + OVERLAP)
            head_pal = head_palette(cell, bb)
            keep = [[False] * CELL_H for _ in range(CELL_W)]
            for y in range(0, cut):
                for x in range(CELL_W):
                    if sp[x, y][3] > 16 and near(quant(sp[x, y]), head_pal, 30):
                        keep[x][y] = True
            fill_holes(keep, CELL_W, CELL_H)
            mxs = [x for x in range(CELL_W) for y in range(CELL_H) if keep[x][y]]
            mys = [y for y in range(CELL_H) for x in range(CELL_W) if keep[x][y]]
            if not mxs or not mys:
                continue

            out = Image.new('RGBA', (CELL_W, CELL_H), (0, 0, 0, 0))
            op = out.load()

            # 领口色：颈部线下方、头块横向范围内的不透明像素中位数
            collar = collar_color(cell, cut, min(mxs), max(mxs))

            # 身体层：把头挖空（多削 2px 带走原图半透明描边），颈口带用领口色补底
            hole = dilate(keep, CELL_W, CELL_H, 2)

            # 头层覆盖「挖空区」的全部非全透明像素 —— 这样 0° 时合成结果与原图逐像素一致
            for y in range(CELL_H):
                for x in range(CELL_W):
                    if hole[x][y] and sp[x, y][3] > 0:
                        op[x, y] = sp[x, y]
            bp = body.load()
            for y in range(CELL_H):
                for x in range(CELL_W):
                    if not hole[x][y]:
                        continue
                    if y >= cut - COLLAR_BAND and op[x, y][3] >= 250:
                        # 颈口带：头转开时要露领口色（红），不是背景空洞；
                        # 头层不透明像素会把它完全盖住，所以 0° 时看不出来
                        bp[box[0] + x, box[1] + y] = collar
                    else:
                        bp[box[0] + x, box[1] + y] = (0, 0, 0, 0)
            head.paste(out, (box[0], box[1]))
            # 轴心取头块包围盒中心 + 下颌下沿，避免被「手放下巴」这类姿势带偏
            cx = (min(mxs) + max(mxs)) / 2
            necks.append(max(mys))
            centers.append(cx)
            info.append((c, neck, round(cx, 1)))
        if info:
            table.append((r, info))

    if not necks:
        print('no head found (模型头身同色)，跳过')
        return
    head.save(os.path.join(a.dir, 'head.webp'), 'WEBP', lossless=True, method=6)
    body.save(os.path.join(a.dir, 'body.webp'), 'WEBP', lossless=True, method=6)
    necks.sort()
    centers.sort()
    neck_y = necks[len(necks) // 2] + 1
    cx = centers[len(centers) // 2]
    pivot = f"{round(cx / CELL_W * 100, 1)}% {round(neck_y / CELL_H * 100, 1)}%"
    with open(os.path.join(a.dir, 'head-pivot.txt'), 'w', encoding='utf-8') as f:
        f.write(pivot + '\n')

    print(f"atlas {im.size}  cells {cols}x{rows}  rows={sorted(only) or 'all'}")
    for r, info in table:
        print(f"  r{r}: " + '  '.join(f"c{c} neck={n} cx={x}" for c, n, x in info))
    print('pivot:', pivot)


if __name__ == '__main__':
    main()
