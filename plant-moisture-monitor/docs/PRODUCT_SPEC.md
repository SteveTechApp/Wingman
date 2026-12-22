# Sprig product specification

Working name. Version 0.1, concept stage.

## 1. Product statement

A leave-in soil moisture indicator for indoor houseplants. It gives a plant owner one clear answer — **DRY**, **GOOD** or **WET** — on a reflective e-paper screen that keeps its image after power is removed. It measures every 15 minutes and runs from one CR2032 coin cell.

It is not a plant-care app, a watering controller, a data logger or a laboratory moisture meter.

## 2. Users and jobs

| User | Job | What the product must do |
|---|---|---|
| Plant owner | Know when to water without touching the soil | Show one clear state that is readable at a glance |
| Plant owner | Avoid overwatering | Show WET clearly and do not flip between states on noise |
| Plant owner | Forget about charging or setup | Run for years on a replaceable coin cell, with no pairing |
| Buyer or gift buyer | Understand the product without a manual | Make the three states, sensor and extenders obvious in the box |

## 3. Core requirements

| ID | Requirement | Target | Notes |
|---|---|---|---|
| R1 | Moisture states | DRY, GOOD, WET | No other normal state |
| R2 | Display technology | Reflective electrophoretic e-paper | Same technology family as Kindle |
| R3 | Always visible status | Last state stays visible with no power | Panel is bistable |
| R4 | Measurement interval | Every 15 minutes, +/- 1 minute | RTC wake from Stop mode |
| R5 | Power source | One CR2032 coin cell | Replaceable, no charging |
| R6 | Battery life | 3 to 5 years typical | Model only until measured |
| R7 | Stem depth | 10, 20 and 30 cm pot depths | 100 mm sensor section plus optional sealed 100 or 200 mm extender |
| R8 | Footprint | Head 24 x 40 x 10.5 mm target | Battery sets the 20 mm minimum width |
| R9 | Stem size | 8.0 mm wide x 1.6 mm thick | Same profile for the sensor section and extenders |
| R10 | In-soil life | 2 years minimum | Coating and electrode design must support it |
| R11 | User controls | None | No button, no app, no radio |
| R12 | Cost target | Bill of materials under USD 20 at 10k units | Planning estimate only |

## 4. Status rules

The sensor reading is converted to a **relative moisture index** from 0 to 100:

- 0 = calibration dry point for the fitted sensor assembly
- 100 = calibration wet point (saturated mix) for the fitted sensor assembly

The index is a sensor scale, not a volumetric water content measurement. Volumetric water content is the fraction of soil volume that is water. A lab value needs a soil-specific calibration that this product does not claim to provide.

Default status bands:

| State | Index range | Hysteresis at the boundary | User action |
|---|---|---|---|
| DRY | below 30 | Must rise above 35 to leave DRY | Water the plant |
| GOOD | 30 to 75 | Must fall below 25 or rise above 80 to leave GOOD | Check again later |
| WET | above 75 | Must fall below 70 to leave WET | Do not water |

The bands are starting values for a typical peat/perlite houseplant mix. They are compile-time constants in `firmware/include/app_config.h` and must be set from test data before production.

### 4.1 Change confirmation

| Change | Confirmation | Reason |
|---|---|---|
| Toward wetter (DRY→GOOD, GOOD→WET, DRY→WET) | One valid reading, then apply when the 60-minute gap allows | Watering should show quickly |
| Toward drier (WET→GOOD, GOOD→DRY) | Two consecutive valid readings | Drying is slow, and a false DRY causes overwatering |
| Any change while sensor is invalid | No change | Keep the last known state |
| No change | Maintenance refresh every 24 hours | Clear e-paper ghosting and keep contrast |

### 4.2 Refresh rules

- Full refresh only. No partial refresh, so no partial-refresh ghosting or LUT tuning.
- At least 60 minutes between refreshes, even if the reading changes sooner. A pending state waits.
- One maintenance refresh every 24 hours, if no state change is pending.
- Panel refresh current is 1 to 2 mA at 3.3 V. The panel's specified update time is 3 to 5 s at 25 °C.
- The panel must enter deep sleep, then be powered down, after every refresh. Do not leave the panel biased.

### 4.3 Fault behaviour

