#!/usr/bin/env python3
"""Draws the text FX pictures into public/text_packs/fx/ (PNG, transparent).

Everything is procedural (no third-party art): rerun after changing a shape.
Drawn 4x larger, then downscaled for smooth edges.

    python3 scripts/text-fx/gen_images.py
"""
from __future__ import annotations

import math
import os
import random

from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "text_packs", "fx")
SS = 4  # supersampling


def canvas(w: int, h: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGBA", (w * SS, h * SS), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def save(img: Image.Image, name: str, w: int, h: int) -> None:
    out = img.resize((w, h), Image.LANCZOS)
    out.save(os.path.join(OUT, name), optimize=True)
    print("wrote", name, out.size)


def S(v: float) -> int:
    return int(round(v * SS))


def star_points(cx, cy, n, r_out, r_in, rot=0.0, jitter=0.0, rng=None):
    pts = []
    for i in range(n * 2):
        r = r_out if i % 2 == 0 else r_in
        if jitter and rng is not None:
            r *= 1 + (rng.random() - 0.5) * jitter
        a = rot - math.pi / 2 + i * math.pi / n
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def glow(img: Image.Image, radius: float, strength: float = 1.0) -> Image.Image:
    blur = img.filter(ImageFilter.GaussianBlur(S(radius)))
    if strength != 1.0:
        a = blur.getchannel("A").point(lambda v: min(255, int(v * strength)))
        blur.putalpha(a)
    return Image.alpha_composite(blur, img)


def grunge(img: Image.Image, seed: int, holes: int = 260, max_r: float = 6) -> Image.Image:
    """Punches small random holes for a rubber-stamp look."""
    rng = random.Random(seed)
    mask = Image.new("L", img.size, 255)
    d = ImageDraw.Draw(mask)
    w, h = img.size
    for _ in range(holes):
        x, y = rng.random() * w, rng.random() * h
        r = S(rng.random() * max_r + 0.5)
        d.ellipse((x - r, y - r, x + r, y + r), fill=0)
    a = ImageChops.multiply(img.getchannel("A"), mask)
    img.putalpha(a)
    return img


def radial(w, h, stops):
    """Radial gradient; stops = [(t, (r,g,b,a)), ...] with t in 0…1."""
    img = Image.new("RGBA", (w * SS, h * SS), (0, 0, 0, 0))
    px = img.load()
    cx, cy = img.size[0] / 2, img.size[1] / 2
    rmax = min(cx, cy)
    step = 2
    for y in range(0, img.size[1], step):
        for x in range(0, img.size[0], step):
            t = math.hypot(x - cx, y - cy) / rmax
            if t > 1:
                continue
            for i in range(1, len(stops)):
                if t <= stops[i][0]:
                    t0, c0 = stops[i - 1]
                    t1, c1 = stops[i]
                    k = (t - t0) / (t1 - t0) if t1 > t0 else 0
                    c = tuple(int(c0[j] + (c1[j] - c0[j]) * k) for j in range(4))
                    for yy in range(step):
                        for xx in range(step):
                            if x + xx < img.size[0] and y + yy < img.size[1]:
                                px[x + xx, y + yy] = c
                    break
    return img


# ── Explosions / impact ────────────────────────────────────────────────

def burst_comic():
    w = h = 512
    img, d = canvas(w, h)
    rng = random.Random(3)
    c = S(256)
    outer = star_points(c, c, 14, S(240), S(150), jitter=0.25, rng=rng)
    d.polygon(outer, fill=(20, 20, 24, 255))
    d.polygon(star_points(c, c, 14, S(222), S(138), jitter=0.25, rng=random.Random(3)), fill=(255, 212, 0, 255))
    d.polygon(star_points(c, c, 12, S(160), S(100), rot=0.2, jitter=0.3, rng=rng), fill=(255, 122, 0, 255))
    d.polygon(star_points(c, c, 10, S(92), S(58), rot=0.4, jitter=0.3, rng=rng), fill=(230, 46, 46, 255))
    save(img, "burst_comic.png", w, h)


def flash():
    w = h = 256
    img = radial(w, h, [
        (0.0, (255, 255, 255, 255)),
        (0.25, (255, 250, 200, 240)),
        (0.55, (255, 170, 40, 150)),
        (1.0, (255, 80, 0, 0)),
    ])
    save(img, "flash.png", w, h)


def crack():
    w = h = 512
    img, d = canvas(w, h)
    rng = random.Random(11)
    c = (S(256), S(256))

    def branch(x, y, angle, length, width, depth):
        if depth > 4 or length < S(12):
            return
        steps = rng.randint(3, 6)
        for _ in range(steps):
            angle += (rng.random() - 0.5) * 0.7
            seg = length / steps
            nx, ny = x + math.cos(angle) * seg, y + math.sin(angle) * seg
            d.line((x, y, nx, ny), fill=(255, 255, 255, 235), width=max(S(1), int(width)))
            if rng.random() < 0.35:
                branch(nx, ny, angle + (rng.random() - 0.5) * 1.6, length * 0.45, width * 0.6, depth + 1)
            x, y = nx, ny
            width *= 0.85

    for i in range(9):
        a = i * 2 * math.pi / 9 + rng.random() * 0.4
        branch(c[0], c[1], a, S(230) * (0.7 + rng.random() * 0.3), S(6), 0)
    # small impact ring
    for r in (S(16), S(30)):
        d.ellipse((c[0] - r, c[1] - r, c[0] + r, c[1] + r), outline=(255, 255, 255, 200), width=S(2))
    img = glow(img, 3, 0.8)
    save(img, "crack.png", w, h)


def bolt():
    w, h = 256, 512
    img, d = canvas(w, h)
    pts = [(150, 0), (60, 250), (130, 250), (70, 512), (210, 200), (135, 200), (200, 0)]
    pts = [(S(x), S(y)) for x, y in pts]
    d.polygon(pts, fill=(255, 250, 210, 255))
    inner = [(S(x * 0.9 + 15), S(y * 0.96 + 8)) for x, y in [(150, 20), (85, 245), (140, 245), (95, 470), (190, 210), (125, 210), (185, 20)]]
    d.polygon(inner, fill=(255, 255, 255, 255))
    base = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(base).polygon(pts, fill=(255, 210, 40, 255))
    halo = base.filter(ImageFilter.GaussianBlur(S(14)))
    img = Image.alpha_composite(halo, img)
    save(img, "bolt.png", w, h)


def black_hole():
    w = h = 512
    img = radial(w, h, [
        (0.0, (0, 0, 0, 255)),
        (0.42, (0, 0, 0, 255)),
        (0.5, (255, 140, 40, 255)),
        (0.62, (200, 60, 160, 200)),
        (0.8, (80, 30, 160, 90)),
        (1.0, (20, 10, 60, 0)),
    ])
    save(img, "black_hole.png", w, h)


# ── Nature ─────────────────────────────────────────────────────────────

def petal():
    w = h = 128
    img, d = canvas(w, h)
    pts = []
    for i in range(120):
        t = i / 119 * 2 * math.pi
        r = 52 * (1 - 0.18 * math.cos(t)) * (0.62 + 0.38 * abs(math.sin(t / 2)))
        x = 64 + r * 0.72 * math.sin(t)
        y = 64 - r * math.cos(t)
        pts.append((S(x), S(y)))
    d.polygon(pts, fill=(255, 183, 206, 255))
    d.polygon([(S(64), S(14)), (S(56), S(4)), (S(64), S(20)), (S(72), S(4))], fill=(0, 0, 0, 0))
    inner = [(S(64 + (x / SS - 64) * 0.55), S(64 + (y / SS - 64) * 0.55 + 10)) for x, y in pts]
    d.polygon(inner, fill=(255, 214, 228, 255))
    save(img, "petal.png", w, h)


def leaf():
    w = h = 160
    img, d = canvas(w, h)
    pts = []
    for i in range(160):
        t = i / 159 * 2 * math.pi
        r = 62 + 10 * math.cos(5 * t)
        pts.append((S(80 + r * math.sin(t) * 0.8), S(78 - r * math.cos(t))))
    d.polygon(pts, fill=(235, 106, 28, 255))
    d.line((S(80), S(150), S(80), S(30)), fill=(150, 50, 10, 255), width=S(4))
    for k in range(4):
        y = 120 - k * 22
        d.line((S(80), S(y), S(80 - 34 + k * 4), S(y - 24)), fill=(170, 60, 14, 255), width=S(3))
        d.line((S(80), S(y), S(80 + 34 - k * 4), S(y - 24)), fill=(170, 60, 14, 255), width=S(3))
    save(img, "leaf.png", w, h)


def snowflake():
    w = h = 128
    img, d = canvas(w, h)
    c = S(64)
    for i in range(6):
        a = i * math.pi / 3
        ex, ey = c + math.cos(a) * S(58), c + math.sin(a) * S(58)
        d.line((c, c, ex, ey), fill=(255, 255, 255, 255), width=S(6))
        for f in (0.45, 0.72):
            bx, by = c + math.cos(a) * S(58 * f), c + math.sin(a) * S(58 * f)
            for s in (-1, 1):
                b = a + s * 0.7
                d.line((bx, by, bx + math.cos(b) * S(18), by + math.sin(b) * S(18)), fill=(255, 255, 255, 255), width=S(5))
    img = glow(img, 2, 0.6)
    save(img, "snowflake.png", w, h)


def sparkle():
    w = h = 128
    img, d = canvas(w, h)
    c = S(64)
    pts = []
    for i in range(8):
        r = S(60) if i % 2 == 0 else S(11)
        a = -math.pi / 2 + i * math.pi / 4
        pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
    d.polygon(pts, fill=(255, 255, 255, 255))
    img = glow(img, 6, 1.2)
    save(img, "sparkle.png", w, h)


def bubble():
    w = h = 128
    img, d = canvas(w, h)
    c = S(64)
    d.ellipse((c - S(58), c - S(58), c + S(58), c + S(58)), fill=(170, 220, 255, 40), outline=(220, 240, 255, 230), width=S(4))
    d.arc((c - S(46), c - S(46), c + S(46), c + S(46)), 200, 250, fill=(255, 255, 255, 255), width=S(8))
    d.ellipse((c + S(18), c + S(18), c + S(28), c + S(28)), fill=(255, 255, 255, 200))
    save(img, "bubble.png", w, h)


def cloud():
    w, h = 256, 160
    img, d = canvas(w, h)
    for x, y, r in [(70, 100, 48), (120, 74, 60), (176, 96, 50), (128, 112, 52), (40, 118, 30), (214, 120, 30)]:
        d.ellipse((S(x - r), S(y - r), S(x + r), S(y + r)), fill=(255, 255, 255, 255))
    shade = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shade).rectangle((0, S(118), img.size[0], img.size[1]), fill=(200, 214, 235, 120))
    shade.putalpha(ImageChops.multiply(shade.getchannel("A"), img.getchannel("A")))
    img = Image.alpha_composite(img, shade)
    save(img, "cloud.png", w, h)


