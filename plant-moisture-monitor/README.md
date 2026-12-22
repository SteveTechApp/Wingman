# Sprig — leave-in plant moisture indicator

Working name only. Check trademarks before launch.

Sprig is a small plant marker that stays in a houseplant pot. A slim sensor section goes into the soil. A small head sits above it and shows one of three states on a reflective e-paper screen:

| State | What it means | Display |
|---|---|---|
| **DRY** | Soil moisture is below the target band. Water the plant. | Empty water-drop outline |
| **GOOD** | Soil moisture is in the target band. | Half-filled water drop |
| **WET** | Soil moisture is above the target band. Do not water. | Full water drop |

E-paper is the same display family used in Kindle e-readers. It is reflective, needs no backlight, and keeps the last image while power is off. Sprig measures every 15 minutes, then sleeps. It runs from one CR2032 coin cell.

## Status of this package

This is an engineering concept and bring-up package. It is not a finished product.

- No physical prototype has been built or tested.
- The firmware compiles for the target MCU, but it has not run on hardware.
- The calibration profiles and moisture thresholds in the firmware are placeholders. Each sensor assembly and soil type must be calibrated before the status is meaningful.
- The 3D housing is defined by dimensions, not by a final moulded CAD model.
- The raw e-paper panel needs the panel vendor's high-voltage reference circuit. The EVT build uses the vendor's module to avoid that risk at first.

## Main design decisions

1. **One CR2032 coin cell, no charger, no radio.** The cell connects directly to the MCU. A switched 3.3 V boost runs only during a measurement or a screen refresh. This gives the sensor its 3.0 V minimum and gives the display a stable supply without wasting sleep current.
2. **1.02-inch UC8175 e-paper panel.** It runs from 2.3 V, keeps its image at zero power, and fits the small head. The screen is used in portrait: 80 x 128 pixels, 14 x 21.76 mm active area. The firmware uses full refreshes only, never partial refreshes.
3. **FDC1004 capacitive sensor.** It measures the capacitance between two insulated electrodes on the sensor section. Water raises the soil dielectric constant, which raises the capacitance. A differential measurement and active shield reject noise and common-mode drift.
4. **Separate head, 100 mm sensor section and optional extenders.** The head has a sealed 5-pin socket. Fit the sensor directly for a 10 cm pot, add a sealed 100 mm extender for a 20 cm pot, or a sealed 200 mm extender for a 30 cm pot. All sections are 8 mm wide and use the same keyed 5-pin interface. The electrode pair sits 25 mm above the tip, so the measurement point is about 7.5, 17.5 or 27.5 cm below the soil surface. The head joint stays above soil; the lower joints must be sealed for soil contact. The joint uses a silicone face gasket and gold-plated spring contacts. Each assembly length has its own dry and wet calibration profile in firmware.
5. **Head size 24 x 40 x 10.5 mm.** The CR2032 is on the back. The screen is on the front. The sealed sensor socket is in the bottom. Target weight is under 25 g with the battery.
6. **Refresh policy that protects the cell.** A status change is written only after confirmation. Drying changes need two readings in a row. Wetting changes apply at once. Refreshes are at least 60 minutes apart. A maintenance full refresh runs every 24 hours to clear ghosting.
7. **Three states, no app.** There is no radio, no button and no cloud account. The rep or plant owner reads the screen. A service pad is used for production calibration only.

## Battery life model

