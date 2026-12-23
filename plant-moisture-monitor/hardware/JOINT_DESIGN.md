# Sealed 5-pin extender joint and soak coupon

Version 0.1. Concept design for EVT. All dimensions are targets, not a manufacturing drawing.

## 1. Purpose and requirements

The joint connects the head to the sensor section, an extender to the sensor section, and one extender to another. It carries five lines: SHLD1, CIN1, CIN2, SHLD2 and GND.

The head joint sits above soil under the head skirt. On 20 and 30 cm assemblies, the lower joints sit in soil. Every joint that can be in soil must meet these targets:

- Sealed to IP67: dust-tight and no water inside after 30 minutes in 1 m of water.
- Survives 500 hours in wet soil at 30 °C.
- Survives 50 mate and unmate cycles.
- Keyed so it cannot mate the wrong way.
- No exposed contact in soil.
- Fits the 8 mm stem width with a small local bulge.
- Keeps the capacitance and shield path stable.

The head socket uses the same interface. The lower extender joints use the full soil-rated version.

## 2. Joint layout

The mated joint is 8.0 mm wide, 4.2 mm thick and 14.0 mm long, +/- 0.2 mm. The stem PCB stays 8.0 x 1.6 mm. The joint is a local bulge, not a full-length change to the stem.

The two halves are:

- **Plug half:** on the top of the sensor section or extender. It has a keyed FR4 tongue with five gold pads.
- **Socket half:** on the bottom of the head or extender. It has five spring contacts, the face gasket and the latch catches.

The plug slides 8.0 mm into the socket. A stop shoulder sets the gasket compression and the spring contact travel.

```text
Side section, mated (not to scale)

        upper section FR4
        │
   ┌────┴──────────────────────┐
   │ socket housing            │
   │   ●●●●●  spring contacts  │
   │   ▒▒▒▒▒  face gasket      │
   │  ┌─────────────────────┐  │
   │  │ gold pads on tongue │  │
   │  └─────────────────────┘  │
   │ plug housing     latch ──┤
   └────┬──────────────────────┘
        │
        lower section FR4

  ● gold-plated spring pin
  ▒ silicone gasket, compressed 20%
  ─ molded snap latch
```

| Feature | Target |
|---|---|
| Mated envelope | 8.0 mm wide x 4.2 mm thick x 14.0 mm long |
| Plug tongue | 5.8 mm wide, keyed with one 1.0 mm x 45° chamfer |
| Socket cavity | 8.0 mm deep, with a 0.2 mm stop shoulder |
| Contact pitch | 1.0 mm, five contacts in one row |
| Contact travel | 0.4 mm working, 0.5 mm maximum |
| Contact force | 0.3 N per pin, 1.5 N total |
| Gasket compression | 0.10 mm nominal (20% of 0.5 mm thickness) |
| PCB entry potting | 3.0 mm deep around each PCB tail |
| Mating force | Under 25 N |
| Unmating force | 8 to 25 N |

## 3. Connector

The connector is a custom 5-position spring-contact block. A standard sealed 5-pin connector is too wide for the 8 mm stem, and most small board connectors are rated for fewer than 50 cycles. Spring contacts give a wiping action and a long cycle life in a small envelope.

### 3.1 Contact block

- Five gold-plated spring-loaded pins (pogo pins), 1.0 mm pitch, in a molded carrier.
- Plunger diameter 0.4 mm. Working travel 0.4 mm. Contact force 0.3 N per pin.
- Plunger and barrel: gold 0.8 µm minimum over nickel 2 µm.
- Spring: stainless steel.
- Carrier: LCP or PBT, UL 94 V-0, black.
- Cycle life target: 10,000 cycles.
- Contact resistance target: under 0.1 Ω before soak, under 1.0 Ω after soak.

### 3.2 Mating pads

- Five flat gold pads on the plug PCB, 0.6 x 2.0 mm, 1.0 mm pitch.
- Pad finish: hard gold 0.8 µm minimum over nickel 2 µm.
- Pads sit inside the sealed cavity. Do not coat the pads.
- Keep the pads and spring pins away from the gasket land so dirt cannot hold the joint open.

### 3.3 Contact order

The physical order is:

| Pin | Signal | FDC1004 pin |
|---:|---|---:|
| 1 | SHLD1 | 1 |
| 2 | CIN1 | 2 |
| 3 | CIN2 | 3 |
| 4 | SHLD2 | 6 |
| 5 | GND | 7 |

