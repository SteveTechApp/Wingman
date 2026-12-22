# Sprig engineering notes

Version 0.1, concept stage. All numbers are design targets unless marked as measured. Nothing here has been measured on a built unit yet.

## 1. System architecture

```text
                 ┌──────────────────────────────────────────────┐
                 │ Head 24 x 40 x 10.5 mm                       │
                 │                                              │
  CR2032 3.0 V ──┼──► STM32L031F6P6 ──► EPD control (SPI) ──────┼──► UC8175 e-paper
                 │        │  │                                  │    80 x 128, portrait
                 │        │  └──► BOOST_EN ──► TPS610994        │
                 │        │                  3.3 V switched ─────┼──► +3V3_SW
                 │        └──► I2C1 ──► FDC1004 ────────────────┼──► CIN1/CIN2
                 │                         ▲                    │    SHLD1/SHLD2
                 │                         │                    │
                 │                     5-pin head socket J2    │
                 └─────────────────────────┼────────────────────┘
                                           │ above soil
                              [ Extender E100 / E200 ]  optional, in soil
                                           │
                                    ┌──────┴──────┐
                                    │ Sensor S100 │
                                    │ 100 mm FR4  │
                                    │ electrodes  │
                                    └─────────────┘
```

### 1.1 Why the MCU runs directly from the coin cell

The STM32L031 runs from 1.65 V to 3.6 V and sleeps at about 0.6 µA with the RTC running. The FDC1004 needs at least 3.0 V. The e-paper panel works from 2.3 V, but its logic high threshold is 0.7 x VDD, so a 3.3 V panel needs at least 2.31 V on the control pins.

The design keeps the MCU on the raw coin cell and switches a 3.3 V boost only for the sensor and display. This has three effects:

1. The FDC1004 always sees a valid 3.3 V supply across the cell's useful life.
2. The boost consumes no quiescent current in sleep because its enable pin is low and it has true load disconnect.
3. The MCU can measure its own supply with the internal VREFINT channel, so no battery divider leaks current.

The cost is that the MCU outputs are at battery voltage, not 3.3 V. At the 2.5 V low-battery cutoff, a high output is 2.5 V, which is above the 2.31 V input-high threshold of the 3.3 V panel and the FDC1004. That is why the cutoff is 2.5 V, not 1.8 V. The STM32 I2C pins are 5 V tolerant, so the 4.7 k pull-ups to the 3.3 V rail are safe when the MCU is at 2.5 V.

### 1.2 Power sequence

A measurement cycle:

1. Wake from Stop mode on the RTC wake-up event. Restore the 4.194 MHz MSI clock. Wait for VREFINT ready; ULP turns it off in Stop and it needs up to 3 ms to start.
2. Enable and read VREFINT on the ADC. Estimate VDD.
3. If VDD is above the low-battery threshold, set `BOOST_EN` high and wait 5 ms.
4. Configure the FDC1004 for a differential CIN1-CIN2 measurement. Trigger, wait for DONE1, read the result. Repeat three times and take the median.
5. Apply the status rules. If a refresh is due, reset and initialise the panel, write the frame, refresh, power off, deep sleep, and wait 100 ms.
6. Save the state in RTC backup registers.
7. Drive the panel and sensor signal pins low while the 3.3 V rail is still on, set `BOOST_EN` low, set the switched-rail pins to analog, and enter Stop mode.

The FDC1004 is never left in standby. It is powered down between measurements. The panel is never left biased; it receives the power-off command and deep-sleep command before the 3.3 V rail is removed.

## 2. Power budget

### 2.1 Assumptions

