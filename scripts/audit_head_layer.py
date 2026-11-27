"""S2 前置：全模型「头层可用性」自动判定。

对 public/models/index.json 里每个模型：
  1. 在临时副本上跑 build_head_layer.py（绝不写入 public/models）
  2. 用真实增益（body yaw×0.25 / head 再叠 ×1.35）渲染 ±6.4°
  3. 量 6 项指标，给出可用 / 不可用及原因

指标定义：
  neck_range   idle 各帧颈线的极差(px)。颈线漂移 = 头身分界不明确
  neck_pct     颈线在包围盒中的相对高度。过低=切到腰，过高=只切了头顶
  recon        0° 合成与原图的可见像素最大差（应为 0）
  hole         ±6.4° 转身后「原本实心、转后透出背景」的面积占比 → 露洞
  halo         ±6.4° 转身后「原本背景、转后出现近白像素」的像素数 → 白边残影
  hair         颈线处 头块宽度 / 身体宽度。>1.1 = 长发/披肩被整块切进头层
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from PIL import Image

CW, CH = 192, 208
SCRIPT = os.path.join(os.path.dirname(__file__), "build_head_layer.py")
YAW = 6.4
BODY_GAIN = 0.25
HEAD_GAIN = 1.35


def run_extract(model_id, sheet_path, workdir):
    d = os.path.join(workdir, model_id)
    os.makedirs(d, exist_ok=True)
    shutil.copy(sheet_path, os.path.join(d, "spritesheet.webp"))
    p = subprocess.run([sys.executable, SCRIPT, d, "--rows", "0"],
                       capture_output=True, text=True)
    out = p.stdout
    necks = [int(m) for m in re.findall(r"neck=(\d+)", out)]
    cxs = [float(m) for m in re.findall(r"cx=([\d.]+)", out)]
    pivot = None
    m = re.search(r"pivot:\s*([\d.]+)%\s*([\d.]+)%", out)
    if m:
        pivot = (float(m.group(1)) / 100.0, float(m.group(2)) / 100.0)
    head_p = os.path.join(d, "head.webp")
    body_p = os.path.join(d, "body.webp")
    if not (pivot and os.path.exists(head_p) and os.path.exists(body_p)):
        return None, necks, cxs, out.strip()[-120:]
    return (Image.open(head_p).convert("RGBA"),
            Image.open(body_p).convert("RGBA"), pivot), necks, cxs, out.strip()[-120:]


def metrics(orig, head, body, pivot, neck):
    px, py = pivot[0] * CW, pivot[1] * CH
    # 0° 重建
    comp0 = Image.alpha_composite(body.crop((0, 0, CW, CH)), head.crop((0, 0, CW, CH)))
    o = orig.crop((0, 0, CW, CH))
    op, cp = o.load(), comp0.load()
    recon = 0
    for y in range(CH):
        for x in range(CW):
            if op[x, y][3] > 8 and max(abs(cp[x, y][i] - op[x, y][i]) for i in range(4)) > 8:
                recon += 1

    hole = 0
    halo = 0
    sil = 0
    for yaw in (YAW, -YAW):
        b = body.crop((0, 0, CW, CH)).rotate(-yaw * BODY_GAIN, center=(px, py), resample=Image.BICUBIC)
        h = head.crop((0, 0, CW, CH)).rotate(-yaw * HEAD_GAIN, center=(px, py), resample=Image.BICUBIC)
        c = Image.alpha_composite(b, h)
        cpp = c.load()
        for y in range(CH):
            for x in range(CW):
                oa, ca = op[x, y][3], cpp[x, y][3]
                if oa > 200:
                    sil += 1
                    if ca < 80:
                        hole += 1
                elif oa < 30 and ca > 60:
                    r, g, b2 = cpp[x, y][:3]
                    if r > 228 and g > 228 and b2 > 228:
                        halo += 1
    sil = max(sil // 2, 1)

    # 颈线处头块宽度 / 身体宽度
    hm = head.crop((0, 0, CW, CH)).getchannel("A").load()
    om = o.getchannel("A").load()
    hr = neck - 3
    hw = sum(1 for x in range(CW) if hm[x, hr] > 40)
    bw = sum(1 for x in range(CW) if om[x, neck + 5] > 40)
    hair = hw / max(bw, 1)
    return dict(recon=recon, hole=hole / sil, halo=halo, hair=hair, hw=hw, bw=bw)


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    models = json.load(open(os.path.join(root, "public/models/index.json"), encoding="utf-8"))
    workdir = tempfile.mkdtemp(prefix="headaudit_")
    rows = []
    for m in models:
        mid = m["id"]
        sheet = os.path.join(root, "public/models", mid, "spritesheet.webp")
        if not os.path.exists(sheet):
            continue
        layers, necks, cxs, msg = run_extract(mid, sheet, workdir)
        if layers is None:
            rows.append(dict(id=mid, verdict="不通过", why="提取失败：" + msg.splitlines()[-1][:40], **{}))
            print(f"{mid:14s} 不通过  提取失败")
            continue
        head, body, pivot = layers
        orig = Image.open(sheet).convert("RGBA")
        if not necks:
            rows.append(dict(id=mid, verdict="不通过", why="颈线检测为空"))
            continue
        neck_range = max(necks) - min(necks)
        bb = orig.crop((0, 0, CW, CH)).getbbox()
        bh = bb[3] - bb[1]
        neck_pct = (sum(necks) / len(necks) - bb[1]) / bh
        mt = metrics(orig, head, body, pivot, neck=int(sum(necks) / len(necks)))

        why = []
        if neck_range > 8:
            why.append(f"颈线漂移{neck_range}px")
        if neck_pct < 0.45:
            why.append(f"颈线偏高{neck_pct:.0%}")
        if neck_pct > 0.88:
            why.append(f"颈线偏低{neck_pct:.0%}")
        if mt["recon"] > 40:
            why.append(f"0°重建差{mt['recon']}px")
        # 阈值以 shinchan 实测值为基线（已视觉确认可用）再留一倍余量
        if mt["hole"] > 0.16:
            why.append(f"露洞{mt['hole']:.1%}")
        if mt["halo"] > 80:
            why.append(f"白边{mt['halo']}px")
        if mt["hair"] > 1.12:
            why.append(f"头块比身体宽{mt['hair']:.2f}×")
        verdict = "可用" if not why else "不通过"
        rows.append(dict(id=mid, verdict=verdict, why="；".join(why) or "—",
                         neck_range=neck_range, neck_pct=round(neck_pct, 3), **mt))
        print(f"{mid:14s} {verdict:4s} 颈线{neck_range:3d}px 高度{neck_pct:5.0%} "
              f"重建{mt['recon']:3d} 露洞{mt['hole']:6.2%} 白边{mt['halo']:4d} "
              f"头/身{mt['hair']:.2f}  {'；'.join(why) or ''}")
    print("\nworkdir:", workdir)
    json.dump(rows, open(os.path.join(workdir, "audit.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
