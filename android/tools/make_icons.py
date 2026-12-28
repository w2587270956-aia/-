#!/usr/bin/env python3
"""Generate launcher icons for the 人脉助手 Android wrapper (no external assets)."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent / "res"
CREAM = (251, 247, 239, 255)
PINE_TOP = (47, 118, 108)
PINE_BOTTOM = (20, 66, 60)
SUPERSAMPLE = 4

DENSITIES = {
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}


def pine_gradient(size):
    """Diagonal-ish vertical gradient, built small and upscaled for smoothness."""
    small = Image.new("RGB", (2, 64))
    px = small.load()
    for y in range(64):
        t = y / 63
        color = tuple(round(PINE_TOP[i] * (1 - t) + PINE_BOTTOM[i] * t) for i in range(3))
        for x in range(2):
            # Slight horizontal lightening toward the top-left corner.
            if x == 0:
                color_x = tuple(min(255, round(c + (12 if i == 1 else 6) * (1 - t))) for i, c in enumerate(color))
            else:
                color_x = color
            px[x, y] = color_x
    return small.resize((size, size), Image.Resampling.BICUBIC).convert("RGBA")


def draw_mark(canvas, left_cx, right_cx, cy, radius, stroke, dot_radius, alpha_right=170):
    draw = ImageDraw.Draw(canvas, "RGBA")
    for cx, alpha in ((left_cx, 255), (right_cx, alpha_right)):
        box = [cx - radius, cy - radius, cx + radius, cy + radius]
        draw.ellipse(box, outline=(CREAM[0], CREAM[1], CREAM[2], alpha), width=stroke)
    # Restore full opacity on the left ring's overlapping arc for a clean woven look.
    draw.ellipse([left_cx - radius, cy - radius, left_cx + radius, cy + radius], outline=CREAM, width=stroke)
    draw.ellipse(
        [ (left_cx + right_cx) / 2 - dot_radius, cy - dot_radius,
          (left_cx + right_cx) / 2 + dot_radius, cy + dot_radius ],
        fill=CREAM,
    )


def make_legacy(size):
    s = size * SUPERSAMPLE
    canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=round(s * 0.23), fill=255)
    gradient = pine_gradient(s)
    canvas.paste(gradient, (0, 0), mask)
    draw_mark(
        canvas,
        left_cx=s * 0.40,
        right_cx=s * 0.60,
        cy=s * 0.50,
        radius=s * 0.205,
        stroke=max(2, round(s * 0.064)),
        dot_radius=s * 0.038,
        alpha_right=150,
    )
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def make_foreground(size):
    s = size * SUPERSAMPLE
    canvas = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw_mark(
        canvas,
        left_cx=s * 0.42,
        right_cx=s * 0.58,
        cy=s * 0.50,
        radius=s * 0.185,
        stroke=max(2, round(s * 0.058)),
        dot_radius=s * 0.036,
        alpha_right=165,
    )
    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def main():
    for density, (legacy_size, fg_size) in DENSITIES.items():
        folder = ROOT / ("mipmap-" + density)
        folder.mkdir(parents=True, exist_ok=True)
        legacy = make_legacy(legacy_size)
        legacy.save(folder / "ic_launcher.png", optimize=True)
        foreground = make_foreground(fg_size)
        foreground.save(folder / "ic_launcher_foreground.png", optimize=True)
        print(f"{density}: legacy={legacy_size}px foreground={fg_size}px")


if __name__ == "__main__":
    main()