| Item | Value | Source or basis |
|---|---:|---|
| CR2032 nominal capacity | 235 to 240 mAh to 2.0 V at 0.19 mA, 21 °C | Energizer CR2032 data |
| Design usable capacity | 180 mAh to 2.5 V after derating | Conservative design assumption |
| MCU Stop + RTC, LSE | 0.6 to 1.0 µA | STM32L031 datasheet: 0.6 µA Stop + RTC, typical |
| Sleep budget including leakage and margin | 1.5 µA | Design assumption |
| Boost shutdown leakage | under 0.1 µA | TPS610994 true shutdown |
| Sensor active current | 0.75 mA typical, 0.95 mA max | FDC1004 datasheet |
| Sensor active time per wake | 200 ms including boost start and three samples | Design estimate |
| Measurement average | 0.6 µA | 96 wakes/day, 2.5 mA at the cell for 200 ms |
| Panel update power | 5 mW typical, 7.5 mW max | 1.02-inch panel specification |
| Panel update time | 3 s typical, 5 s max at 25 °C | 1.02-inch panel specification |
| Refresh energy budget | 0.012 mAh per refresh | About twice the nominal panel energy, including boost loss and MCU |
| Maintenance refresh | One per 24 h | Panel vendor recommendation |
| Minimum refresh gap | 60 minutes | Firmware rule, above the panel's 180 s minimum |

### 2.2 Refresh energy check

The panel specification gives 5 mW typical during update. A 5 s update at 7.5 mW is 37.5 mJ. At a 3.0 V cell and 80% boost efficiency, that is:

```text
37.5 mJ / 3.0 V / 0.80 = 15.6 mC = 0.0043 mAh
```

The 1.02-inch Waveshare module reports 26.4 mW refresh power and a 2 s refresh. That is 52.8 mJ, or about 0.0061 mAh at the cell after boost loss. The budget uses 0.012 mAh per refresh to cover unit variation, cold soil, and an aged cell.

### 2.3 Model results

Average current:

```text
I_avg = I_sleep + I_measure + (refreshes_per_day x Q_refresh / 24 h)
```

Life:

```text
Life_years = 180 mAh / (I_avg x 8760 h/year)
```

| Refreshes/day | Display average | Total average | Model life |
|---:|---:|---:|---:|
| 1 | 0.5 µA | 2.6 µA | 7.9 years |
| 2 | 1.0 µA | 3.1 µA | 6.6 years |
| 4 | 2.0 µA | 4.1 µA | 5.0 years |
| 8 | 4.0 µA | 6.1 µA | 3.4 years |
| 24 | 12.0 µA | 14.1 µA | 1.5 years |

The firmware allows at most 24 refreshes per day because of the 60-minute minimum gap. A status that flips every 15 minutes cannot reach the panel. In normal use, expect two to four refreshes per day: a few state changes plus the daily maintenance refresh. The model gives roughly 5 to 6.6 years. The product target is **3 to 5 years**, because the model does not include calendar ageing, high-temperature storage or cell-to-cell spread beyond the 180 mAh derating.

The 2.5 V cutoff also matters. A CR2032 has a long flat region near 3.0 V and then falls quickly. Stopping at 2.5 V avoids a long tail of weak measurements and display refreshes that could leave the screen half written.

### 2.4 What must be measured on EVT

- Sleep current of the whole head with the display powered down, measured with a Nordic PPK2, Otii or equivalent.
- Charge used for one full refresh at 3.0 V, 2.5 V and 5 °C.
- Measurement charge per wake, including boost start.
- VDD sag during a refresh with a fresh cell and a cell aged to 2.6 V.
- The actual low-battery threshold at which the panel still refreshes cleanly.

## 3. Moisture sensor

### 3.1 Principle

Water has a relative permittivity of about 80. Dry mineral soil is about 3 to 5, and air is 1. Wet soil therefore has a much higher dielectric constant than dry soil. The 100 mm sensor section carries two insulated copper electrodes. Soil is the dielectric between and around them. As moisture rises, the capacitance between the electrodes rises.

The electrodes are covered by solder mask and parylene C, so no DC current flows into the soil. This avoids the corrosion that breaks resistive probes.

### 3.2 FDC1004 configuration