- If the sensor does not answer, returns an out-of-range value, or the battery is below 2.5 V, the display keeps its last valid state.
- If the first measurement after battery insertion fails, the display is not refreshed until a valid reading exists.
- There is no error symbol in the normal UI. Faults are visible to a service fixture through the service pads.
- At 2.5 V or below, measurement and refresh stop. The last image stays visible. Measurement resumes only after the cell rests above 2.55 V.

## 5. Display and user interface

| Item | Requirement |
|---|---|
| Panel | 1.02-inch raw e-paper, 80 x 128 pixels, UC8175 controller, 30-pin 0.5 mm FPC |
| Orientation | Portrait: 80 pixels wide, 128 pixels tall |
| Active area | 14.0 x 21.76 mm |
| Colours | 1-bit black and white |
| Glass outline | 18.6 x 32.6 x 0.98 mm |
| Window | 15.0 x 23.0 mm, 2 mm corner radius, centred |
| UI | Water-drop gauge above one large word: DRY, GOOD or WET |
| Fill level | DRY = empty outline, GOOD = lower half filled, WET = filled with highlight |
| Readability | Arm's length, indoor light, 170 degree viewing angle |
| Backlight | None |
| Temperature | Panel rated 0 to 50 °C. Refresh below 0 °C is not supported |

The screen is always showing one of the three states. The image is not blanked in sleep. A battery change removes power; the old image remains until the first new valid refresh.

## 6. Sensor and modular stem

| Item | Requirement |
|---|---|
| Sensing method | Capacitive, insulated electrodes, no current through soil |
| Converter | TI FDC1004, differential CIN1-CIN2, 100 samples/s, 3-sample median |
| Input range | +/-15 pF differential; each input under 115 pF |
| Active shield | SHLD1 and SHLD2 drive guard traces along the sensor section and any fitted extender |
| Sensor section | 100 mm from head seat to tip, +/- 1 mm |
| Extender sections | 100 mm and 200 mm, +/- 1 mm; optional |
| Assembled lengths | 100, 200 and 300 mm from head seat to tip, +/- 1 mm |
| Stem width | 8.0 mm |
| Stem thickness | 1.6 mm FR4, 2-layer, ENIG |
| Electrode pair | Two 2.0 mm x 20 mm copper strips, 1.0 mm gap, centre 25 mm above tip |
| Coating | Parylene C, 25 µm minimum, over all soil-facing surfaces of the sensor and extenders |
| Tip | Rounded, 20 mm taper, no sharp point (sensor section only) |
| Joints | Keyed 5-pin sealed face-gasket joints in a 8.0 x 4.2 x 14.0 mm envelope. 5-position gold-plated spring contacts, silicone gasket, potted PCB entry. Plug on the top of each sensor and extender; socket in the head and bottom of each extender. Head joint above soil; lower joints rated for continuous soil contact (IP67) |
| Stem ID | Not in baseline. Each assembly length has its own dry and wet calibration profile, selected at build time. No automatic stem ID |
| Measurement depth | 7.5 cm (100 mm assembly), 17.5 cm (200 mm assembly), 27.5 cm (300 mm assembly) below soil surface |

The sensor section is always 100 mm long. Fit it directly into the head for a 10 cm pot, or add a 100 mm or 200 mm extender for a 20 or 30 cm pot. The head-to-section joint sits under the head skirt above soil. When an extender is fitted, the lower joint sits in soil and must stay sealed for the 2-year in-soil life target. This is a deliberate trade: modular depth against buried sealed joints. The electrode geometry is the same at every depth, but extenders add feed-trace capacitance and shield load, so each assembly length must be characterised. The firmware selects a separate dry and wet calibration profile for each assembly length.

## 7. Electrical requirements

| Item | Requirement |
|---|---|
| MCU | STM32L031F6P6, TSSOP-20, 32 KB flash, 8 KB RAM |
| MCU supply | Direct from CR2032, 2.5 V to 3.0 V operating window |
| Switched rail | 3.3 V boost, TPS610994, enabled only for sensor read or display refresh |
| Sensor supply | 3.3 V switched rail, 0.1 µF + 1 µF decoupling |
| Display supply | 3.3 V switched rail, vendor reference decoupling |
| RTC clock | 32.768 kHz crystal, LSE |
| Battery sense | Internal VREFINT on ADC, no divider leakage |
| Programming | 5 test pads: VDD, GND, SWDIO, SWCLK, NRST |
| Service | Bench calibration UART TX on PA6 at 9600 8N1; sensor CIN/SHLD test access on the production fixture only |
| Sleep current target | 2 µA or less for the whole head at 3.0 V, 25 °C |
| Peak current | Under 30 mA for less than 5 s during a refresh |

