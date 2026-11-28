"""Draw the app icons (webapp/icons): a gold zodiac wheel with Om on a night-sky background."""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / "webapp" / "icons"
GOLD, GOLD2, SKY, SKY2 = (201, 154, 46), (240, 207, 117), (18, 10, 42), (44, 26, 99)


def icon(size, maskable=False):
    scale = 4
    s = size * scale
    img = Image.new("RGB", (s, s), SKY)
    d = ImageDraw.Draw(img)
    for r in range(s // 2, 0, -2):  # soft radial glow
        t = r / (s / 2)
        c = tuple(int(SKY2[i] * (1 - t) + SKY[i] * t) for i in range(3))
        d.ellipse([s / 2 - r, s * 0.35 - r, s / 2 + r, s * 0.35 + r], fill=c)
    pad = s * (0.2 if maskable else 0.1)
    cx = cy = s / 2
    outer, inner = s / 2 - pad, (s / 2 - pad) * 0.66
    width = max(2, int(s * 0.018))
    d.ellipse([cx - outer, cy - outer, cx + outer, cy + outer], outline=GOLD, width=width)
    d.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], outline=GOLD, width=width)
    for i in range(12):
        a = math.radians(i * 30)
        d.line([cx + inner * math.cos(a), cy + inner * math.sin(a), cx + outer * math.cos(a), cy + outer * math.sin(a)],
               fill=GOLD, width=max(1, width // 2))
    font = ImageFont.truetype("C:/Windows/Fonts/Nirmala.ttc", int(inner * 1.15))
    box = d.textbbox((0, 0), "ॐ", font=font)
    d.text((cx - (box[0] + box[2]) / 2, cy - (box[1] + box[3]) / 2), "ॐ", font=font, fill=GOLD2)
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (192, 512):
        icon(size).save(OUT / ("icon-%d.png" % size), optimize=True)
        icon(size, maskable=True).save(OUT / ("maskable-%d.png" % size), optimize=True)
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