| Item | Setting |
|---|---|
| I2C address | 0x50 (8-bit write address 0xA0) |
| Measurement | Measurement 1, differential CIN1 - CIN2 |
| CONF_MEAS1 (0x08) | 0x0400: CHA = CIN1, CHB = CIN2, CAPDAC = 0 |
| FDC_CONF trigger (0x0C) | 0x0480: RATE = 01 (100 S/s), REPEAT = 0, MEAS_1 = 1 |
| DONE bit | DONE_1 = bit 3, 0x0008 |
| Conversion time | About 10 ms at 100 S/s |
| Result | 24-bit signed, two's complement, register 0x00 then 0x01 |
| Conversion | C_pF = signed_raw / 2^19 |
| Active current | 750 µA typical, 950 µA max |
| Supply | 3.3 V switched rail, 0.1 µF + 1 µF decoupling |
| Unused inputs | CIN3 and CIN4 left open |

The result registers are read low address first (0x00 MSB, then 0x01 LSB). The 24-bit value is formed as `(msb << 8) | (lsb >> 8)`. Sign-extend from bit 23, then divide by 524288.

The firmware takes three conversions and uses the median. This rejects a single I2C glitch or conversion outlier without slowing the wake by more than about 40 ms.

### 3.3 Electrode and shield

The sensor section uses one differential pair near the tip. The two 2.0 mm x 20 mm electrodes sit side by side with a 1.0 mm gap. A guard trace driven by SHLD1 surrounds the CIN1 electrode, and a second guard driven by SHLD2 surrounds the CIN2 electrode. The guards run up the sensor section and through every fitted extender beside the signal traces. This is the FDC1004 active-shield arrangement for a differential measurement: SHLD1 follows CIN1 and SHLD2 follows CIN2.

The shield does two jobs:

1. It reduces the capacitance from the signal trace to nearby ground and soil, so the reading depends more on the electrode gap than on the cable length.
2. It reduces pickup from mains hum and switching noise along the 100 to 300 mm assembly.

The shield driver can drive up to 400 pF. A 300 mm assembly guard trace is expected to be well below that, but this must be checked on the built sensor and extenders. If the shield load is too high, the trace width and guard spacing need to change, or the guard can be shortened on the extenders after test. Do not add a ground plane directly under the electrodes; it would swamp the soil signal with a fixed capacitance to ground. A ground trace may run between the two guard regions only if testing shows it does not reduce sensitivity.

The electrode pair is placed with its centre 25 mm above the tip. The tip has a 20 mm taper for insertion. This leaves the active area in the lower root zone and away from the very bottom where water can pool.

### 3.4 Modular stem construction

| Item | Requirement |
|---|---|
| Substrate | 1.6 mm FR4, 2-layer, 1 oz copper for the sensor section and extenders |
| Finish | ENIG over copper, then parylene C 25 µm minimum over all soil-facing surfaces of the sensor and extenders |
| Width | 8.0 mm |
| Sensor section | 100 mm from the head seat to the tip |
| Extenders | 100 mm and 200 mm; optional, passive feed and guard traces |
| Assembled lengths | 100, 200 and 300 mm from the head seat to the tip |
| Tip | Rounded, 20 mm taper (sensor section only) |
| Connectors | Keyed 5-pin: SHLD1, CIN1, CIN2, SHLD2, GND. Custom 5-position spring-contact block with gold pads. Plug on the top of each sensor and extender; socket in the head and bottom of each extender |
| Joint seal | Head joint and extender joints: silicone face gasket, 20% compression, potted PCB entry, IP67 for soil contact. Mated envelope 8.0 x 4.2 x 14.0 mm; see hardware/JOINT_DESIGN.md |
| Marking | Depth mark 20 mm below the head seat; section length and alignment marks; no exposed copper near joints |

