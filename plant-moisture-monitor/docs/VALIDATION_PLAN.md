# Sprig validation plan

Version 0.1. This plan starts with a bench prototype and ends with a small home pilot. Each stage has an exit condition. Do not move to the next stage if an exit condition fails without recording why.

## 1. Build stages

| Stage | Build | Purpose |
|---|---|---|
| B0 | Bench boards on a connector: STM32L031 dev board or custom EVT head, Waveshare 1.02-inch module, FDC1004 breakout, CR2032 holder, hand-made 100 mm sensor section and 100/200 mm extenders | Prove sensor, display, sleep and refresh |
| B1 | Custom head PCB, raw panel, custom 100 mm sensor section and 100/200 mm extenders, 3D-printed head | Prove size, stack, sealing, joints and panel circuit |
| B2 | 20 units, same PCB and modular stem construction, production firmware | Calibration, pilot, reliability |
| B3 | Tooled housing, production test fixture | Manufacture |

## 2. Bench electrical tests

Instrumentation: Nordic PPK2 or Otii Arc, bench supply with current limit, multimeter, oscilloscope with a current probe, thermocouple or thermal chamber.

| ID | Test | Method | Pass condition |
|---|---|---|---|
| E1 | Sleep current | Hold the unit in Stop mode with the display asleep, 3.0 V, 25 °C. Measure for 10 minutes. | 2.0 µA or less for the whole head |
| E2 | Boost off leakage | Disable the boost, measure VIN current. | 0.2 µA or less |
| E3 | Sensor wake charge | Trigger 96 measurements at 15-minute intervals. Log charge per wake. | 0.8 µA average or less |
| E4 | Refresh charge | Trigger 20 full refreshes. Log charge per refresh at 3.0 V and 2.5 V. | 0.012 mAh or less at 3.0 V |
| E5 | Refresh sag | Use a CR2032 aged to 2.6 V open-circuit, at 5 °C. Capture VDD during refresh. | VDD never below 2.3 V; no reset; image complete |
| E6 | Low-battery stop | Reduce supply to 2.45 V. Wait three wakes. | No measurement or refresh; last image intact |
| E7 | Recovery | Raise supply to 2.6 V. Wait one wake. | Measurement and refresh resume |
| E8 | Panel sleep | After a refresh, leave the boost off for 24 hours. | No image fade, no panel current drawn from the cell |
| E9 | RTC accuracy | Compare 100 wakes against a reference clock. | Within +/- 2 minutes over 24 hours at room temperature |
| E10 | Back-up state | Remove and reinsert the cell after a refresh. | Old image remains; first wake measures and refreshes |
| E11 | Sensor fault | Disconnect the sensor or an extender during a wake. | No refresh; last state kept; next wake retries |
| E12 | ESD | Contact and air discharge on the sensor, extenders and head seams per IEC 61000-4-2, level 3. | No reset that changes the displayed state; no damage |
| E13 | Extender continuity | Fit the 100 mm and 200 mm extenders. Measure contact resistance on all five lines before and after 50 mating cycles and a wet-soil soak. | Contact resistance under 1 ohm; no open or intermittent line; reading stable |
| E14 | Bench calibration output | Build `sprig_bench`, connect a 3.3 V USB-serial adapter to TP6/PA6 and TP2/GND at 9600 8N1. Run with the sensor connected and then disconnected. | One line per second with battery mV and raw capacitance; `CAP_PF=ERR` when disconnected; no display refresh |

## 3. Sensor characterisation

### 3.1 Substrates

Use at least three substrates:

1. Standard peat/perlite houseplant mix (about 60/40 by volume).
2. Coco coir with perlite (about 70/30).
3. Gritty succulent mix (about 50/50 mineral grit and organic).

For each substrate, prepare a batch at five moisture levels: air-dry, 25%, 50%, 75% and saturated/container capacity. Measure gravimetric water content by drying samples at 105 °C to constant mass. Record the volumetric water content if bulk density is known.

### 3.2 Electrode and assembly tests