def sun():
    w = h = 384
    img = radial(w, h, [
        (0.0, (255, 246, 170, 255)),
        (0.45, (255, 196, 60, 255)),
        (0.5, (255, 150, 40, 230)),
        (0.7, (255, 120, 40, 90)),
        (1.0, (255, 90, 40, 0)),
    ])
    save(img, "sun.png", w, h)


def wave():
    w, h = 1200, 300
    img, d = canvas(w, h)
    for layer, (col, amp, off, ph) in enumerate([
        ((40, 120, 220, 255), 26, 120, 0.0),
        ((60, 160, 240, 255), 22, 160, 1.4),
        ((110, 200, 250, 255), 18, 200, 2.6),
    ]):
        pts = [(0, S(h))]
        for x in range(0, w + 1, 8):
            y = off + amp * math.sin(x / 90 + ph) + amp * 0.4 * math.sin(x / 37 + ph * 2)
            pts.append((S(x), S(y)))
        pts.append((S(w), S(h)))
        d.polygon(pts, fill=col)
        crest = [(S(x), S(off + amp * math.sin(x / 90 + ph) + amp * 0.4 * math.sin(x / 37 + ph * 2))) for x in range(0, w + 1, 8)]
        d.line(crest, fill=(255, 255, 255, 220), width=S(5))
    save(img, "wave.png", w, h)