Assumptions: 180 mAh usable from a CR2032 down to a 2.5 V cutoff, 1.5 µA sleep and leakage, 0.6 µA average measurement load, and 0.012 mAh per screen refresh (about twice the panel's nominal refresh energy).

| Refreshes per day | Average current | Model life |
|---:|---:|---:|
| 1 | 2.6 µA | about 7.9 years |
| 2 | 3.1 µA | about 6.6 years |
| 4 | 4.1 µA | about 5.0 years |
| 8 | 6.1 µA | about 3.4 years |
| 24 (worst case allowed by firmware) | 14.1 µA | about 1.5 years |

Use **3 to 5 years** as the design target for normal use, not as a guarantee. A 15-minute worst-case refresh rate would drain the cell in months, so the firmware enforces the 60-minute minimum gap. See [docs/ENGINEERING.md](docs/ENGINEERING.md) for the full budget.

## File map

| Path | Purpose |
|---|---|
| [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) | Requirements, states, mechanical targets, limits and open items |
| [docs/ENGINEERING.md](docs/ENGINEERING.md) | Architecture, power budget, sensor theory, calibration and mechanical stack |
| [docs/VALIDATION_PLAN.md](docs/VALIDATION_PLAN.md) | Prototype stages, bench tests, calibration method and pilot plan |
| [docs/COMMERCIAL_ANALYSIS.md](docs/COMMERCIAL_ANALYSIS.md) | Competitor price map, pricing model and SWOT |
| [docs/ui-preview.png](docs/ui-preview.png) | Exact 1-bit display art for all three states |
| [docs/mechanical.png](docs/mechanical.png) | Head and modular sensor/extender concept |
| [hardware/BOM.csv](hardware/BOM.csv) | EVT and production bill of materials |
| [hardware/PINOUT.md](hardware/PINOUT.md) | MCU, sensor, boost, display and head socket connections |
| [hardware/STEM_ELECTRODE.md](hardware/STEM_ELECTRODE.md) | Sensor section, electrodes, extenders, coating and sealing |
| [hardware/JOINT_DESIGN.md](hardware/JOINT_DESIGN.md) | Sealed 5-pin joint, materials and wet-soil soak coupon |
| [firmware/](firmware/) | PlatformIO STM32L031 firmware |
| [tools/battery_model.py](tools/battery_model.py) | Recalculates the battery table |
| [tools/build_ui.py](tools/build_ui.py) | Generates the display bitmaps and preview |
| [tools/make_mechanical_png.py](tools/make_mechanical_png.py) | Generates the head and modular stem drawing |
| [tools/run_policy_test.py](tools/run_policy_test.py) | Compiles and runs the host policy tests with Zig |

## Build and check

Display art and preview:

```bash
python tools/build_ui.py
```

Battery model:

```bash
python tools/battery_model.py
```

Python model tests:

```bash
python tools/test_models.py
```

Firmware build (PlatformIO CLI):

```bash
cd firmware
pio run
```

Host policy tests (needs the `ziglang` Python package):

```bash
python tools/run_policy_test.py
```

The firmware build target uses PlatformIO's `nucleo_l031k6` board definition. It is the same STM32L031 die with the same 32 KB flash and 8 KB RAM as the TSSOP-20 part in the BOM. The pin map is for the TSSOP-20 package.

Set `STEM_LENGTH_CM` in `firmware/include/app_config.h` to 10, 20 or 30 for the fitted assembly. The default is 10. The firmware selects the matching dry and wet calibration profile.

### Bench calibration mode

Build the bench calibration environment:

```bash
cd firmware
pio run -e sprig_bench
```

Upload it the same way as the normal build. Connect a 3.3 V USB-serial adapter: adapter RX to TP6/PA6, adapter GND to TP2/GND. Do not connect the adapter VCC. Set the adapter to 9600 baud, 8 data bits, no parity, 1 stop bit. The firmware prints one line per second:

```text
VBAT_MV=2990 CAP_PF=3.456 STEM_CM=10
```

`CAP_PF` is the raw differential capacitance before calibration. It prints `ERR` if the sensor read fails. Bench mode keeps the 3.3 V rail off between samples, but the MCU stays awake, so use a bench supply for long runs. The display is not refreshed in this mode.

## Next steps before tooling

1. Build the EVT on a bench board with the Waveshare 1.02-inch module and a hand-made 100 mm sensor section with 100 and 200 mm extenders. Measure sleep current and refresh energy.
2. Run the dry-down and wet-up tests in at least three substrates. Replace the placeholder thresholds.
3. Measure the FDC1004 reading in air, dry mix, field capacity and saturated mix for the 100, 200 and 300 mm assemblies. Check that wet soil stays inside the +/-15 pF input range and that the shield load stays under 400 pF.
4. Build one custom head PCB and fit the raw panel with the vendor reference circuit. Check the FPC bend and the optical window.
5. Soak mated sensor and extender joints in wet soil for 500 hours. Check for water ingress and stable contact resistance before tooling.
6. Run a 30-day catch-and-water trial in a home. Log false Dry and false Wet events.
7. Only then commit to a mould, a sealing method and a production test fixture.
