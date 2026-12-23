"""Build the three 1-bit e-paper frames and a preview image.

Run from the project root:
    python tools/build_ui.py

Outputs:
    firmware/src/ui_bitmaps.h
    firmware/src/ui_bitmaps.c
    docs/ui-preview.png

The panel is 80 x 128 pixels in portrait. A bit value of 1 is white and 0 is
black, matching the UC8175 frame format. The bitmap is streamed to the panel
one byte per eight horizontal pixels, MSB first, row by row.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
FIRMWARE_SRC = ROOT / "firmware" / "src"

WIDTH = 80
HEIGHT = 128
BYTES_PER_ROW = WIDTH // 8
BYTES = WIDTH * HEIGHT // 8

SS = 4  # supersampling for the drop icon

# 5 x 7 pixel glyphs. Only the letters used by the three states are needed.
GLYPHS: dict[str, list[str]] = {
    # 4-wide letters are used where they stay clear at 3x scale.
    "D": ["1110", "1001", "1001", "1001", "1001", "1001", "1110"],
    "R": ["1110", "1001", "1001", "1110", "1010", "1001", "1001"],
    "G": ["0111", "1000", "1000", "1011", "1001", "1001", "0110"],
    "O": ["0110", "1001", "1001", "1001", "1001", "1001", "0110"],
    "E": ["1111", "1000", "1000", "1110", "1000", "1000", "1111"],
    # Y, T and W keep 5 columns so the stem or centre stroke is centred.
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
}

STATES = ("DRY", "GOOD", "WET")


def _scaled(value: float) -> int:
    return int(round(value * SS))


def _drop_polygon(cx: float, top: float, width: float, height: float) -> list[tuple[int, int]]:
    """Return the cone part of a drop as scaled polygon points."""
    bottom_shoulder = top + height * 0.66
    return [
        (_scaled(cx), _scaled(top)),
        (_scaled(cx + width / 2), _scaled(bottom_shoulder)),
        (_scaled(cx - width / 2), _scaled(bottom_shoulder)),
    ]


def _draw_drop_shape(
    draw: ImageDraw.ImageDraw,
    cx: float,
    top: float,
    width: float,
    height: float,
    fill: int,
) -> None:
    """Draw a filled drop shape: a cone merged with a rounded lower bulb."""
    bulb_cy = top + height * 0.64
    bulb_rx = width / 2
    bulb_ry = height * 0.36
    draw.polygon(_drop_polygon(cx, top, width, height), fill=fill)
    draw.ellipse(
        [
            _scaled(cx - bulb_rx),
            _scaled(bulb_cy - bulb_ry),
            _scaled(cx + bulb_rx),
            _scaled(bulb_cy + bulb_ry),
        ],
        fill=fill,
    )


def _drop_mask() -> Image.Image:
    """Return a mask of the inner (white) area of the drop at native size."""
    mask = Image.new("L", (WIDTH * SS, HEIGHT * SS), 0)
    draw = ImageDraw.Draw(mask)
    _draw_drop_shape(draw, 40.0, 14.0, 23.4, 32.8, 255)
    mask = mask.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    return mask.point(lambda p: 255 if p >= 128 else 0)


def _icon_layer(state: str) -> Image.Image:
    """Draw the water-drop icon at 4x, downsample, and return an L image."""
    icon = Image.new("L", (WIDTH * SS, HEIGHT * SS), 255)
    draw = ImageDraw.Draw(icon)

    cx, top, width, height = 40.0, 14.0, 30.0, 42.0

    # Black outer drop.
    _draw_drop_shape(draw, cx, top, width, height, 0)

    # White inner drop leaves a 3-4 px outline.
    _draw_drop_shape(draw, cx, top + 5.0, width * 0.78, height * 0.78, 255)

    # White water fill, clipped to the inner drop. A black outline stays.
    inner = Image.new("L", (WIDTH * SS, HEIGHT * SS), 0)
    inner_draw = ImageDraw.Draw(inner)
    _draw_drop_shape(inner_draw, cx, top + 5.0, width * 0.78, height * 0.78, 255)

    if state in ("GOOD", "WET"):
        fill = Image.new("L", (WIDTH * SS, HEIGHT * SS), 0)
        fill_draw = ImageDraw.Draw(fill)
        if state == "WET":
            fill_draw.rectangle([0, 0, WIDTH * SS, HEIGHT * SS], fill=255)
        else:
            waterline = 40.0 * SS
            fill_draw.rectangle([0, waterline, WIDTH * SS, HEIGHT * SS], fill=255)
        clipped = ImageChops.multiply(inner, fill)
        icon.paste(0, (0, 0), clipped)

    if state == "WET":
        # A narrow white glint inside the drop, away from the outline.
        hl = Image.new("L", (WIDTH * SS, HEIGHT * SS), 0)
        hl_draw = ImageDraw.Draw(hl)
        hl_draw.ellipse(
            [_scaled(35.5), _scaled(30.5), _scaled(37.3), _scaled(39.0)],
            fill=255,
        )
        icon.paste(255, (0, 0), hl)

    icon = icon.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    return icon.point(lambda p: 0 if p < 150 else 255)


def _text_width(text: str, scale: int) -> int:
    gap = 3 * scale
    return sum(len(GLYPHS[char][0]) * scale for char in text) + (len(text) - 1) * gap


def _draw_text(img: Image.Image, text: str, y: int, scale: int = 3, value: int = 0) -> None:
    """Draw text with the pixel font, centred horizontally."""
    x0 = (WIDTH - _text_width(text, scale)) // 2
    cursor_x = x0
    for char in text:
        rows = GLYPHS[char]
        for row_index, row in enumerate(rows):
            for col_index, col in enumerate(row):
                if col == "1":
                    left = cursor_x + col_index * scale
                    top = y + row_index * scale
                    img.paste(
                        value,
                        (left, top, left + scale - 1, top + scale - 1),
                    )
        cursor_x += (len(rows[0]) + 3) * scale


def make_frame(state: str) -> Image.Image:
    """Return an 80 x 128 L image for one state: 0 black, 255 white."""
    if state not in STATES:
        raise ValueError(f"unknown state: {state}")
    img = _icon_layer(state)
    _draw_text(img, state, 76, scale=3, value=0)
    return img


def frame_to_bytes(img: Image.Image) -> bytes:
    """Pack an 80 x 128 L image into the panel's 1-bit frame format."""
    if img.size != (WIDTH, HEIGHT):
        raise ValueError(f"bad frame size: {img.size}")
    out = bytearray(BYTES)
    for y in range(HEIGHT):
        for x in range(WIDTH):
            if img.getpixel((x, y)) >= 128:
                out[y * BYTES_PER_ROW + x // 8] |= 0x80 >> (x % 8)
    return bytes(out)


def _font(size: int, bold: bool = False) -> ImageFont.ImageFont:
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


def build_preview(frames: dict[str, bytes]) -> Image.Image:
    """Render a 4x preview of the three states on a paper-like background."""
    paper = (244, 241, 232)
    ink = (26, 26, 26)
    card_scale = 4
    gap = 28
    margin = 30
    label_h = 42
    title_h = 66

    card_w = WIDTH * card_scale
    card_h = HEIGHT * card_scale
    total_w = margin * 2 + card_w * 3 + gap * 2
    total_h = title_h + card_h + label_h + margin

    preview = Image.new("RGB", (total_w, total_h), (236, 234, 226))
    draw = ImageDraw.Draw(preview)
    title_font = _font(26, bold=True)
    sub_font = _font(15)
    label_font = _font(22, bold=True)

    draw.text((margin, 14), "Sprig e-paper UI", font=title_font, fill=(24, 24, 24))
    draw.text(
        (margin, 44),
        "80 x 128 pixels, 1-bit, portrait. Shown at 4x. 1 = white, 0 = black.",
        font=sub_font,
        fill=(70, 70, 70),
    )

    for index, state in enumerate(STATES):
        raw = frames[state]
        x0 = margin + index * (card_w + gap)
        y0 = title_h
        for y in range(HEIGHT):
            for x in range(WIDTH):
                byte = raw[y * BYTES_PER_ROW + x // 8]
                white = (byte >> (7 - (x % 8))) & 1
                colour = paper if white else ink
                draw.rectangle(
                    [
                        x0 + x * card_scale,
                        y0 + y * card_scale,
                        x0 + (x + 1) * card_scale - 1,
                        y0 + (y + 1) * card_scale - 1,
                    ],
                    fill=colour,
                )
        draw.rectangle(
            [x0 - 1, y0 - 1, x0 + card_w, y0 + card_h],
            outline=(170, 165, 150),
            width=1,
        )
        label = state
        label_w = draw.textlength(label, font=label_font)
        draw.text(
            (x0 + (card_w - label_w) / 2, y0 + card_h + 10),
            label,
            font=label_font,
            fill=(24, 24, 24),
        )
    return preview


def _format_bytes(name: str, data: bytes) -> str:
    lines = [f"const uint8_t {name}[UI_BITMAP_BYTES] = {{"]
    for offset in range(0, len(data), 16):
        chunk = data[offset : offset + 16]
        lines.append("    " + ", ".join(f"0x{value:02X}" for value in chunk) + ",")
    lines.append("};")
    return "\n".join(lines)


def build_bitmaps() -> dict[str, bytes]:
    """Generate the firmware bitmap files and the preview, return the frames."""
    DOCS.mkdir(parents=True, exist_ok=True)
    FIRMWARE_SRC.mkdir(parents=True, exist_ok=True)

    frames = {state: frame_to_bytes(make_frame(state)) for state in STATES}
    if len(set(frames.values())) != len(STATES):
        raise RuntimeError("two states produced the same frame")

    preview = build_preview(frames)
    preview.save(DOCS / "ui-preview.png")

    header = f"""/* Generated by tools/build_ui.py. Do not edit by hand. */
#ifndef UI_BITMAPS_H
#define UI_BITMAPS_H

#include <stdint.h>

#define UI_BITMAP_WIDTH  {WIDTH}u
#define UI_BITMAP_HEIGHT {HEIGHT}u
#define UI_BITMAP_BYTES  {BYTES}u

extern const uint8_t ui_bitmap_dry[UI_BITMAP_BYTES];
extern const uint8_t ui_bitmap_good[UI_BITMAP_BYTES];
extern const uint8_t ui_bitmap_wet[UI_BITMAP_BYTES];

#endif
"""
    source = (
        "/* Generated by tools/build_ui.py. Do not edit by hand. */\n"
        '#include "ui_bitmaps.h"\n\n'
        + _format_bytes("ui_bitmap_dry", frames["DRY"])
        + "\n\n"
        + _format_bytes("ui_bitmap_good", frames["GOOD"])
        + "\n\n"
        + _format_bytes("ui_bitmap_wet", frames["WET"])
        + "\n"
    )
    (FIRMWARE_SRC / "ui_bitmaps.h").write_text(header, encoding="ascii", newline="\n")
    (FIRMWARE_SRC / "ui_bitmaps.c").write_text(source, encoding="ascii", newline="\n")
    return frames


def main() -> None:
    frames = build_bitmaps()
    for state in STATES:
        print(f"{state}: {len(frames[state])} bytes")
    print(f"Wrote {DOCS / 'ui-preview.png'}")
    print(f"Wrote {FIRMWARE_SRC / 'ui_bitmaps.h'}")
    print(f"Wrote {FIRMWARE_SRC / 'ui_bitmaps.c'}")


if __name__ == "__main__":
    main()