The CIN pair sits between the two shield contacts. This keeps a guard on each outer side of the sensing pair through the joint. Pin 1 has a dot on both housings.

## 4. Sealing

The joint uses two seals and a potted entry.

### 4.1 Primary seal: face gasket

- A continuous silicone gasket around the contact cavity. Material: silicone VMQ, 40 Shore A.
- Gasket size: 0.5 mm thick x 0.8 mm wide loop.
- Groove in the socket face: 0.8 mm wide x 0.40 mm deep, with 0.4 mm corner radius.
- Sealing land: 1.2 mm wide, smooth, with no gate mark or sharp edge.
- Compression: 0.10 mm nominal, 15% to 25% allowed. The stop shoulder sets the compression.
- EVT: laser-cut from 0.5 mm silicone sheet. Production: molded gasket.
- Mask the groove and sealing land during parylene coating.

The gasket sits outside the contacts. When the latch closes, the gasket is compressed before the stop shoulder touches. The latch preload keeps the compression while the joint is in soil.

### 4.2 Secondary seal: potted PCB entry

- Each PCB tail enters its housing through a slot with 0.1 mm clearance.
- Fill the entry 3.0 mm deep with a low-viscosity two-part epoxy or polyurethane.
- Potting properties: UL 94 V-0, Shore D 60 to 80, low water absorption, good adhesion to FR4 and the housing plastic.
- The potting stops water from wicking along the glass fibers at the PCB edge.
- Cure fully before coating and before the first mate.

### 4.3 Coating and cleaning

- Apply parylene C, 25 µm minimum, to all soil-facing housing and PCB surfaces.
- Mask the gold pads, contact cavity, gasket groove, sealing land and latch seats.
- Clean parts with IPA and deionized water before assembly. Dry fully.
- Do not use grease or adhesive on the gasket.
- Keep the gasket flat and untwisted. A twisted gasket leaks.

## 5. Materials and finish

| Part | Material | Finish |
|---|---|---|
| Plug and socket housings | PBT GF10 or PA66, black, UL 94 V-0 | Parylene C 25 µm on soil-facing surfaces; mask seals and contacts |
| Latch arms | Same as housing, 1.0 mm thick | None inside latch seat |
| Spring contact block | LCP or PBT carrier, gold-plated spring pins | Gold 0.8 µm over nickel 2 µm |
| Mating pads | Copper on FR4 | Hard gold 0.8 µm over nickel 2 µm |
| Face gasket | Silicone VMQ, 40 Shore A | None |
| PCB entry potting | Two-part epoxy or polyurethane | UL 94 V-0, low water absorption |
| Section PCB | FR4, 2-layer, 1 oz copper | ENIG + parylene C 25 µm; mask pads and seal area |

## 6. Mating, keying and service

- **Keying:** one 1.0 mm x 45° chamfer on the plug tongue and a matching chamfer in the socket cavity. This stops reverse and upside-down mating.
- **Latch:** two molded snap latches on the broad faces of the socket housing. They engage catches on the plug housing. Squeeze the release tabs to open the joint.
- **Mating check:** the latch must click and the stop shoulder must touch. A gap means the joint is not seated.
- **Service:** open the latch, pull the sections apart, inspect the gasket and contact cavity, and wipe clean. Replace the gasket if it is cut, stretched or deformed.
- **Wet assembly:** clean and dry the joint before mating. Do not mate a wet joint.
- **Head skirt:** add a small drain notch so water does not sit in the head skirt.

## 7. Wet-soil soak coupon

The coupon tests the joint by itself. It uses the same housing, spring contact block, gold pads, gasket, potting, coating and tolerances as the product joint. It does not include the soil electrode, so the sensor coating does not hide a joint leak.

```text
Coupon plan view (not to scale)

  upper tail, 50 mm                  joint                  lower tail, 50 mm
  ┌──────────────────────────┐  ┌──────────────┐  ┌──────────────────────────┐
  │ 5 test pads  5 traces    │──│ socket half  │──│ plug half   5 traces     │
  │ + L1 L2 leak pads        │  │ 14 mm long   │  │ 5 test pads              │
  └──────────────────────────┘  └──────────────┘  └──────────────────────────┘
       8.0 mm wide                8.0 x 4.2 mm          8.0 mm wide
```