Parylene C is the baseline because it is a conformal, pin-hole-free barrier that is used on soil and medical sensors. For EVT, three coats of a neutral-cure conformal coating or a thin urethane dip are acceptable for bench testing, but they are not the production finish. Mask the connector contacts, gasket groove and sealing land before coating. Do not coat the connector contacts.

Solder mask alone is not a sufficient moisture barrier for a two-year leave-in product. It is porous to water vapour over time and copper can corrode under it. The parylene layer is what makes the probe durable.

The one-piece stem avoided buried joints. The modular design adds a sealed joint in soil for 20 and 30 cm pots. The joint in hardware/JOINT_DESIGN.md uses a 5-position spring-contact block, a silicone face gasket and a potted PCB entry. Prove the joint seal and contact stability with the soak coupon before production. If the soak test fails, fall back to one-piece stems for those depths.

### 3.5 Calibration

Each assembly length (100, 200 and 300 mm) needs a two-point calibration in the target substrate:

1. **Dry point:** packed substrate at its air-dry moisture level, not oven-dry. Insert the sensor assembly to full depth. Record the capacitance in pF.
2. **Wet point:** the same substrate saturated with water and allowed to drain for 10 minutes to reach container capacity. Record the capacitance in pF.
3. Map readings between these points to the 0 to 100 relative moisture index.
4. Check at least four intermediate moisture levels. Confirm the curve is monotonic and that wet soil does not saturate the +/-15 pF input range.

The two calibration values, not just the status thresholds, depend on electrode geometry, coating thickness and the feed-trace capacitance and shield load added by the extender. The firmware holds three calibration profiles in `app_policy.c`, one for each assembly length. Their placeholder values are `CAL_DRY_PF_10CM`, `CAL_WET_PF_10CM`, `CAL_DRY_PF_20CM`, `CAL_WET_PF_20CM`, `CAL_DRY_PF_30CM` and `CAL_WET_PF_30CM` in `include/app_config.h`. Set `STEM_LENGTH_CM` to 10, 20 or 30 for the fitted assembly. The baseline selects the profile at build time; there is no automatic stem detection. The status thresholds `MOISTURE_DRY_INDEX` and `MOISTURE_WET_INDEX` are shared. For production, replace the placeholders with measured values and move the calibration points into a small per-unit record (for example the last page of flash or a tiny I2C EEPROM in the sensor plug) so a replacement sensor or extender carries or selects the correct calibration.

For bench calibration, build with `-DBENCH_CALIBRATION=1` (PlatformIO env `sprig_bench`). The firmware prints `VBAT_MV=... CAP_PF=... STEM_CM=...` on PA6 at 9600 baud 8N1 once per second. `CAP_PF` is the raw differential capacitance before calibration. PA6 is bit-banged with TIM2 at 437 ticks per bit from the 4.194 MHz MSI clock. The display is not refreshed, and the 3.3 V rail is on only for each sensor read. The MCU stays awake, so this build is for bench use, not battery life.

Substrate matters. A peat/perlite mix, a coco coir mix and a gritty succulent mix have different dielectric behaviour and different plant-available water ranges. The default bands are for a typical peat/perlite houseplant mix. Do not claim the same status means the same volumetric water content across all soils.

### 3.6 Temperature and salinity

Capacitive soil sensors respond to temperature and to dissolved salts. The FDC1004 is specified over -40 to 125 °C, but the electrode-soil system is not. For indoor use at 5 to 40 °C, the design uses generous status bands and hysteresis to absorb drift. If the pilot shows seasonal drift, the next step is a low-cost soil temperature measurement and a compensation curve, not a narrower band. Do not add temperature sensing until the pilot shows it is needed.

## 4. Display subsystem

### 4.1 Panel choice

