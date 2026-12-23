# Sensor section and extender design

Version 0.1. This is a design intent for EVT. The exact electrode geometry must be tuned on built sensor sections.

## 1. Sections and assemblies

| Part | Length | Top end | Bottom end | Notes |
|---|---:|---|---|---|
| Sensor S100 | 100 mm | 5-pin sealed plug | Rounded tip | Electrode pair near the tip |
| Extender E100 | 100 mm | 5-pin sealed plug | 5-pin sealed socket | Passive feed and guard traces |
| Extender E200 | 200 mm | 5-pin sealed plug | 5-pin sealed socket | Passive feed and guard traces |

| Assembly | Sections | Overall length from head seat to tip | Electrode centre above tip | Approx. measurement depth in a full-depth pot |
|---|---|---:|---:|---:|
| 10 cm pot | S100 | 100 mm | 25 mm | 75 mm |
| 20 cm pot | S100 + E100 | 200 mm | 25 mm | 175 mm |
| 30 cm pot | S100 + E200 | 300 mm | 25 mm | 275 mm |

All sections use the same 8.0 x 1.6 mm profile and the same keyed 5-pin interface. The sensor section is always 100 mm. The user fits it directly into the head for a 10 cm pot, or adds one extender for a 20 or 30 cm pot. Extenders can stack, but the baseline validates at most one extender.

The electrode geometry is fixed. Each extender adds feed-trace capacitance and shield load, so each assembly length must be characterised. Do not assume the 10 cm calibration applies to the 30 cm assembly. The firmware has a separate dry and wet calibration profile for each length. The head joint stays above soil. On 20 and 30 cm assemblies, the lower joint is in soil and must be sealed for continuous soil contact.

## 2. Substrate and outline

- 1.6 mm FR4, 2-layer, 1 oz copper on both sides for the sensor section and extenders.
- 8.0 mm wide, +/- 0.1 mm.
- Sensor section 100 mm long, +/- 1 mm. Extenders 100 or 200 mm long, +/- 1 mm.
- 20 mm rounded taper at the sensor tip. The tip radius should be at least 1.5 mm so it does not cut roots.
- The top end of each section has a 5-pin connector footprint and a strain relief. The sensor plug and the extender plug mate with the head socket or with the socket below the next extender.
- ENIG finish over the copper. No HASL; the surface must be flat under the coating.
- The head socket and the top joint sit above the soil line under the head skirt. The extender-to-sensor joint and any extender-to-extender joint sit below the soil line on 20 and 30 cm assemblies. Seal every joint that can be in soil to IP67.

## 3. Electrode stack

Top view of the sensing area (not to scale):

```text
        8.0 mm wide sensor section
  ┌───────────────────────────┐
  │  SHLD1 guard trace        │
  │  ┌─────────┐              │
  │  │  CIN1   │  1.0 mm gap  │
  │  │  2.0 x  │  ┌─────────┐ │
  │  │  20 mm  │  │  CIN2   │ │
  │  └─────────┘  │  2.0 x  │ │
  │               │  20 mm  │ │
  │  SHLD2 guard trace ───────│
  └───────────────────────────┘
         │
         │  feed traces up the sensor section
         │  and through any extenders
         ▼
      to J2 pins
```

- Two copper electrodes, each 2.0 mm wide x 20.0 mm long, with a 1.0 mm gap.
- Electrode centre is 25 mm above the tip.
- SHLD1 guard trace runs around the CIN1 electrode and up one side of the CIN1 feed trace, through the sensor plug and every fitted extender.
- SHLD2 guard trace runs around the CIN2 electrode and up one side of the CIN2 feed trace, through the sensor plug and every fitted extender.
- Keep the CIN1 and CIN2 feed traces parallel and close, with the guard traces outside them, through all sections. This reduces the loop area and keeps both inputs seeing similar soil capacitance.
- Do not put a solid ground plane under the electrodes. A ground plane adds a fixed capacitance and reduces the soil signal. Keep ground copper out of the extender feed area as well; it adds shield load.
- A ground trace may run along the far edge for the connector return. Keep it at least 2 mm from the electrodes and check that it does not reduce the wet reading below the target.

The exact dimensions are starting values. If saturated soil exceeds 15 pF differential, reduce the electrode length or increase the gap. If the dry-to-wet change is less than 2 pF, increase the electrode length or reduce the gap.

## 4. Coating

1. Clean the bare ENIG boards (sensor and extenders) with IPA and deionised water. Dry fully.
2. Mask the connector contacts, gasket groove and sealing land. Do not coat the contacts.
3. Apply parylene C to 25 µm minimum over the full soil-facing surface, including the edges and the tip. Coat the full extender board except the connector contacts and sealing surfaces.
4. Inspect for pinholes and skips under UV or a microscope.
5. Measure the capacitance in air before and after coating for each section and each assembly. Record the shift. The coating adds a fixed offset, which the two-point calibration absorbs.

