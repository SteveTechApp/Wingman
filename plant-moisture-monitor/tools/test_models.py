"""Tests for the project's Python models and generated UI assets.

Run from the project root:
    python tools/test_models.py
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import battery_model  # noqa: E402
import build_ui  # noqa: E402


class BatteryModelTests(unittest.TestCase):
    def test_zero_refreshes_uses_base_load(self) -> None:
        self.assertAlmostEqual(
            battery_model.average_current_ua(0),
            battery_model.SLEEP_UA + battery_model.MEASURE_UA,
        )

    def test_more_refreshes_shorten_life(self) -> None:
        lives = [battery_model.life_years(n) for n in (1, 2, 4, 8, 24)]
        self.assertEqual(lives, sorted(lives, reverse=True))
        self.assertEqual(len(set(lives)), len(lives))

    def test_worst_case_guard_is_about_eighteen_months(self) -> None:
        days = battery_model.life_days(battery_model.MAX_REFRESHES_PER_DAY)
        self.assertGreater(days, 365)
        self.assertLess(days, 730)

    def test_typical_life_is_in_design_range(self) -> None:
        years = battery_model.life_years(4)
        self.assertGreater(years, 3.0)
        self.assertLess(years, 7.0)

    def test_negative_refresh_rate_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            battery_model.average_current_ua(-1)


class DisplayArtTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.frames = {state: build_ui.frame_to_bytes(build_ui.make_frame(state)) for state in build_ui.STATES}

    def test_each_frame_is_the_panel_size(self) -> None:
        for state, raw in self.frames.items():
            self.assertEqual(len(raw), build_ui.BYTES, state)
            self.assertEqual(len(raw), 1280, state)

    def test_states_are_distinct(self) -> None:
        self.assertEqual(len(set(self.frames.values())), 3)

    def test_each_frame_has_black_and_white_pixels(self) -> None:
        for state, raw in self.frames.items():
            ones = sum(bin(value).count("1") for value in raw)
            self.assertGreater(ones, 1000, state)
            self.assertLess(ones, 1280 * 8 - 100, state)

    def test_1_means_white_and_0_means_black(self) -> None:
        raw = self.frames["DRY"]
        # A corner pixel is paper, not ink.
        self.assertEqual(raw[0] & 0x80, 0x80)
        # The DRY text area must contain ink.
        text_region = raw[76 * build_ui.BYTES_PER_ROW : (76 + 21) * build_ui.BYTES_PER_ROW]
        self.assertTrue(any(value != 0xFF for value in text_region))

    def test_generated_files_match_frames(self) -> None:
        generated = (ROOT / "firmware" / "src" / "ui_bitmaps.c").read_text(encoding="ascii")
        for state in build_ui.STATES:
            array_start = generated.index(f"ui_bitmap_{state.lower()}")
            sample = f"0x{self.frames[state][0]:02X}, 0x{self.frames[state][1]:02X}"
            self.assertIn(sample, generated[array_start:])


if __name__ == "__main__":
    unittest.main(verbosity=2)