# ── Stamps / cards (travel) ─────────────────────────────────────────────

def stamp_ring():
    w = h = 512
    img, d = canvas(w, h)
    c = S(256)
    for r, wd in ((240, 16), (200, 7)):
        d.ellipse((c - S(r), c - S(r), c + S(r), c + S(r)), outline=(255, 255, 255, 255), width=S(wd))
    for i in range(16):
        a = i * 2 * math.pi / 16
        x, y = c + math.cos(a) * S(220), c + math.sin(a) * S(220)
        d.polygon(star_points(x, y, 5, S(9), S(4), rot=a), fill=(255, 255, 255, 255))
    d.rectangle((c - S(230), c - S(44), c + S(230), c + S(44)), outline=(255, 255, 255, 255), width=S(8))
    img = grunge(img, 5)
    save(img, "stamp_ring.png", w, h)


def airplane_shape(d, cx, cy, s, rot, fill):
    pts = [(0, -1), (0.12, -0.75), (0.12, -0.25), (0.95, 0.15), (0.95, 0.3), (0.12, 0.08),
           (0.1, 0.62), (0.38, 0.82), (0.38, 0.94), (0, 0.84), (-0.38, 0.94), (-0.38, 0.82),
           (-0.1, 0.62), (-0.12, 0.08), (-0.95, 0.3), (-0.95, 0.15), (-0.12, -0.25), (-0.12, -0.75)]
    out = []
    for x, y in pts:
        xr = x * math.cos(rot) - y * math.sin(rot)
        yr = x * math.sin(rot) + y * math.cos(rot)
        out.append((cx + xr * s, cy + yr * s))
    d.polygon(out, fill=fill)