| ID | Test | Method | Pass condition |
|---|---|---|---|
| S1 | Air reading | Probe in air, dry, 25 °C. | Stable within +/- 0.1 pF over 10 minutes |
| S2 | Dry and wet range | 100, 200 and 300 mm assemblies (sensor alone, +E100, +E200) in each substrate. | Wet reading stays below 14.5 pF differential; dry reading above 0.5 pF |
| S3 | Saturation | Submerge the electrode area in water. | Reading plateaus; no clipping flag; returns to air reading after drying |
| S4 | Repeatability | Insert and remove the 100, 200 and 300 mm assemblies 10 times in the same pot. | Status unchanged in at least 9 of 10 insertions for each assembly |
| S5 | Position sensitivity | Rotate the assembly 90 degrees and move it 2 cm. | Status unchanged unless the soil is within one hysteresis band of a threshold |
| S6 | Depth response | Water from the top, log 100, 200 and 300 mm assemblies. | Wetting is detected within 30 minutes at the intended measurement depth |
| S7 | Temperature drift | 5, 20 and 40 °C in a sealed sample. | Status unchanged at the same moisture level |
| S8 | Salinity | Add soluble fertiliser at 2x label rate. | Status unchanged or a documented calibration shift |
| S9 | Coating soak | 500 hours in wet peat/perlite at 30 °C for the sensor section and mated extenders. | Capacitance drift under 5% from the initial wet reading; no copper visible; no water inside any joint |
| S10 | Shield load | Measure SHLD1/SHLD2 capacitance to ground on the 100, 200 and 300 mm assemblies. | Under 400 pF, with margin |
| S11 | Per-length calibration | Compare dry and wet readings of the 100, 200 and 300 mm assemblies, each with its own calibration profile. | Each length meets the status truth test with its own profile |
| S12 | Joint soak | Use the joint soak coupon in hardware/JOINT_DESIGN.md. 500 hours in wet peat/perlite at 30 °C: 6 new joints, 6 after 50 mate/unmate cycles, 2 dry controls and 2 positive leak controls. | Leak witness above 100 MΩ; contact resistance under 1 Ω and change under 0.5 Ω; insulation above 100 MΩ; no water inside on teardown; positive controls fail within 48 hours |

### 3.3 Calibration procedure

Use the bench calibration build (`pio run -e sprig_bench`) and read `VBAT_MV` and `CAP_PF` from TP6/PA6 at 9600 baud 8N1. No debugger is needed.

1. Insert the 100, 200 or 300 mm assembly to its full depth in the air-dry substrate. Wait 10 minutes. Record the median `CAP_PF` value in the dry column for that length (`CAL_DRY_PF_10CM`, `CAL_DRY_PF_20CM` or `CAL_DRY_PF_30CM`).
2. Water the substrate until it drains freely. Wait 10 minutes. Record the median `CAP_PF` value in the wet column for that length (`CAL_WET_PF_10CM`, `CAL_WET_PF_20CM` or `CAL_WET_PF_30CM`).
3. Verify that the wet value is above the dry value for that length by at least 2 pF. If not, the electrode geometry or the soil contact needs review.
4. Set `MOISTURE_DRY_INDEX` and `MOISTURE_WET_INDEX` from the plant-available range for the substrate class. Defaults are 30 and 75.
5. Run a dry-down curve. Log capacitance and gravimetric moisture every 2 hours. Mark where the status changes. Check that the DRY transition happens before the plant shows stress and after the soil is no longer usable.
6. Repeat on at least 20 assemblies per length to get a production limit for that length's dry and wet pair.

### 3.4 Status truth test

For each substrate and moisture level, define the expected state from the gravimetric data. Run 20 units per assembly length and 50 readings per unit. Pass conditions:

- False DRY rate under 5% for samples that are above the dry threshold.
- False WET rate under 5% for samples that are below the wet threshold.
- No status oscillation when the sample is held at a constant moisture level for 24 hours.
- A step from dry to saturated shows WET or GOOD within two wakes (30 minutes).
- A step from saturated to air-dry shows DRY after the confirmations and the refresh gap.

## 4. Display tests

| ID | Test | Method | Pass condition |
|---|---|---|---|
| D1 | Legibility | View all three states at 30, 60 and 100 cm in 50, 200 and 1000 lux. | Word and drop shape readable at 60 cm in 50 lux |
| D2 | Sunlight | Place in direct window light for 1 hour. | Image remains readable; no panel damage |
| D3 | Ghosting | Run 30 days with one refresh per day. | No visible remnant of the previous word in the white area |
| D4 | Refresh flicker | Record a full refresh. | Flicker is visible but under 5 s; no half-written image remains |
| D5 | Window alignment | 20 assemblies. | Active area is inside the window with at least 0.6 mm margin all round |
| D6 | FPC life | Bend the FPC to the installed shape, then cycle 100 times. | No cracked traces; image unchanged |

