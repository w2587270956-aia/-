#!/usr/bin/env python3
"""生成 iOS App 图标（1024x1024，不透明，与 Android 版本同一视觉）。"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "ios" / "RenmaiShouji" / "Assets.xcassets" / "AppIcon.appiconset" / "icon-1024.png"

CREAM = (251, 247, 239, 255)
PINE_TOP = (47, 118, 108)
PINE_BOTTOM = (20, 66, 60)
SIZE = 1024
SS = 2


def gradient(size):
    small = Image.new("RGB", (2, 64))
    px = small.load()
    for y in range(64):
        t = y / 63
        for x in range(2):
            color = tuple(round(PINE_TOP[i] * (1 - t) + PINE_BOTTOM[i] * t) for i in range(3))
            if x == 0:
                color = tuple(min(255, round(c + (12 if i == 1 else 6) * (1 - t))) for i, c in enumerate(color))
            px[x, y] = color
    return small.resize((size, size), Image.Resampling.BICUBIC).convert("RGBA")


def main():
    s = SIZE * SS
    canvas = gradient(s)
    draw = ImageDraw.Draw(canvas, "RGBA")
    left_cx, right_cx, cy = s * 0.40, s * 0.60, s * 0.50
    radius, stroke, dot = s * 0.205, round(s * 0.064), s * 0.038
    draw.ellipse([right_cx - radius, cy - radius, right_cx + radius, cy + radius],
                 outline=(CREAM[0], CREAM[1], CREAM[2], 150), width=stroke)
    draw.ellipse([left_cx - radius, cy - radius, left_cx + radius, cy + radius],
                 outline=CREAM, width=stroke)
    mid = (left_cx + right_cx) / 2
    draw.ellipse([mid - dot, cy - dot, mid + dot, cy + dot], fill=CREAM)
    icon = canvas.resize((SIZE, SIZE), Image.Resampling.LANCZOS).convert("RGB")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    icon.save(OUT, optimize=True)
    print(f"wrote {OUT} ({SIZE}x{SIZE}, RGB)")


if __name__ == "__main__":
    main()