| Item | Value |
|---|---|
| Panel | 1.02-inch e-paper, 80 x 128, UC8175 |
| Active area | 14.0 x 21.76 mm portrait |
| Outline | 18.6 x 32.6 x 0.98 mm |
| Resolution | 145 dpi |
| Colours | 1-bit black and white |
| Supply | 2.3 to 3.6 V; 3.3 V switched rail in this design |
| Update current | 1 mA typical, 1.5 mA max (panel specification) |
| Update power | 5 mW typical, 7.5 mW max |
| Update time | 3 s typical, 5 s max at 25 °C |
| Deep sleep current | 0.2 µA typical, DC/DC off, RAM not retained |
| Operating temperature | 0 to 50 °C |
| Refresh life | 1,000,000 refreshes vendor claim; our use is far below this |

The display is always showing the last frame because the image is bistable. Power is removed after every refresh. The MCU does not keep a frame buffer; it streams one of three 1280-byte bitmaps from flash to the panel.

### 4.2 Driver

The firmware uses the UC8175 command set:

- Panel setting 0x00, value 0x4F: 80 x 128 resolution, LUT from OTP.
- Power setting 0x01: 0x03, 0x00, 0x2B, 0x2B.
- Charge pump 0x06: 0x3F (50 ms, strength 4, 8 kHz).
- LUT option 0x2A: 0x00, 0x00.
- PLL 0x30: 0x13 (30 Hz).
- VCOM and data interval 0x50: 0x57.
- TCON 0x60: 0x22.
- Resolution 0x61: 0x50 (80), 0x80 (128).
- VCOM DC 0x82: 0x12.
- Power saving 0xE3: 0x33.
- Write the same frame to old data 0x10 and new data 0x13.
- Power on 0x04, wait for BUSY high.
- Refresh 0x12, wait for BUSY high with an 8 s timeout.
- Power off 0x02, wait for BUSY high.
- Deep sleep 0x07, 0xA5, then wait 100 ms before removing the 3.3 V rail.

The command values come from the panel vendor's reference code and the UC8175 data sheet. They must be confirmed on the first built panel. In particular, the OTP LUT and VCOM setting can vary between panel lots. Do not change the VCOM value without measuring the panel's optical response.

### 4.3 EVT and production display paths

**EVT path.** Use the Waveshare 1.02-inch e-Paper Module (42 x 27 mm, 8-pin 2.54 mm header). It includes the level shifter and the panel's high-voltage components. The bench enclosure is larger than the product target, but the firmware, sensor and power measurements are the same.

**Production path.** Use the raw 1.02-inch panel with the 30-pin 0.5 mm FPC connector. The raw panel exposes the charge-pump pins (VDL, VDH, VGH, VGL, C1 to C6, VCOMH, VCOML, VCOM). The vendor reference circuit is mandatory. Do not connect those pins to the MCU or to 3.3 V. The production PCB is 4-layer, 0.8 mm thick, with the FPC connector under the panel and the boost passives on the front side. Keep the FPC bend radius at 1 mm or more and do not fold it sharply.

The panel glass is 32.6 mm tall in portrait and the active area is only 21.76 mm tall, so the optical window is centred on the active area and the inactive glass hides behind the front shell.

## 5. Firmware architecture

| Module | Job |
|---|---|
| `main.c` | Clock, RTC, wake loop, backup-register state, power sequencing |
| `board.c` / `board.h` | Pin map, GPIO, I2C, SPI, ADC, clock and Stop-mode helpers |
| `app_policy.c` / `app_policy.h` | Pure status and refresh rules. No HAL calls. Tested on the host |
| `sensor_fdc1004.c` / `.h` | FDC1004 register access, median, pF conversion |
| `epd_uc8175.c` / `.h` | UC8175 init, frame transfer, full refresh, deep sleep |
| `ui.c` / `ui_bitmaps.c` | Maps each state to its 1280-byte bitmap |
| `app_config.h` | Interval, battery cutoff, calibration and threshold constants |

### 5.1 Sleep and wake

