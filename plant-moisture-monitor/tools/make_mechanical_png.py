"""Draw the head and modular stem dimension concept as a PNG.

Run from the project root:
    python tools/make_mechanical_png.py

Output:
    docs/mechanical.png

This is a dimension concept, not a manufacturing drawing. It shows the stack
that sets the 10.5 mm head depth, the sealed head socket, and the 100 mm
sensor section with optional 100 and 200 mm extenders.
"""

from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import build_ui  # noqa: E402

OUT = ROOT / "docs" / "mechanical.png"

BG = (247, 246, 241)
INK = (27, 27, 29)
MUTED = (92, 92, 96)
LINE = (150, 148, 140)
ACCENT = (36, 92, 70)
SCREEN_BG = (244, 241, 232)
WINDOW = (214, 211, 200)

HEAD_W = 24.0
HEAD_H = 40.0
HEAD_D = 10.5
WINDOW_W = 15.0
WINDOW_H = 23.0
ACTIVE_W = 14.0
ACTIVE_H = 21.76
DOOR_D = 21.0
STEM_W = 8.0
SENSOR_LEN = 100.0


def font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    names = (
        ["arialbd.ttf", "DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"]
        if bold
        else ["arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"]
    )
    for name in names:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def arrow(draw: ImageDraw.ImageDraw, start: tuple[float, float], end: tuple[float, float], colour=LINE) -> None:
    draw.line([start, end], fill=colour, width=1)
    for point, other in ((start, end), (end, start)):
        dx = other[0] - point[0]
        dy = other[1] - point[1]
        length = max((dx * dx + dy * dy) ** 0.5, 1.0)
        ux, uy = dx / length, dy / length
        px, py = -uy, ux
        size = 5.0
        tip = point
        base = (point[0] + ux * size * 2.2, point[1] + uy * size * 2.2)
        draw.polygon(
            [
                tip,
                (base[0] + px * size, base[1] + py * size),
                (base[0] - px * size, base[1] - py * size),
            ],
            fill=colour,
        )


def h_dim(draw: ImageDraw.ImageDraw, x1: float, x2: float, y: float, label: str, text_y: float | None = None) -> None:
    arrow(draw, (x1, y), (x2, y))
    draw.line([(x1, y - 7), (x1, y + 7)], fill=LINE, width=1)
    draw.line([(x2, y - 7), (x2, y + 7)], fill=LINE, width=1)
    f = font(14)
    w = draw.textlength(label, font=f)
    draw.text(((x1 + x2 - w) / 2, text_y if text_y is not None else y + 8), label, font=f, fill=INK)