## 5. Mechanical and user tests

| ID | Test | Method | Pass condition |
|---|---|---|---|
| M1 | Drop | 1.2 m drop onto a hard floor, 6 orientations. | Status unchanged; no crack; sensor and extenders still straight; joints still mated |
| M2 | Insertion | Insert and remove 50 times into fresh potting mix, with and without an extender. | No section break; coating not cut through; joints dry and still mated |
| M3 | Pull force | Pull the sensor and each extender axially at the joint. | Joint holds or releases without damage; no exposed live conductor; no sharp edge |
| M4 | Splash | IPX4 water spray on the head and mated head joint for 10 minutes. | No water inside head or head joint; display still works |
| M5 | Battery door | Open and close 50 times. | Seal intact; cell contact reliable; door still requires the intended action to open |
| M6 | Battery life handling | Leave 100, 200 and 300 mm assemblies in wet soil for 30 days, then remove and clean. | No soil ingress into the head or joints; reading returns to air baseline |
| M7 | Child resistance | Apply the chosen market's test to the battery door. | Pass, or door redesign before pilot |
| M8 | Hand comfort | 20 users fit the sensor, add an extender and insert the device. | 18 of 20 can do it without instruction; no sharp edges; joints seat fully |
| M9 | Joint life | Mate and unmate the sensor and extenders 50 times; measure mating and unmating force; then run the joint soak coupon in hardware/JOINT_DESIGN.md. | Mating force under 25 N; unmating force 8 to 25 N; no cracks; passes joint soak |

## 6. Power and life validation

1. Set up 6 units: 2 at 25 °C, 2 at 5 °C, 2 at 40 °C. Each in a substrate that cycles between dry and wet.
2. Log the refresh count every day for 30 days.
3. Compare measured charge used with the model. If measured charge per refresh is above 0.012 mAh, update the model and the battery life claim before launch.
4. Run an accelerated storage test at 45 °C for 8 weeks to estimate calendar ageing. Do not claim a life beyond what the test supports.
5. Do not use a rechargeable cell or a coin cell without a known brand for the life test.

## 7. Home pilot

- 20 households, 30 plants, 30 days.
- Each participant receives one unit and a simple log: when they watered, and whether the display matched what the soil felt like.
- Collect: false Dry, false Wet, missed watering, overwatering, confusion about the icon, battery door issues and cleaning issues.
- Exit condition: 90% of watering events are judged helpful; fewer than 5% false Dry and false Wet; no safety issue.

## 8. Production test fixture

Every unit:

1. Visual and dimensional check.
2. Battery insertion and cold boot.
3. Fit each joint and check the latch click; continuity on all five lines; open/short check in air and in a wet reference block.
4. Confirm the fitted assembly length; flash the matching build (`STEM_LENGTH_CM`) and record the profile ID and both values in the unit record.
5. Full refresh of all three states; check contrast and dead pixels with a camera.
6. Sleep current check, under 2.5 µA at 3.0 V.
7. One wake, one measurement, one refresh; check charge under the limit.
8. Battery door torque or opening check.
9. Label print and coin-cell warning check.

Record the serial number, panel lot, sensor lot, extender lot, assembly length, calibration profile and values, sleep current and test result. Keep the record for traceability.

## 9. Open verification items

- The firmware refresh current and timing have not been measured on the raw panel.
- The 3.3 V boost's behaviour at 5 °C and low cell voltage has not been measured.
- The FDC1004 differential reading in wet soil has not been measured for the 100, 200 and 300 mm assemblies.
- The bench calibration output on PA6 has not been measured on hardware.
- The electrode geometry may need to shrink if saturated soil exceeds 15 pF.
- The 25 µm parylene coating thickness and its effect on sensitivity need a trial run on the sensor and extenders.
- The sealed joint and soak coupon in hardware/JOINT_DESIGN.md have not been built or tested.
- The per-length calibration profiles use placeholder values; each length needs measured dry and wet values.
- The profile is selected at build time (`STEM_LENGTH_CM`); automatic detection of a fitted extender is not implemented.
- The modular stem adds buried joints; if the soak test fails, use one-piece stems for 20 and 30 cm.
- The battery door child-resistance clause depends on the launch market.