## 8. Mechanical requirements

### 8.1 Head

| Feature | Dimension |
|---|---|
| Outer body | 24.0 mm wide x 40.0 mm tall x 10.5 mm deep |
| Corner radius | 4.0 mm top, 3.0 mm bottom |
| Front window | 15.0 x 23.0 mm, centered, top edge 8.5 mm from head top |
| Active display area | 14.0 x 21.76 mm, centered in window |
| Back battery door | 21.0 mm diameter, sealed, tool-free or coin-turn |
| Stem entry | Bottom centre, sealed 5-pin socket, 8.4 mm slot with silicone seal |
| Shell material | EVT: SLA or tough PLA. Production: PC/ABS or ASA |
| Lens | 0.5 mm hard-coated PMMA or PC, anti-glare |
| Gasket | Silicone, 40 to 50 Shore A |
| Fasteners | Two M1.4 x 4 mm stainless screws, or snap fit with sealed battery door |
| Ingress target | IP54 head (splash and dust), IP67 sensor and extender sections, including mated joints in soil |

### 8.2 Internal stack

| Layer, front to back | Thickness |
|---|---:|
| Lens / front shell | 1.2 mm |
| E-paper panel | 1.0 mm |
| PCB | 0.8 mm, 4-layer |
| CR2032 holder and contacts | 2.2 mm |
| CR2032 cell | 3.2 mm |
| Back shell and door | 1.6 mm |
| Gasket and clearance | 0.5 mm |
| **Total** | **10.5 mm** |

### 8.3 Mass target

- Head with battery: under 16 g
- 100 mm sensor section: under 4 g
- 100 mm extender: under 2.5 g
- 200 mm extender: under 4 g
- 300 mm assembly: under 8 g

## 9. Environmental and compliance targets

| Item | Target |
|---|---|
| Indoor operating temperature | 5 to 40 °C |
| Storage temperature | -10 to 50 °C |
| Humidity | 20 to 80% RH, non-condensing |
| Soil pH | 4.5 to 8.0 |
| Battery safety | Child-resistant battery door, IEC 60086-4 warning text, UL 4200A review for the US |
| EMC | CISPR 32 / FCC Part 15 Class B for an unintentional radiator |
| Safety | IEC 62368-1 review for a coin-cell product |
| Materials | RoHS and REACH declaration; parylene and FR4 in soil contact |
| Labelling | Battery type, polarity, dry-use warning, lot code, country of origin |

## 10. Out of scope for version 1

- Phone app, Bluetooth, Wi-Fi, cloud or notifications
- Automatic watering valve or pump
- Plant species database or per-plant profiles
- Temperature, light or nutrient sensing
- Data logging or history graphs
- Rechargeable battery
- Outdoor or commercial greenhouse use
- Lab-grade volumetric water content accuracy

## 11. Open items

| ID | Item | Owner | Exit condition |
|---|---|---|---|
| O1 | Electrode geometry and wet-range saturation | EE | Wet mix stays below 15 pF differential for 100, 200 and 300 mm assemblies |
| O2 | Per-assembly calibration and threshold defaults | Test | 20 assemblies per length, 3 substrates, false Dry/Wet rate under 5% in a 30-day trial |
| O3 | Raw panel high-voltage circuit | EE | Vendor reference circuit copied and verified; no panel bias in sleep |
| O4 | CR2032 pulse sag during refresh | EE | VDD stays above 2.3 V at 5 °C with a 1-year-aged cell |
| O5 | Parylene adhesion at the electrode edge | ME | 500-hour soil soak shows under 5% reading drift |
| O6 | Battery door child resistance | ME | Passes the chosen market clause |
| O7 | E-paper FPC bend and window alignment | ME | 100 assemblies with no cracked FPC and no visible border in the window |
| O8 | Tooling cost and cost target | PM | Quoted at 10k units, BOM under USD 20 |
| O9 | Sealed extender joints in soil | ME | Joint soak coupon: 500-hour wet soil soak at 30 °C, 50 mating cycles, no leak witness drop, contact resistance under 1 Ω, no water inside on teardown |
| O10 | Per-length calibration profiles | EE / Test | Measured dry and wet values replace the placeholders for 100, 200 and 300 mm assemblies; each length meets the status truth test |