The RTC runs from a 32.768 kHz LSE crystal. The wake-up timer uses the 1 Hz `CK_SPRE` clock with a counter of 899, giving 900 s. The MCU enters Stop mode with the low-power regulator, ultra-low-power mode and fast wake-up enabled. The RTC wake-up interrupt is on `RTC_IRQn`. After each wake the firmware waits for the VREFINT ready flag before it uses the ADC, because ULP turns VREFINT off in Stop.

The RTC backup registers hold the state across Stop mode and across battery removal only while the backup domain has power. On battery insertion the backup domain resets. The firmware detects this with a magic value and treats the first wake as a cold start: measure, classify and refresh without waiting for the 60-minute gap or the drying confirmation.

### 5.2 Backup register layout

The STM32L031 has five 32-bit RTC backup registers, so the state is packed into them:

| Register | Content |
|---|---|
| BKP0R | Magic 0x53505247 ("SPRG") after the first valid display |
| BKP1R | Wake counter |
| BKP2R | Wake count at last refresh |
| BKP3R | Wake count at last maintenance refresh |
| BKP4R | Packed state, see below |

BKP4R layout:

| Bits | Content |
|---|---|
| 7:0 | Displayed state: 0 Dry, 1 Good, 2 Wet, 0xFF unknown |
| 15:8 | Pending state or 0xFF |
| 23:16 | Drying candidate state or 0xFF |
| 30:24 | Drying confirmation streak, 0 to 127 |
| 31 | Low-battery latch |

### 5.3 Host tests

`app_policy.c` has no hardware dependencies. `firmware/test/test_policy.c` covers first boot, immediate wetting, two-sample drying confirmation, hysteresis, the 60-minute refresh gap, the 24-hour maintenance refresh, pending changes and sensor faults. `tools/run_policy_test.py` compiles it with Zig for the host and runs it.

This does not replace a hardware test. It proves the rules behave as written.

## 6. Mechanical notes

### 6.1 Front stack

The lens is 0.5 mm hard-coated PMMA or PC, bonded or gasketed to the front shell. The window is 15.0 x 23.0 mm with a 2 mm corner radius. The panel glass sits behind the window on a 0.5 mm foam pad so dust and pressure do not show as bright spots. The FPC exits the panel at one end and bends to the 30-pin connector on the PCB. Keep the bend away from the battery door and the screw bosses.

### 6.2 Battery and sealing

The CR2032 sits on the back of the PCB in a retainer. The battery door is a 21 mm sealed cap with a silicone O-ring. It must be child-resistant and carry the coin-cell warning. A tool-free coin-turn door is preferred for usability; a single captive screw is acceptable for EVT.

The head is sealed at three places: the lens, the back shell or battery door, and the 5-pin socket. The socket sits under a skirt and above the soil line. The sensor section and any fitted extender are rated for continuous soil contact. On 20 and 30 cm assemblies, the lower joint is below the soil line, so every mated section joint must be sealed to IP67. Use the keyed joint in hardware/JOINT_DESIGN.md: gold-plated spring contacts, a silicone face gasket, a potted PCB entry and two molded latches. Add a drain notch in the head skirt.

### 6.3 Insertion and root damage

The sensor section and extenders are 8 mm wide and 1.6 mm thick. The sensor tip is rounded over 20 mm. The user fits the sensor directly into the head for a 10 cm pot, or adds a 100 mm or 200 mm extender for a 20 or 30 cm pot. Check that each joint is fully seated and keyed before insertion. Push the assembly into moist soil until the depth mark is just above the soil. A 300 mm assembly needs a pot at least 30 cm deep or a slightly angled insertion. Ship a small card with the three assembly lengths and the pot depth each one fits so the user does not force a long assembly into a shallow pot.

The housing should not have a sharp lower edge that loads the top section or joint when the pot is moved. A short flexible strain relief or a rounded transition at the head bottom reduces the chance of snapping the top section at the head socket. Do not bend a mated joint.

## 7. Risks and mitigations