def passport_stamp():
    w = h = 512
    img, d = canvas(w, h)
    c = S(256)
    d.ellipse((c - S(244), c - S(244), c + S(244), c + S(244)), outline=(255, 255, 255, 255), width=S(14))
    d.ellipse((c - S(212), c - S(212), c + S(212), c + S(212)), outline=(255, 255, 255, 255), width=S(5))
    for i in range(48):
        a = i * 2 * math.pi / 48
        x, y = c + math.cos(a) * S(228), c + math.sin(a) * S(228)
        d.ellipse((x - S(3.5), y - S(3.5), x + S(3.5), y + S(3.5)), fill=(255, 255, 255, 255))
    d.ellipse((c - S(150), c - S(150), c + S(150), c + S(150)), outline=(255, 255, 255, 255), width=S(5))
    airplane_shape(d, c, c - S(70), S(56), math.pi / 4, (255, 255, 255, 255))
    for k, yy in enumerate((40, 80)):
        d.line((c - S(120 - k * 20), c + S(yy), c + S(120 - k * 20), c + S(yy)), fill=(255, 255, 255, 255), width=S(6))
    img = grunge(img, 9, holes=340)
    save(img, "passport_stamp.png", w, h)


def ticket():
    w, h = 1000, 400
    img, d = canvas(w, h)
    r = S(28)
    d.rounded_rectangle((S(10), S(10), S(990), S(390)), r, fill=(255, 255, 255, 255))
    d.rounded_rectangle((S(10), S(10), S(990), S(84)), r, fill=(45, 108, 223, 255))
    d.rectangle((S(10), S(56), S(990), S(84)), fill=(45, 108, 223, 255))
    for cx in (S(740),):
        for cy in (S(10), S(390)):
            d.ellipse((cx - S(22), cy - S(22), cx + S(22), cy + S(22)), fill=(0, 0, 0, 0))
        for y in range(40, 370, 22):
            d.line((cx, S(y), cx, S(y + 11)), fill=(190, 198, 214, 255), width=S(4))
    airplane_shape(d, S(60), S(47), S(22), math.pi / 2, (255, 255, 255, 255))
    rng = random.Random(4)
    x = 790
    while x < 960:
        bw = rng.choice((3, 5, 8))
        d.rectangle((S(x), S(250), S(x + bw), S(350)), fill=(30, 34, 44, 255))
        x += bw + rng.choice((3, 4, 6))
    for k in range(3):
        d.rounded_rectangle((S(790), S(120 + k * 36), S(790 + 150 - k * 30), S(136 + k * 36)), S(6), fill=(222, 228, 240, 255))
    for k in range(2):
        d.rounded_rectangle((S(60), S(318 + k * 30), S(60 + 220 - k * 70), S(332 + k * 30)), S(6), fill=(222, 228, 240, 255))
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle((S(16), S(22), S(996), S(398)), r, fill=(0, 0, 0, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(S(6)))
    img = Image.alpha_composite(shadow, img)
    save(img, "ticket.png", w, h)


def map_pin():
    w, h = 256, 320
    img, d = canvas(w, h)
    d.ellipse((S(88), S(286), S(168), S(306)), fill=(0, 0, 0, 90))
    cx, cy, r = S(128), S(110), S(92)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(232, 52, 64, 255))
    d.polygon([(cx - S(70), cy + S(60)), (cx + S(70), cy + S(60)), (cx, S(290))], fill=(232, 52, 64, 255))
    d.ellipse((cx - S(38), cy - S(38), cx + S(38), cy + S(38)), fill=(255, 255, 255, 255))
    d.chord((cx - r, cy - r, cx + r, cy + r), 200, 260, fill=(255, 120, 128, 255))
    save(img, "map_pin.png", w, h)


