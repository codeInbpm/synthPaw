"""从 Codex v1 图集提取「头部图层」，供宠物做真正的转头动作。

思路（对 chibi 立绘成立）：头部与身体在颜色上分界清楚 —— 头发/皮肤在上，衣服在下。
所以先找身体主色（底部 35% 的众数色），再自上而下扫描，第一行「身体主色占比 > 55%」
即为颈部线 neckY；把 neckY 以上的所有不透明像素切成头层，并向下多留 2px 重叠，
避免转头时露缝。

对头部与身体同色相连的模型（如耿鬼），neckY 检测会失败，脚本直接跳过该模型，
运行时自动退回整体变换，不会坏效果。

对「脸与身体同色」（如白猫、白连帽衫）的模型，颜色分界法会失效。这时用几何法：
  --neck Y     所有帧共用同一条切分线（不逐帧检测，避免帧间头部大小跳动）
  --xmin/--xmax 头部横向范围（挡掉紧贴头部的显示器、道具）
  --pivot     手动指定轴心（否则取头块包围盒中心 + 颈线）
  --palette   手动指定头部主色 #rrggbb,#rrggbb（覆盖自动取样）

用法：
  python scripts/build_head_layer.py public/models/shinchan
  python scripts/build_head_layer.py public/models/shinchan --rows 0,1,6,8
  python scripts/build_head_layer.py public/models/maguang --neck 103 --pivot 49.5,49.5
  python scripts/build_head_layer.py public/models/office-cat-v1-1-r3 \
      --neck 112 --xmin 30 --xmax 112 --pivot 40,56
输出：
  <dir>/head.webp        同尺寸透明图层
  <dir>/body.webp        挖空头部的身体图层
  <dir>/head-pivot.txt   颈部轴心 "x%,y%"，填进 index.json 的 headPivot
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


def flood_region(cell, seed, cut, wall, xmin, xmax, erode=1):
    """从头内部种子点泛洪，遇「暗色描边」即停 —— 得到干净的头内部（含毛发暗部）。

    颜色白名单法对「脸与身体同色 + 头周有描边」的模型会漏掉毛发阴影，
    漏掉的部分留在身体层上，转头时就成了一条「上一个头」的描边残影。
    描边是闭合的，泛洪天然止于轮廓，比调色板稳。
    """
    px = cell.load()
    # 可通行图：亮且不透明。像素画的描边是抖动的，1px 亮缝足以让泛洪漏进
    # 旁边的显示器/桌子 —— 先腐蚀一遍把细缝切断，头内部（大面积）几乎不受影响。
    free = [[False] * CELL_H for _ in range(CELL_W)]
    for y in range(CELL_H):
        for x in range(CELL_W):
            p = px[x, y]
            free[x][y] = p[3] > 16 and 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2] >= wall
    for _ in range(erode):
        nxt = [[free[x][y] and 0 < x < CELL_W - 1 and 0 < y < CELL_H - 1
                and free[x - 1][y] and free[x + 1][y] and free[x][y - 1] and free[x][y + 1]
                for y in range(CELL_H)] for x in range(CELL_W)]
        free = nxt
    seen = [[False] * CELL_H for _ in range(CELL_W)]
    sx, sy = seed
    if not (0 <= sx < CELL_W and 0 <= sy < cut) or not free[sx][sy]:
        # 种子落点因帧位移/被眼睛压住而不可通行：就近找一个可通行像素
        best = None
        for dy in range(-8, 9):
            for dx in range(-8, 9):
                nx, ny = sx + dx, sy + dy
                if 0 <= nx < CELL_W and 0 <= ny < cut and free[nx][ny]:
                    d = dx * dx + dy * dy
                    if best is None or d < best[0]:
                        best = (d, nx, ny)
        if best is None:
            return None
        sx, sy = best[1], best[2]
    seen[sx][sy] = True
    q = deque([(sx, sy)])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if not (0 <= nx < CELL_W and 0 <= ny < cut):
                continue
            if not (xmin <= nx < xmax) or seen[nx][ny]:
                continue
            if not free[nx][ny]:
                continue
            seen[nx][ny] = True
            q.append((nx, ny))
    return seen


def keep_largest(mask, w, h):
    """只保留最大连通块。

    颜色的锅：黑发与「黑色描边的一切」同色，笔电边缘、椅子扶手会被一并判成头，
    转头时就变成粘在头上的碎片。头永远是画面里最大的一块，按连通性筛掉别的。
    """
    seen = [[False] * h for _ in range(w)]
    best = []
    for x in range(w):
        for y in range(h):
            if not mask[x][y] or seen[x][y]:
                continue
            comp = []
            q = deque([(x, y)])
            seen[x][y] = True
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = cx + dx, cy + dy
                    if 0 <= nx < w and 0 <= ny < h and mask[nx][ny] and not seen[nx][ny]:
                        seen[nx][ny] = True
                        q.append((nx, ny))
            if len(comp) > len(best):
                best = comp
    out = [[False] * h for _ in range(w)]
    for cx, cy in best:
        out[cx][cy] = True
    return out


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


def parse_hex(s):
    s = s.strip().lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('--rows', default='')
    ap.add_argument('--neck', type=int, default=None, help='固定切分线 y（像素），所有帧共用')
    ap.add_argument('--xmin', type=int, default=0)
    ap.add_argument('--xmax', type=int, default=CELL_W)
    ap.add_argument('--pivot', default='', help='固定轴心 "x%,y%"')
    ap.add_argument('--palette', default='', help='手动头部主色 #rrggbb,#rrggbb')
    ap.add_argument('--tol', type=int, default=30)
    ap.add_argument('--erase', type=int, default=2, help='挖空时外扩像素，需盖住原描边')
    ap.add_argument('--head-grow', type=int, default=2, help='头层轮廓外扩（含原描边）')
    ap.add_argument('--body-grow', type=int, default=7, help='身体挖空半径，比 head-grow 大才不留残影')
    ap.add_argument('--fill-color', default='',
                    help='挖空区统一填这个颜色（#rrggbb）。整身同色的角色用它，比 smear 干净')
    ap.add_argument('--smear', action='store_true',
                    help='挖空区用「同列向下最近的实心像素」补色：头转开时露的是身体/道具本色，不是透明或一整块纯色')
    ap.add_argument('--exclude-circle', default='',
                    help='排除圆形区域 "cx,cy,r"：头层不含它、身体也不挖它，保持静止。'
                         '给「抱在肩上/贴在身旁、不该随头转」的挂件（如抱着的玩偶头）用')
    ap.add_argument('--include', default='',
                    help='强制并入头层的矩形 "x0,y0,x1,y1"（可多个用 ; 分隔）。'
                         '给「暗色通道开口通到轮廓外、fill_holes 填不上」的区域用，'
                         '否则那里会在头层留个透明洞')
    ap.add_argument('--connect', action='store_true', help='颜色法只保留最大连通块（剔除同色道具）')
    ap.add_argument('--seed', default='', help='泛洪模式：头内部种子点 "x,y"（像素）')
    ap.add_argument('--wall', type=float, default=60, help='泛洪模式：亮度低于此值视为描边墙')
    ap.add_argument('--pad-fill', action='store_true',
                    help='挖空区填领口色而非透明：头转开后露肤色/衣色，不露棋盘格')
    ap.add_argument('--collar', type=int, default=COLLAR_BAND)
    a = ap.parse_args()
    only = {int(x) for x in a.rows.split(',') if x.strip() != ''}

    fixed_neck = a.neck
    manual_pal = [quant(parse_hex(s)) for s in a.palette.split(',') if s.strip()]
    if a.fill_color.strip().lower() in ('none', 'transparent'):
        fill_rgba = (0, 0, 0, 0)
    else:
        fill_rgba = (*parse_hex(a.fill_color), 255) if a.fill_color else None
    overlap = a.head_grow if a.pad_fill else max(OVERLAP, a.erase)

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
            if fixed_neck is not None:
                neck = fixed_neck
            else:
                pal = body_palette(cell, bb)
                neck = find_neck(cell, bb, pal)
            if neck is None:
                continue
            sp = cell.load()
            cut = min(CELL_H, neck + (2 if fixed_neck is not None else overlap))
            if a.seed:
                # 支持多个种子（分号分隔）：一条黑眼罩横贯整张脸时，从头发出发的
                # 泛洪绕不过它，下巴就漏在身体层上不动了。每个种子各自泛洪再取并集。
                # 例：--seed "100,40;100,98;140,96"
                keep = [[False] * CELL_H for _ in range(CELL_W)]
                hit = False
                for part in a.seed.split(';'):
                    if not part.strip():
                        continue
                    seed = tuple(int(v) for v in part.split(','))
                    got = flood_region(cell, seed, cut, a.wall, a.xmin, a.xmax)
                    if got is None:
                        continue
                    hit = True
                    for x in range(CELL_W):
                        row_k, row_g = keep[x], got[x]
                        for y in range(CELL_H):
                            if row_g[y]:
                                row_k[y] = True
                if not hit:
                    continue
                for rect in a.include.split(';'):
                    if not rect.strip():
                        continue
                    x0, y0, x1, y1 = [int(v) for v in rect.split(',')]
                    for y in range(max(0, y0), min(CELL_H, y1)):
                        for x in range(max(0, x0), min(CELL_W, x1)):
                            if sp[x, y][3] > 16:
                                keep[x][y] = True
                fill_holes(keep, CELL_W, CELL_H)
                if a.exclude_circle.strip():
                    cxx, cyy, rr = [float(v) for v in a.exclude_circle.split(',')]
                    for y in range(CELL_H):
                        for x in range(CELL_W):
                            if (x - cxx) ** 2 + (y - cyy) ** 2 <= rr * rr:
                                keep[x][y] = False
            else:
                head_pal = manual_pal or head_palette(cell, bb)
                keep = [[False] * CELL_H for _ in range(CELL_W)]
                for y in range(0, cut):
                    for x in range(a.xmin, a.xmax):
                        if sp[x, y][3] > 16 and near(quant(sp[x, y]), head_pal, a.tol):
                            keep[x][y] = True
                if a.connect:
                    keep = keep_largest(keep, CELL_W, CELL_H)
                fill_holes(keep, CELL_W, CELL_H)
            mxs = [x for x in range(CELL_W) for y in range(CELL_H) if keep[x][y]]
            mys = [y for y in range(CELL_H) for x in range(CELL_W) if keep[x][y]]
            if not mxs or not mys:
                continue

            out = Image.new('RGBA', (CELL_W, CELL_H), (0, 0, 0, 0))
            op = out.load()

            # 领口色：颈部线下方、头块横向范围内的不透明像素中位数
            collar = collar_color(cell, cut, min(mxs), max(mxs))

            # 头层轮廓：keep 外扩 head-grow，刚好把原图描边圈进来
            # 头层复制范围必须 ≥ 挖空范围：挖得比补得多，就会在头边缘漏出一圈透明环
            # （0° 重建时表现为头发里透出背景色的白洞）
            hmask = dilate(keep, CELL_W, CELL_H, max(a.head_grow, a.erase))
            excl = None
            if a.exclude_circle.strip():
                cxx, cyy, rr = [float(v) for v in a.exclude_circle.split(',')]
                excl = {(x, y) for y in range(CELL_H) for x in range(CELL_W)
                        if (x - cxx) ** 2 + (y - cyy) ** 2 <= rr * rr}
                for x, y in excl:
                    hmask[x][y] = False
            # 膨胀会突破 xmin/xmax 去啃旁边的道具（显示器框、椅背），
            # 两侧再夹一刀，代价只是切掉道具接触处 1px
            for x in range(CELL_W):
                if x < a.xmin or x >= a.xmax:
                    for y in range(CELL_H):
                        hmask[x][y] = False
            # 身体挖空：半径更大（body-grow），把描边外沿的抗锯齿一起抹掉，
            # 否则头转开后原位置会留下一条「上一个头」的描边残影
            hole = dilate(keep, CELL_W, CELL_H, a.body_grow if a.pad_fill else a.erase)
            for x in range(CELL_W):
                if x < a.xmin or x >= a.xmax:
                    for y in range(CELL_H):
                        hole[x][y] = False
            # 垂直也夹一刀：膨胀会往下啃到肩膀，填色后在那里留下一块突兀的色块
            for x in range(CELL_W):
                for y in range(cut, CELL_H):
                    hole[x][y] = False
            if excl:
                for x, y in excl:
                    hole[x][y] = False
            if a.pad_fill:
                for x in range(CELL_W):
                    if x < a.xmin - a.body_grow or x > a.xmax + a.body_grow:
                        for y in range(CELL_H):
                            hole[x][y] = False
                for y in range(min(CELL_H, cut + a.body_grow), CELL_H):
                    for x in range(CELL_W):
                        hole[x][y] = False

            # 头层覆盖「头轮廓」的全部非全透明像素 —— 这样 0° 时合成结果与原图逐像素一致
            for y in range(CELL_H):
                for x in range(CELL_W):
                    if hmask[x][y] and sp[x, y][3] > 0:
                        op[x, y] = sp[x, y]
            bp = body.load()
            for y in range(CELL_H):
                for x in range(CELL_W):
                    if not hole[x][y]:
                        continue
                    if a.fill_color or a.smear:
                        if sp[x, y][3] <= 16:
                            # 原图这里本来就是背景（头的轮廓外），挖掉后要保持透明 ——
                            # 一并涂色会在椅子/桌面上方糊出一块白，转头时露出来像多长了一块
                            bp[box[0] + x, box[1] + y] = (0, 0, 0, 0)
                            continue
                        if a.fill_color:
                            # 指定纯色：角色衣服本来就是大面积同色（如全身黑）时最好用。
                            # smear 逐列取下方颜色，遇到肤色/键盘亮边就会拉出一条条竖纹残迹
                            bp[box[0] + x, box[1] + y] = fill_rgba
                            continue
                        fill = None
                        for dy in range(1, 26):
                            yy = y + dy
                            if yy >= CELL_H:
                                break
                            if sp[x, yy][3] > 200 and not hole[x][yy]:
                                fill = sp[x, yy]
                                break
                        bp[box[0] + x, box[1] + y] = fill if fill else collar
                        continue
                    if a.pad_fill or (y >= cut - a.collar and op[x, y][3] >= 250):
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
    if a.pivot:
        pivot = a.pivot.replace(',', '% ').strip() + '%' if ',' in a.pivot else a.pivot
        px_, py_ = [float(v.strip().strip('%')) for v in pivot.split()]
        cx, neck_y = px_ / 100 * CELL_W, py_ / 100 * CELL_H
    pivot = f"{round(cx / CELL_W * 100, 1)}% {round(neck_y / CELL_H * 100, 1)}%"
    with open(os.path.join(a.dir, 'head-pivot.txt'), 'w', encoding='utf-8') as f:
        f.write(pivot + '\n')

    print(f"atlas {im.size}  cells {cols}x{rows}  rows={sorted(only) or 'all'}")
    for r, info in table:
        print(f"  r{r}: " + '  '.join(f"c{c} neck={n} cx={x}" for c, n, x in info))
    print('pivot:', pivot)


if __name__ == '__main__':
    main()