| Risk | Effect | Mitigation |
|---|---|---|
| Soil type changes the reading | False Dry or false Wet | Two-point calibration per substrate class; broad Good band; pilot test across three mixes |
| Solder mask lets water through | Copper corrosion, drift | Parylene C 25 µm; 500-hour soak; measure drift |
| Buried extender joint leaks | Drift or sensor failure in 20 and 30 cm pots | IP67 face-gasket joint with potted PCB entry; 500-hour coupon soak and 50 mating cycles; fall back to one-piece stems if the seal fails |
| Extender adds capacitance and shield load | Reading shifts with assembly length | Guarded matched feed traces; characterise 100, 200 and 300 mm assemblies; set each length's dry and wet calibration profile |
| Joint contact resistance or corrosion | Jumpy reading or open sensor | Gold-plated spring contacts and pads, sealed cavity, dry mating, continuity check in production |
| Wet soil saturates the FDC1004 | Wet reads as clipping or fault | Keep wet point under 15 pF; reduce electrode area or gap if needed; test saturated mix |
| Active shield load too high on 300 mm assembly | Reduced signal or instability | Measure guard capacitance on the 100, 200 and 300 mm assemblies; adjust trace width and spacing; keep shield load under 400 pF |
| CR2032 voltage sag during refresh | Brownout or partial image | 10 µF input and 2 x 10 µF output at the boost; 22 µF at the cell; test at 5 °C with an aged cell; 2.5 V cutoff |
| E-paper ghosting | Stale icon or text | Full refresh only; 24-hour maintenance refresh; no partial refresh |
| Panel left biased | Permanent damage | Power-off and deep-sleep commands before boost disable; firmware sequence enforced |
| Raw panel circuit error | Panel damage or no image | EVT uses the vendor module; production copies the vendor reference circuit and checks VCOM rails on first build |
| Battery door opened by a child | Coin cell ingestion | Child-resistant door, warning label, IEC 60086-4 / UL 4200A review |
| Section snaps or joint pulls apart | Loss of product or open sensor | Rounded transition, 1.6 mm FR4, sealed keyed joints, optional flexible strain relief, pot depth marking |
| Sensor feed picks up noise | Jumpy readings | Differential input, active shield, 3-sample median, hysteresis, drying confirmation |

## 8. Cost estimate

Planning estimate only, in USD, at 10k units per year. Not a supplier quote.

| Group | Estimate per unit |
|---|---:|
| MCU, sensor, boost | 4.50 |
| E-paper panel and FPC connector | 4.20 |
| Battery, holder, crystal, passives, ESD | 2.80 |
| Head PCB, 4-layer, small | 0.90 |
| Head housing, lens, gasket, screws | 2.20 |
| Sensor section (100 mm), sealed joint (spring contact block, housing, gasket), parylene coating | 2.00 |
| Assembly, calibration and test | 2.50 |
| Packaging and warning insert | 0.60 |
| **Total** | **19.70** |

The optional 100 mm and 200 mm extenders are accessories, about USD 1.00 and USD 1.50 each in planning estimates. A kit with both extenders is above the USD 20 target; the base unit is under it. The cost target is tight; the first lever is the housing and assembly, not the electronics. The sealed joint in hardware/JOINT_DESIGN.md uses a custom spring contact block, housing and gasket. It is not quoted yet; the planning total assumes a low-cost joint.

## 9. Reference documents

- TI FDC1004 data sheet, SNOSCY5C, revised October 2024.
- TI TPS61099x data sheet, SLVSD88M.
- STMicroelectronics STM32L031x4/x6 data sheet, DS10668.
- Waveshare 1.02-inch e-Paper specification and 1.02-inch e-Paper Module schematic.
- UC8175 controller data sheet and Good Display GDEW0102T4 reference code.
- Energizer CR2032 data sheet and lithium coin handbook.
- IEC 60086-4, primary batteries — safety of lithium batteries.
- UL 4200A, products incorporating button or coin cell batteries.