### 7.1 Coupon construction

- Two FR4 tails, each 8.0 x 1.6 x 50 mm, 2-layer, 1 oz copper, ENIG.
- Mated joint envelope: 8.0 x 4.2 x 14.0 mm, same as the product joint.
- Five straight-through lines, one-to-one: SHLD1, CIN1, CIN2, SHLD2, GND.
- Five exposed gold test pads at the outer end of each tail, 1.0 mm pitch, labelled 1 to 5.
- One upper tail also carries two leak-witness pads, L1 and L2, at its outer end.
- Leak witness: two uncoated interdigitated copper traces inside the socket cavity, near the gasket. Each trace is 0.15 mm wide with a 0.15 mm gap and 10 mm total length. Two traces run out through the potted entry to L1 and L2.
- Both tails get the production parylene coating, with pads and seal areas masked.
- The socket half is on the upper tail. The plug half is on the lower tail. This matches the product orientation.
- Add a soil-line mark on the upper tail at 30 mm from the joint centre.
- Coupon mass and serial number are recorded before soak.

### 7.2 Coupon set

Build 16 coupons:

| Group | Count | Conditioning |
|---|---:|---|
| New joints, soaked | 6 | Mate once, check seal, then soak |
| Cycled joints, soaked | 6 | 50 mate and unmate cycles, then soak |
| Dry-air controls | 2 | 1 new, 1 cycled; keep at 23 °C, 50% RH |
| Positive leak controls | 2 | Cut a 1 mm slit in the gasket or omit the gasket; soak |

The positive controls prove that the leak witness can detect water. They must fail the leak limit within 48 hours. If they do not, the witness layout or measurement is not sensitive enough.

### 7.3 Soak method

- Use one tall covered jar or pot per coupon. Soil depth: 90 mm.
- Substrate: peat/perlite 60/40 by volume, mixed to container capacity.
- Bury each coupon vertically with the joint centre 30 mm below the soil surface. The upper tail extends above the soil.
- Keep the jars at 30 °C +/- 2 °C. Cover to reduce evaporation. Add deionized water weekly to keep the soil mass constant.
- Measure at 0, 24, 100, 250 and 500 hours. At 500 hours, allow +/- 4 hours.
- To measure, lift the coupon out. Do not unmate it. Brush off soil, wipe with a damp lint-free cloth, blot dry, wait 10 minutes at 23 °C, then measure. Put it back in the same jar.
- Keep the test pads clean and dry during measurement.

### 7.4 Measurements

1. **Contact resistance:** measure each of the five lines between the two outer test pads. Use a two-wire ohmmeter with leads nulled, open-circuit voltage 1 V or less, and current 1 mA or less. Record the initial value and the change.
2. **Insulation:** use an insulation tester or high-resistance meter. Measure between each line and the other four lines tied together, and between adjacent lines, at 5 V. Record the lowest value.
3. **Leak witness:** use a high-resistance meter or electrometer. Measure resistance between L1 and L2 at 1 V. A dry joint must read above 10 GΩ. Record the value at each interval.
4. **Mechanical check:** record latch click and joint fit at each interval. Do not unmate the soaked coupons during the test.
5. **Teardown:** at 500 hours, open two soaked new coupons and two soaked cycled coupons. Inspect the contact cavity, gasket, contacts, pads and potting for water, corrosion, cracks or deformation. Take photos.

### 7.5 Pass conditions

For every soaked new and cycled coupon:

- Contact resistance of each line: under 1.0 Ω, and change under 0.5 Ω from the initial value.
- Insulation between any two lines: above 100 MΩ.
- Leak witness L1 to L2: above 100 MΩ for the full 500 hours.
- No water, corrosion, cracked housing or loose contact on teardown.
- Gasket keeps its elastic shape and shows no cut, split or permanent flat spot.

For the dry-air controls:

- Leak witness above 10 GΩ.
- Contact resistance under 1.0 Ω and change under 0.5 Ω.
- No cracks or loose contacts.

For the positive controls:

- Leak witness below 1 MΩ within 48 hours.

Any failed soaked coupon stops the joint design. Change the seal, contact block or assembly method and repeat the full coupon set.

The 500-hour test is a design screen, not a two-year life prediction. Follow it with a 1000-hour soak or a temperature-cycled soak before production tooling.
