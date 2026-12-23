"""Battery life model for Sprig.

Run from the project root:
    python tools/battery_model.py

All inputs are design assumptions, not measurements. Change the constants when
bench data is available.
"""

from __future__ import annotations

USABLE_CAPACITY_MAH = 180.0
SLEEP_UA = 1.5
MEASURE_UA = 0.6
REFRESH_MAH = 0.012
HOURS_PER_YEAR = 8760.0
HOURS_PER_DAY = 24.0

# Firmware guards from firmware/include/app_config.h.
MIN_REFRESH_INTERVAL_WAKES = 4
WAKE_INTERVAL_MINUTES = 15
WAKES_PER_DAY = 24 * 60 // WAKE_INTERVAL_MINUTES
MAX_REFRESHES_PER_DAY = WAKES_PER_DAY // MIN_REFRESH_INTERVAL_WAKES


def average_current_ua(refreshes_per_day: float) -> float:
    """Return the average cell current in microamps."""
    if refreshes_per_day < 0:
        raise ValueError("refreshes_per_day must be zero or more")
    display_ua = refreshes_per_day * REFRESH_MAH * 1_000.0 / HOURS_PER_DAY
    return SLEEP_UA + MEASURE_UA + display_ua


def life_years(refreshes_per_day: float) -> float:
    """Return the modelled life in years for a refresh rate."""
    current_ua = average_current_ua(refreshes_per_day)
    hours = USABLE_CAPACITY_MAH * 1000.0 / current_ua
    return hours / HOURS_PER_YEAR


def life_days(refreshes_per_day: float) -> float:
    """Return the modelled life in days for a refresh rate."""
    current_ua = average_current_ua(refreshes_per_day)
    hours = USABLE_CAPACITY_MAH * 1000.0 / current_ua
    return hours / HOURS_PER_DAY


def table() -> list[dict[str, float]]:
    rows = []
    for refreshes in (1, 2, 4, 8, 24):
        rows.append(
            {
                "refreshes_per_day": refreshes,
                "average_current_ua": average_current_ua(refreshes),
                "life_years": life_years(refreshes),
            }
        )
    return rows


def main() -> None:
    print("Sprig CR2032 battery life model")
    print(f"Usable capacity: {USABLE_CAPACITY_MAH:.0f} mAh to 2.5 V")
    print(f"Sleep + leakage: {SLEEP_UA:.1f} uA")
    print(f"Measurement average: {MEASURE_UA:.1f} uA")
    print(f"Refresh charge budget: {REFRESH_MAH:.3f} mAh")
    print()
    print(f"{'Refresh/day':>12}  {'Average uA':>11}  {'Life years':>11}")
    print(f"{'-' * 12}  {'-' * 11}  {'-' * 11}")
    for row in table():
        print(
            f"{row['refreshes_per_day']:12.0f}  "
            f"{row['average_current_ua']:11.2f}  "
            f"{row['life_years']:11.1f}"
        )
    print()
    print(
        f"Firmware guard: {MIN_REFRESH_INTERVAL_WAKES} wakes = "
        f"{MIN_REFRESH_INTERVAL_WAKES * WAKE_INTERVAL_MINUTES} min minimum gap; "
        f"max {MAX_REFRESHES_PER_DAY} refreshes/day."
    )
    print(
        f"Worst case allowed by firmware: {life_years(MAX_REFRESHES_PER_DAY):.1f} years "
        f"({life_days(MAX_REFRESHES_PER_DAY):.0f} days)."
    )


if __name__ == "__main__":
    main()
