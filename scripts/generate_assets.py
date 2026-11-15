"""Generate placeholder art assets for CryptoMine (coin, avatar, crystal).

Run:  python scripts/generate_assets.py
Draws at 4x supersampling then downscales for smooth edges.
"""
from PIL import Image, ImageDraw, ImageFilter
import math
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "src", "assets")
SS = 4  # supersample factor


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def radial_circle(draw, cx, cy, r, c_inner, c_outer, ring=None):
    """Circle filled with a radial gradient, optional ring border color."""
    for i in range(r, 0, -1):
        t = 1 - i / r  # 0 at center -> 1 at edge
        draw.ellipse([cx - i, cy - i, cx + i, cy + i], fill=lerp(c_inner, c_outer, t))
    if ring:
        draw.ellipse([cx - r + 2, cy - r + 2, cx + r - 2, cy + r - 2], outline=ring, width=3)


def make_coin():
    size = 512
    img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = cy = size * SS // 2
    r = int(size * SS * 0.47)

    # base coin with radial gold gradient
    radial_circle(d, cx, cy, r, (255, 232, 150), (214, 148, 31))

    # inner rim
    rim = int(r * 0.88)
    d.ellipse([cx - rim, cy - rim, cx + rim, cy + rim], outline=(176, 116, 20), width=6 * SS)
    d.ellipse([cx - rim + 8 * SS, cy - rim + 8 * SS, cx + rim - 8 * SS, cy + rim - 8 * SS],
              outline=(255, 245, 200), width=3 * SS)

    # stylised crystal (diamond) in the middle, darker gold
    w, h = r * 0.52, r * 0.66
    pts = [(cx, cy - h), (cx + w, cy - h * 0.15), (cx + w * 0.55, cy + h),
           (cx - w * 0.55, cy + h), (cx - w, cy - h * 0.15)]
    d.polygon(pts, fill=(255, 208, 84), outline=(150, 95, 15))
    # facet lines
    d.line([(cx, cy - h), (cx, cy + h)], fill=(150, 95, 15), width=3 * SS)
    d.line([(cx - w, cy - h * 0.15), (cx, cy - h * 0.35), (cx + w, cy - h * 0.15)],
           fill=(150, 95, 15), width=3 * SS)
    # highlight
    d.polygon([(cx, cy - h), (cx + w * 0.35, cy - h * 0.5), (cx - w * 0.25, cy - h * 0.25)],
              fill=(255, 244, 190))

    img = img.resize((size, size), Image.LANCZOS)
    img.save(os.path.join(OUT, "coin-icon.png"))


def make_avatar():
    size = 256
    img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = cy = size * SS // 2
    r = size * SS // 2

    # navy -> blue vertical gradient disc
    top, bot = (38, 58, 110), (13, 20, 48)
    for y in range(2 * r):
        t = y / (2 * r)
        d.line([(cx - r, cy - r + y), (cx + r, cy - r + y)], fill=lerp(top, bot, t))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    img.putalpha(mask)

    # person silhouette
    d = ImageDraw.Draw(img)
    hr = int(r * 0.30)  # head
    d.ellipse([cx - hr, cy - int(r * 0.72), cx + hr, cy - int(r * 0.72) + 2 * hr],
              fill=(120, 190, 255))
    # shoulders
    sw, sh = int(r * 0.78), int(r * 0.52)
    d.ellipse([cx - sw, cy + int(r * 0.18), cx + sw, cy + int(r * 0.18) + 2 * sh],
              fill=(120, 190, 255))
    # re-clip to circle
    alpha = img.getchannel("A")
    img = Image.composite(img, Image.new("RGBA", img.size, (0, 0, 0, 0)), mask)

    img = img.resize((size, size), Image.LANCZOS)
    img.save(os.path.join(OUT, "avatar-placeholder.png"))


def make_crystal():
    size = 512
    img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = size * SS // 2

    def shard(x, base_y, w, h, c_fill, c_edge, tilt=0):
        pts = [(x - w, base_y),
               (x - int(w * 0.55) + tilt, base_y - int(h * 0.62)),
               (x + tilt, base_y - h),
               (x + int(w * 0.55) + tilt, base_y - int(h * 0.62)),
               (x + w, base_y)]
        d.polygon(pts, fill=c_fill, outline=c_edge)
        # inner facet highlight
        hl = [(x + tilt, base_y - h),
              (x + int(w * 0.55) + tilt, base_y - int(h * 0.62)),
              (x + int(w * 0.2) + tilt, base_y - int(h * 0.3))]
        d.polygon(hl, fill=tuple(min(255, c_fill[i] + 55) for i in range(3)))

    base = int(size * SS * 0.92)
    # back shards (darker purple)
    shard(cx - int(size * SS * 0.14), base, int(size * SS * 0.07), int(size * SS * 0.42), (94, 55, 178), (60, 34, 120))
    shard(cx + int(size * SS * 0.15), base, int(size * SS * 0.06), int(size * SS * 0.36), (94, 55, 178), (60, 34, 120), tilt=int(size * SS * 0.03))
    # main shard (violet -> cyan tint)
    shard(cx, base, int(size * SS * 0.10), int(size * SS * 0.62), (138, 92, 246), (84, 52, 160))
    # small cyan accent shard
    shard(cx + int(size * SS * 0.055), base, int(size * SS * 0.035), int(size * SS * 0.20), (56, 199, 255), (30, 120, 190))

    img = img.resize((size // 2, size // 2), Image.LANCZOS)  # 256px is plenty
    # soft glow: blurred copy underneath
    glow = img.filter(ImageFilter.GaussianBlur(6))
    glow.putalpha(glow.getchannel("A").point(lambda a: int(a * 0.55)))
    out = Image.alpha_composite(glow, img)
    out.save(os.path.join(OUT, "crystal-upgrade.png"))


if __name__ == "__main__":
    make_coin()
    make_avatar()
    make_crystal()
    for f in ["coin-icon.png", "avatar-placeholder.png", "crystal-upgrade.png"]:
        p = os.path.join(OUT, f)
        print(f, Image.open(p).size, os.path.getsize(p) // 1024, "KB")