def v_dim(draw: ImageDraw.ImageDraw, x: float, y1: float, y2: float, label: str, text_x: float | None = None) -> None:
    arrow(draw, (x, y1), (x, y2))
    draw.line([(x - 7, y1), (x + 7, y1)], fill=LINE, width=1)
    draw.line([(x - 7, y2), (x + 7, y2)], fill=LINE, width=1)
    f = font(14)
    box = draw.textbbox((0, 0), label, font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    tx = text_x if text_x is not None else x + 12
    draw.text((tx, (y1 + y2 - h) / 2), label, font=f, fill=INK)


def rounded(draw: ImageDraw.ImageDraw, box, radius, fill=None, outline=INK, width=2):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def draw_head_front(draw: ImageDraw.ImageDraw, ox: float, oy: float, scale: float, frames: dict[str, bytes]) -> None:
    w = HEAD_W * scale
    h = HEAD_H * scale
    rounded(draw, [ox, oy, ox + w, oy + h], radius=4.0 * scale, fill=(252, 251, 247), outline=INK, width=3)
    # Window
    win_x = ox + (HEAD_W - WINDOW_W) / 2 * scale
    win_y = oy + 8.5 * scale
    rounded(
        draw,
        [win_x, win_y, win_x + WINDOW_W * scale, win_y + WINDOW_H * scale],
        radius=2.0 * scale,
        fill=WINDOW,
        outline=MUTED,
        width=1,
    )
    # Active area with the GOOD frame
    act_x = ox + (HEAD_W - ACTIVE_W) / 2 * scale
    act_y = oy + (HEAD_H - ACTIVE_H) / 2 * scale
    act_w = ACTIVE_W * scale
    act_h = ACTIVE_H * scale
    raw = frames["GOOD"]
    for py in range(build_ui.HEIGHT):
        for px in range(build_ui.WIDTH):
            byte = raw[py * build_ui.BYTES_PER_ROW + px // 8]
            white = (byte >> (7 - (px % 8))) & 1
            x1 = act_x + px / build_ui.WIDTH * act_w
            x2 = act_x + (px + 1) / build_ui.WIDTH * act_w
            y1 = act_y + py / build_ui.HEIGHT * act_h
            y2 = act_y + (py + 1) / build_ui.HEIGHT * act_h
            draw.rectangle([x1, y1, x2, y2], fill=SCREEN_BG if white else INK)

    # Socket and stem stub below the head
    stem_x = ox + (HEAD_W - STEM_W) / 2 * scale
    stem_top = oy + h
    stem_bottom = stem_top + 48
    draw.rectangle([stem_x, stem_top, stem_x + STEM_W * scale, stem_bottom], fill=(236, 232, 220), outline=INK, width=2)
    # Break line
    mid = (stem_top + stem_bottom) / 2
    draw.line([(stem_x - 10, mid), (stem_x + STEM_W * scale + 10, mid)], fill=BG, width=8)
    for offset in (-4, 0, 4):
        draw.line([(stem_x - 8, mid + offset), (stem_x + STEM_W * scale + 8, mid + offset - 4)], fill=MUTED, width=1)

    # Dimensions
    h_dim(draw, ox, ox + w, oy + h + 58, "24.0 mm", oy + h + 65)
    v_dim(draw, ox + w + 34, oy, oy + h, "40.0 mm")
    # Window callout
    f = font(13)
    draw.line([(win_x + WINDOW_W * scale, win_y + 8), (ox + w + 36, win_y + 8)], fill=LINE, width=1)
    draw.text((ox + w + 40, win_y + 1), "window", font=f, fill=MUTED)
    draw.text((ox + w + 40, win_y + 16), "15.0 x 23.0", font=f, fill=INK)
    draw.text((ox + w + 40, win_y + 32), "active 14.0 x 21.76", font=f, fill=MUTED)
    # Socket callout
    draw.text((ox + 4, oy + h + 84), "socket: sealed 5-pin; stem 8.0 mm FR4", font=f, fill=MUTED)


def draw_head_back(draw: ImageDraw.ImageDraw, ox: float, oy: float, scale: float) -> None:
    w = HEAD_W * scale
    h = HEAD_H * scale
    rounded(draw, [ox, oy, ox + w, oy + h], radius=4.0 * scale, fill=(252, 251, 247), outline=INK, width=3)
    cx = ox + w / 2
    cy = oy + 20.0 * scale
    r = DOOR_D / 2 * scale
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(234, 231, 222), outline=INK, width=2)
    draw.ellipse([cx - r + 5, cy - r + 5, cx + r - 5, cy + r - 5], outline=MUTED, width=1)
    # Coin-turn slot
    draw.rounded_rectangle([cx - 17, cy - 4, cx + 17, cy + 4], radius=4, fill=INK)
    # Socket boss
    stem_x = ox + (HEAD_W - 8.4) / 2 * scale
    draw.rounded_rectangle(
        [stem_x, oy + h - 5, stem_x + 8.4 * scale, oy + h + 7],
        radius=3,
        fill=(220, 216, 204),
        outline=INK,
        width=2,
    )
    f = font(14)
    label = "sealed battery door"
    lw = draw.textlength(label, font=f)
    draw.text((ox + (w - lw) / 2, oy + h + 22), label, font=f, fill=INK)
    sub = "CR2032, 21.0 mm door"
    sw = draw.textlength(sub, font=font(12))
    draw.text((ox + (w - sw) / 2, oy + h + 42), sub, font=font(12), fill=MUTED)
    # Door diameter
    h_dim(draw, cx - r, cx + r, cy + r + 22, "21.0 mm", cy + r + 30)


def draw_head_side(draw: ImageDraw.ImageDraw, ox: float, oy: float, scale: float) -> None:
    w = HEAD_D * scale
    h = HEAD_H * scale
    rounded(draw, [ox, oy, ox + w, oy + h], radius=2.0 * scale, fill=(252, 251, 247), outline=INK, width=3)
    # Front lens line
    lens_x = ox + 1.2 * scale
    draw.line([(lens_x, oy + 9 * scale), (lens_x, oy + 31 * scale)], fill=ACCENT, width=3)
    # Panel, PCB, battery bands
    panel_x = ox + 2.0 * scale
    draw.line([(panel_x, oy + 9 * scale), (panel_x, oy + 31 * scale)], fill=INK, width=2)
    pcb_x = ox + 3.0 * scale
    draw.line([(pcb_x, oy + 3 * scale), (pcb_x, oy + h - 3 * scale)], fill=(90, 120, 170), width=3)
    bat_x1 = ox + 4.2 * scale
    bat_x2 = ox + 7.4 * scale
    draw.rounded_rectangle(
        [bat_x1, oy + 9.5 * scale, bat_x2, oy + 30.5 * scale],
        radius=3,
        fill=(215, 212, 202),
        outline=INK,
        width=1,
    )
    f = font(13)
    labels = [
        ("lens / front shell", 1.2),
        ("e-paper panel", 2.0),
        ("PCB 0.8 mm", 3.0),
        ("CR2032 3.2 mm", 5.8),
        ("back shell / door", 9.2),
    ]
    for text, x_mm in labels:
        y = oy + 5 + labels.index((text, x_mm)) * 67
        draw.line([(ox + x_mm * scale, oy + 20 * scale), (ox + w + 18, y + 6)], fill=LINE, width=1)
        draw.text((ox + w + 22, y), text, font=f, fill=INK)
    h_dim(draw, ox, ox + w, oy + h + 34, "10.5 mm", oy + h + 42)


def draw_assemblies(draw: ImageDraw.ImageDraw) -> None:
    f_title = font(20, bold=True)
    f = font(13)
    draw.text(
        (70, 610),
        "Modular stem: 100 mm sensor section + optional sealed 100 / 200 mm extenders",
        font=f_title,
        fill=INK,
    )
    scale = 2.5  # px per mm, horizontal
    x0 = 90
    y0 = 670
    row_gap = 96
    configs = (
        (0, "10 cm pot: sensor only"),
        (100, "20 cm pot: sensor + 100 mm extender"),
        (200, "30 cm pot: sensor + 200 mm extender"),
    )
    for index, (ext_len, label) in enumerate(configs):
        total = SENSOR_LEN + ext_len
        y = y0 + index * row_gap
        tip_x = x0 + total * scale
        sensor_left = tip_x - SENSOR_LEN * scale
        h = STEM_W * scale
        # Stem body
        draw.rounded_rectangle(
            [x0, y, tip_x, y + h],
            radius=8,
            fill=(236, 232, 220),
            outline=INK,
            width=2,
        )
        # Flatten the left end at the head seat
        draw.rectangle([x0, y, x0 + 8, y + h], fill=(236, 232, 220))
        draw.line([(x0, y), (x0, y + h)], fill=INK, width=2)
        # Sealed joint between extender and sensor
        if ext_len > 0:
            draw.rectangle(
                [sensor_left - 5, y - 3, sensor_left + 5, y + h + 3],
                fill=(210, 205, 190),
                outline=ACCENT,
                width=2,
            )
        # Electrode zone: 15 mm to 35 mm above the tip
        elec_left = tip_x - 35 * scale
        elec_right = tip_x - 15 * scale
        draw.rectangle([elec_left, y + 3, elec_right, y + h - 3], fill=(120, 150, 120), outline=ACCENT, width=1)
        # Tip mark
        draw.line([(tip_x, y - 8), (tip_x, y + h + 8)], fill=LINE, width=1)
        # Labels
        draw.text((x0, y - 26), label, font=font(15, bold=True), fill=INK)
        draw.text(
            (x0 + 310, y - 26),
            f"electrode centre 25 mm above tip  |  depth about {total - 25} mm below soil",
            font=f,
            fill=MUTED,
        )
        h_dim(draw, x0, tip_x, y + h + 24, f"{total} mm total", y + h + 30)


def main() -> None:
    frames = build_ui.build_bitmaps()
    img = Image.new("RGB", (1500, 1000), BG)
    draw = ImageDraw.Draw(img)

    draw.text((60, 28), "Sprig head and modular stem concept", font=font(30, bold=True), fill=INK)
    draw.text(
        (60, 68),
        "Dimensions in mm. Concept only; not a manufacturing drawing. Head 24.0 x 40.0 x 10.5 mm.",
        font=font(15),
        fill=MUTED,
    )
    draw.line([(60, 98), (1440, 98)], fill=LINE, width=1)

    scale = 9.0
    top = 130
    draw_head_front(draw, 80, top, scale, frames)
    draw_head_back(draw, 500, top, scale)
    draw_head_side(draw, 820, top, scale)

    # Small notes to the right of the side view
    notes = [
        "Front: 80 x 128 e-paper in portrait.",
        "Back: CR2032 under a sealed door.",
        "Head socket: sealed 5-pin under skirt.",
        "Stem: 100 mm sensor + optional extenders.",
        "Extenders: 100 mm and 200 mm, sealed joints.",
    ]
    for i, note in enumerate(notes):
        draw.text((1085, 150 + i * 34), note, font=font(14), fill=MUTED)

    draw_assemblies(draw)
    draw.text(
        (70, 950),
        "Electrode pair: two 2.0 x 20 mm copper strips, 1.0 mm gap, active shield on SHLD1 / SHLD2.",
        font=font(13),
        fill=MUTED,
    )
    draw.text(
        (70, 972),
        "Joint symbol = sealed 5-pin joint. Head socket sits above soil; lower joints are rated for soil contact.",
        font=font(13),
        fill=MUTED,
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT)
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