For EVT only, a neutral-cure conformal coating or a thin urethane dip may be used. Silicone sealant is not a substitute for a full coating; acetic-cure silicone can corrode copper. Use neutral-cure only.

## 5. Connectors and joints

| Pin | Signal | Notes |
|---:|---|---|
| 1 | SHLD1 | Guard drive from FDC1004; continuous through sensor and extenders |
| 2 | CIN1 | Shortest possible trace to the electrode; continuous through sensor and extenders |
| 3 | CIN2 | Match length to CIN1; continuous through sensor and extenders |
| 4 | SHLD2 | Guard drive from FDC1004; continuous through sensor and extenders |
| 5 | GND | Return and shield return, if used |

All sections use the same keyed 5-pin interface: plug on the top end, socket on the bottom end. The head has the mating socket J2. The physical contact order is SHLD1, CIN1, CIN2, SHLD2, GND, so the CIN pair has a guard on each outer side. Pin 1 is marked on every section.

The joint is a custom sealed assembly in a 8.0 x 4.2 x 14.0 mm envelope. It uses five gold-plated spring contacts against five gold pads, a silicone face gasket around the contact cavity and a potted PCB entry. Two molded latches hold the joint closed. The full design, materials and tolerances are in [JOINT_DESIGN.md](JOINT_DESIGN.md).

The head joint sits under the head skirt above soil. Add a small weep path or drain notch so water does not sit in the skirt. Clean and dry the joints before mating; do not mate wet. Do not use a bare header in soil.

## 6. Depth marking and insertion

- Mark the top section (sensor or fitted extender) at 20 mm below the head seat with a thin laser line or a moulded mark on the head skirt. Mark each joint with alignment arrows.
- The user fits the sensor directly into the head for a 10 cm pot, or adds a 100 mm or 200 mm extender for a 20 or 30 cm pot. Check that each joint is fully seated and keyed before insertion.
- Insert until the mark is just above the soil. Do not force the head seat into the soil.
- A 300 mm assembly needs a pot at least 30 cm deep. For a 25 cm pot, use the 200 mm assembly or insert at a slight angle. Do not bend a mated joint.
- Package a small card with the three assembly lengths and the pot depth each one fits.

## 7. Characterisation plan

For the joint seal and contact life, use the joint soak coupon in [JOINT_DESIGN.md](JOINT_DESIGN.md). The steps below cover the full sensor assembly.

For each assembly length (100, 200 and 300 mm), measure the values for that length's calibration profile:

1. Measure capacitance in air at 25 °C. Record the median and standard deviation over 10 readings.
2. Measure in dry substrate, field capacity and saturated substrate. Record the median.
3. Measure SHLD1 and SHLD2 capacitance to ground with an LCR meter. Confirm under 400 pF.
4. Insert and remove 10 times. Record the spread.
5. Soak in wet substrate at 30 °C for 500 hours with the joints mated. Measure the wet reading before and after. Pass if drift is under 5%, no water is inside any joint, and contact resistance is stable.
6. Cut open one soaked sensor section and one soaked extender joint. Inspect the copper, the coating edge and the seal.
7. Mate and unmate the sections 50 times. Check contact resistance on all five lines after the cycles.

Also test each section alone: sensor air reading, and continuity and contact resistance through each extender.

## 8. Known failure modes to watch

| Failure | Symptom | Check |
|---|---|---|
| Water under the coating | Reading drifts up over days in dry soil | Soak test and cross-section |
| Buried extender joint leaks | Reading drifts or fails in 20 and 30 cm pots | Joint soak coupon, cross-section, contact resistance |
| Extender adds capacitance or shield load | Reading shifts when an extender is added | Compare 100, 200 and 300 mm assemblies; guarded feed traces; per-length calibration |
| Shield load too high | Noisy or biased wet readings on the 300 mm assembly | LCR measurement and scope on SHLD pins |
| Air gap at the electrode | Reading follows watering but returns too fast | Insertion repeatability test |
| Soil stays saturated at the tip | Wet reading after the rest of the pot is dry | Compare 100, 200 and 300 mm assemblies in the same pot |
| Connector corrosion or contact resistance | Reading jumps or fails after a splash or soil soak | Joint soak coupon, 50 mating cycles, contact resistance |
| Section snaps or joint pulls apart | Mechanical failure when the pot is moved | Pull and bend test; strain relief; do not bend joints |