def postcard():
    w, h = 1000, 660
    img, d = canvas(w, h)
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rectangle((S(18), S(22), S(992), S(652)), fill=(0, 0, 0, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(S(8)))
    img = Image.alpha_composite(shadow, img)
    d = ImageDraw.Draw(img)
    d.rectangle((S(10), S(10), S(982), S(642)), fill=(255, 246, 230, 255))
    d.rectangle((S(34), S(34), S(958), S(618)), outline=(214, 92, 72, 255), width=S(5))
    # stamp
    sx, sy = S(800), S(64)
    d.rectangle((sx, sy, sx + S(124), sy + S(150)), fill=(255, 255, 255, 255))
    for i in range(0, 125, 12):
        for yy in (sy, sy + S(150)):
            d.ellipse((sx + S(i) - S(4), yy - S(4), sx + S(i) + S(4), yy + S(4)), fill=(255, 246, 230, 255))
    d.rectangle((sx + S(12), sy + S(12), sx + S(112), sy + S(138)), fill=(84, 160, 210, 255))
    d.polygon([(sx + S(12), sy + S(138)), (sx + S(60), sy + S(70)), (sx + S(112), sy + S(138))], fill=(60, 130, 90, 255))
    d.ellipse((sx + S(70), sy + S(28), sx + S(96), sy + S(54)), fill=(255, 210, 80, 255))
    # postmark waves
    for k in range(4):
        pts = [(S(640 + x), S(110 + k * 18 + 6 * math.sin(x / 14))) for x in range(0, 150, 4)]
        d.line(pts, fill=(80, 80, 90, 160), width=S(3))
    save(img, "postcard.png", w, h)


def film_frame():
    w, h = 1000, 640
    img, d = canvas(w, h)
    d.rectangle((0, 0, S(w), S(h)), fill=(14, 14, 16, 255))
    d.rounded_rectangle((S(40), S(90), S(960), S(550)), S(18), fill=(0, 0, 0, 0))
    for y in (S(24), S(578)):
        for x in range(30, 980, 58):
            d.rounded_rectangle((S(x), y, S(x + 34), y + S(38)), S(6), fill=(0, 0, 0, 0))
    save(img, "film_frame.png", w, h)


def airplane():
    w = h = 256
    img, d = canvas(w, h)
    airplane_shape(d, S(128), S(128), S(118), math.pi / 2, (255, 255, 255, 255))
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    airplane_shape(ImageDraw.Draw(shadow), S(134), S(136), S(118), math.pi / 2, (0, 0, 0, 80))
    shadow = shadow.filter(ImageFilter.GaussianBlur(S(4)))
    img = Image.alpha_composite(shadow, img)
    save(img, "airplane.png", w, h)


def compass():
    w = h = 384
    img, d = canvas(w, h)
    c = S(192)
    d.ellipse((c - S(180), c - S(180), c + S(180), c + S(180)), outline=(255, 255, 255, 230), width=S(10))
    d.ellipse((c - S(150), c - S(150), c + S(150), c + S(150)), outline=(255, 255, 255, 150), width=S(3))
    for i in range(72):
        a = i * 2 * math.pi / 72
        r1 = S(164 if i % 9 else 150)
        d.line((c + math.cos(a) * r1, c + math.sin(a) * r1, c + math.cos(a) * S(176), c + math.sin(a) * S(176)), fill=(255, 255, 255, 200), width=S(3))
    for i, col in enumerate([(232, 52, 64, 255), (255, 255, 255, 255), (255, 255, 255, 255), (255, 255, 255, 255)]):
        a = -math.pi / 2 + i * math.pi / 2
        tip = (c + math.cos(a) * S(140), c + math.sin(a) * S(140))
        l = (c + math.cos(a - math.pi / 2) * S(24), c + math.sin(a - math.pi / 2) * S(24))
        r = (c + math.cos(a + math.pi / 2) * S(24), c + math.sin(a + math.pi / 2) * S(24))
        d.polygon([tip, l, (c, c), r], fill=col)
    d.ellipse((c - S(12), c - S(12), c + S(12), c + S(12)), fill=(40, 40, 48, 255))
    save(img, "compass.png", w, h)


def viewfinder():
    w, h = 1000, 640
    img, d = canvas(w, h)
    L, T, R, B, k, t = 30, 30, 970, 610, 110, 9
    white = (255, 255, 255, 240)
    for (x, y, dx, dy) in ((L, T, 1, 1), (R, T, -1, 1), (L, B, 1, -1), (R, B, -1, -1)):
        d.line((S(x), S(y), S(x + dx * k), S(y)), fill=white, width=S(t))
        d.line((S(x), S(y), S(x), S(y + dy * k)), fill=white, width=S(t))
    cx, cy = S(500), S(320)
    d.line((cx - S(26), cy, cx + S(26), cy), fill=(255, 255, 255, 180), width=S(4))
    d.line((cx, cy - S(26), cx, cy + S(26)), fill=(255, 255, 255, 180), width=S(4))
    d.ellipse((S(70), S(62), S(98), S(90)), fill=(240, 40, 40, 255))
    save(img, "viewfinder.png", w, h)


def speech_bubble():
    w, h = 800, 560
    img, d = canvas(w, h)
    d.ellipse((S(30), S(30), S(770), S(450)), fill=(20, 20, 24, 255))
    d.polygon([(S(200), S(380)), (S(120), S(540)), (S(330), S(420))], fill=(20, 20, 24, 255))
    d.ellipse((S(48), S(48), S(752), S(432)), fill=(255, 255, 255, 255))
    d.polygon([(S(212), S(392)), (S(140), S(512)), (S(320), S(410))], fill=(255, 255, 255, 255))
    save(img, "speech_bubble.png", w, h)


def ink_splat():
    w = h = 512
    img, d = canvas(w, h)
    rng = random.Random(21)
    c = S(256)
    pts = []
    for i in range(60):
        a = i * 2 * math.pi / 60
        r = S(150) * (0.8 + rng.random() * 0.35)
        pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
    d.polygon(pts, fill=(255, 255, 255, 255))
    for _ in range(14):
        a = rng.random() * 2 * math.pi
        dist = S(170 + rng.random() * 70)
        rr = S(8 + rng.random() * 22)
        x, y = c + math.cos(a) * dist, c + math.sin(a) * dist
        d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=(255, 255, 255, 255))
        d.line((c + math.cos(a) * S(140), c + math.sin(a) * S(140), x, y), fill=(255, 255, 255, 255), width=int(rr * 0.8))
    save(img, "ink_splat.png", w, h)


def torn_paper():
    w, h = 1000, 300
    img, d = canvas(w, h)
    rng = random.Random(8)
    top = [(S(x), S(40 + rng.random() * 26)) for x in range(0, w + 1, 14)]
    bottom = [(S(x), S(250 + rng.random() * 26)) for x in range(w, -1, -14)]
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).polygon([(x + S(6), y + S(8)) for x, y in top + bottom], fill=(0, 0, 0, 80))
    shadow = shadow.filter(ImageFilter.GaussianBlur(S(6)))
    img = Image.alpha_composite(shadow, img)
    d = ImageDraw.Draw(img)
    d.polygon(top + bottom, fill=(252, 248, 238, 255))
    save(img, "torn_paper.png", w, h)


def main():
    os.makedirs(OUT, exist_ok=True)
    for fn in (
        burst_comic, flash, crack, bolt, black_hole,
        petal, leaf, snowflake, sparkle, bubble, cloud, sun, wave,
        stamp_ring, passport_stamp, ticket, map_pin, postcard, film_frame,
        airplane, compass, viewfinder, speech_bubble, ink_splat, torn_paper,
    ):
        fn()


if __name__ == "__main__":
    main()
