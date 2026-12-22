# Pinout and connections

Target MCU: STM32L031F6P6, TSSOP-20. Build target in PlatformIO: `nucleo_l031k6` (same STM32L031 die, 32 KB flash, 8 KB RAM). Check every pin against the final schematic before layout.

## 1. MCU pin map

| TSSOP pin | Port | Function | Direction | Notes |
|---:|---|---|---|---|
| 1 | BOOT0 | Boot select | Input | 10 kohm to GND |
| 2 | PC14 | OSC32_IN | Analog | 32.768 kHz crystal, 12 pF to GND |
| 3 | PC15 | OSC32_OUT | Analog | 32.768 kHz crystal, 12 pF to GND |
| 4 | NRST | Reset | Input | 100 nF to GND, 10 kohm pull-up, test pad |
| 5 | VDDA | Analog supply | Power | Tie to VDD, 100 nF + 1 uF to GND |
| 6 | PA0 | Spare | Analog | Leave unconnected or service pad |
| 7 | PA1 | EPD_BUSY | Input | 100 kohm pull-down to GND |
| 8 | PA2 | EPD_RST | Output | Active low; 100 kohm pull-down |
| 9 | PA3 | EPD_DC | Output | 0 = command, 1 = data; 100 kohm pull-down |
| 10 | PA4 | EPD_CS | Output | Active low chip select; 100 kohm pull-down |
| 11 | PA5 | EPD_SCK | Output | SPI1_SCK, AF0 |
| 12 | PA6 | Service / spare | Analog (bench: UART TX) | Test pad only; bit-bang UART TX in the bench calibration build |
| 13 | PA7 | EPD_MOSI | Output | SPI1_MOSI, AF0; 100 kohm pull-down |
| 14 | PB1 | BOOST_EN | Output | High = 3.3 V rail on; 100 kohm pull-down |
| 15 | VSS | Ground | Power | Ground plane |
| 16 | VDD | CR2032 supply | Power | 10 uF + 1 uF + 100 nF to GND |
| 17 | PA9 | I2C1_SCL | Open drain | AF1; 4.7 kohm to +3V3_SW |
| 18 | PA10 | I2C1_SDA | Open drain | AF1; 4.7 kohm to +3V3_SW |
| 19 | PA13 | SWDIO | Bidirectional | Test pad |
| 20 | PA14 | SWCLK | Input | Test pad |

Notes:

- PA9 and PA10 are 5 V tolerant. The 4.7 kohm pull-ups go to the switched 3.3 V rail, not to VBAT, so they do not leak when the boost is off.
- EPD_BUSY is pulled down, not up. When the panel is unpowered, the pin reads low. The firmware enables the panel and waits for BUSY to go high before it sends commands.
- Keep the SWD and LSE pins free of test pads other than the five service pads listed below.
- The service pads are VDD, GND, SWDIO, SWCLK and NRST. They are 1.0 mm exposed pads for pogo pins; no header is fitted in the product.
- In the bench calibration build, PA6 outputs 9600 baud 8N1 text. In normal builds it stays analog.

## 2. FDC1004 connections

Package: WSON-10 (DSC) for production, VSSOP-10 (DGS) for EVT. Both have the same pin numbers.

| FDC1004 pin | Name | Connect to | Notes |
|---:|---|---|---|
| 1 | SHLD1 | Stem section pin 1, J2 pin 1 | Guard around CIN1; ESD array channel |
| 2 | CIN1 | Stem section pin 2, J2 pin 2 | Positive electrode; ESD array channel |
| 3 | CIN2 | Stem section pin 3, J2 pin 3 | Negative electrode; ESD array channel |
| 4 | CIN3 | Not connected | Leave open |
| 5 | CIN4 | Not connected | Leave open |
| 6 | SHLD2 | Stem section pin 4, J2 pin 4 | Guard around CIN2; ESD array channel |
| 7 | GND | Ground | Ground plane |
| 8 | VDD | +3V3_SW | 100 nF closest, then 1 uF to GND |
| 9 | SCL | MCU PA9 | 4.7 kohm to +3V3_SW |
| 10 | SDA | MCU PA10 | 4.7 kohm to +3V3_SW |
| 11 | DAP | Ground | Exposed pad on WSON; connect to GND |

I2C address is 0x50 (7-bit). Write address is 0xA0.

`CONF_MEAS1` (register 0x08) = 0x0400:

- CHA = 0 (CIN1)
- CHB = 1 (CIN2)
- CAPDAC = 0

`FDC_CONF` (register 0x0C) trigger = 0x0480:

- RATE = 01 (100 samples/s), bits 11:10
- REPEAT = 0 (one shot), bit 8
- MEAS_1 = 1, bit 7

Poll `FDC_CONF` bit 3 (DONE_1). Read register 0x00 (MSB) first, then 0x01 (LSB). Form the 24-bit value as `(msb << 8) | (lsb >> 8)`, sign-extend from bit 23, and divide by 524288 to get pF.

## 3. Boost converter

TPS610994DRVR, fixed 3.3 V, WSON-6 2 x 2 mm, with PowerPAD.

| Pin | Name | Connect to | Notes |
|---:|---|---|---|
| 1 | GND | Ground | Power ground |
| 2 | VOUT | +3V3_SW | Two 10 uF X5R to GND, close to pin |
| 3 | FB | Ground | Fixed 3.3 V version: tie FB to GND |
| 4 | EN | MCU PB1 | 100 kohm pull-down |
| 5 | SW | L1 pin 1 | L1 2.2 uH from SW to VIN |
| 6 | VIN | VBAT | 10 uF to GND, close to pin |
| 7 | PowerPAD | Ground | Solder to ground plane |

Typical circuit: VBAT to L1 to SW, VIN to VBAT, EN to PB1, VOUT to +3V3_SW, FB to GND. L1 is 2.2 uH with saturation current above 1.4 A. Use the TPS610994 fixed 3.3 V version, not the adjustable TPS61099.

The 3.3 V rail feeds:

- FDC1004 VDD (0.1 uF + 1 uF)
- E-paper panel VDD and VDDD (vendor reference passives)
- I2C pull-ups (4.7 kohm x 2)
- Optional ESD array VCC pin if the chosen array needs it

Do not connect the 3.3 V rail to the MCU VDD. The MCU stays on VBAT.

## 4. E-paper panel connections

### 4.1 EVT module (Waveshare 1.02-inch e-Paper Module)

| Module pin | Connect to | Notes |
|---|---|---|
| VCC | +3V3_SW | 3.3 V; do not use 5 V |
| GND | Ground | |
| DIN | MCU PA7 / EPD_MOSI | |
| CLK | MCU PA5 / EPD_SCK | |
| CS | MCU PA4 / EPD_CS | |
| DC | MCU PA3 / EPD_DC | |
| RST | MCU PA2 / EPD_RST | |
| BUSY | MCU PA1 / EPD_BUSY | |

Set the module to 3.3 V logic. Do not power it from 5 V.

### 4.2 Raw panel (production)

The raw panel is a 30-pin, 0.5 mm pitch FPC. Only the digital pins are listed here. The high-voltage and charge-pump pins must follow the panel vendor's reference circuit exactly.

| FPC pin | Name | Connect to | Notes |
|---:|---|---|---|
| 1 | VPP | Vendor reference / test pad | OTP programming supply; do not drive from MCU |
| 2 | GND | Ground | |
| 3 | VDD | +3V3_SW | Vendor decoupling |
| 4 | SDA | MCU PA7 / EPD_MOSI | Data in |
| 5 | SCL | MCU PA5 / EPD_SCK | Clock |
| 6 | CS# | MCU PA4 / EPD_CS | Active low |
| 7 | D/C# | MCU PA3 / EPD_DC | 0 command, 1 data |
| 8 | RES# | MCU PA2 / EPD_RST | Active low |
| 9 | BUSY | MCU PA1 / EPD_BUSY | High = ready |
| 10 | BS1 | Ground | Selects 4-wire SPI |
| 11 | VDDD | +3V3_SW | Digital supply; tie to VDD as the reference does |
| 12-30 | VDL, VDH, VGH, VGL, C1-C6, VCOMH, VCOML, VCOM | Vendor reference circuit | High-voltage and charge-pump nodes; never connect to MCU |

Check the panel vendor's reference schematic for the exact capacitor values and ground returns on pins 12 to 30. The 1.02-inch module schematic uses many 1 uF, 2.2 uF and 4.7 uF capacitors and an MBR0530 diode; copy the current revision of that circuit, not an older one.

## 5. Head socket J2 and stem section connectors

| Pin | Signal | FDC1004 pin | Sensor / extender conductor |
|---:|---|---|---|
| 1 | SHLD1 | 1 | Guard around CIN1, continuous through sensor and extenders |
| 2 | CIN1 | 2 | Left electrode and feed trace through sensor and extenders |
| 3 | CIN2 | 3 | Right electrode and feed trace through sensor and extenders |
| 4 | SHLD2 | 6 | Guard around CIN2, continuous through sensor and extenders |
| 5 | GND | 7 | Ground return / shield return, if used |

The physical contact order is SHLD1, CIN1, CIN2, SHLD2, GND, so the CIN pair has a guard on each outer side. J2 is the 5-position spring-contact socket in the head. The sensor section and each extender have a keyed plug on the top end; each extender also has a keyed socket on the bottom end. Pin 1 is marked on every section. The head joint sits above the soil line under the head skirt. On 20 and 30 cm assemblies, the lower joints sit in soil and use the sealed face-gasket joint rated to IP67. The joint design, dimensions and soak coupon are in [JOINT_DESIGN.md](JOINT_DESIGN.md). Do not use a bare header in soil.

## 6. Test and service pads

| Pad | Signal | Use |
|---|---|---|
| TP1 | VDD | Supply reference, battery voltage |
| TP2 | GND | Ground |
| TP3 | SWDIO | Programming and debug |
| TP4 | SWCLK | Programming and debug |
| TP5 | NRST | Reset |
| TP6 | PA6 | Bench calibration UART TX at 9600 8N1; high impedance in normal builds |
| TP7 | CIN1 | Sensor calibration probe point |
| TP8 | SHLD1 | Sensor shield check |
| TP9 | BOOST_EN | Power sequence check |

TP7 to TP9 are fixture-only and may be test points on the PCB, not exposed in the product.

For bench calibration, connect a 3.3 V USB-serial adapter RX to TP6 and GND to TP2. Do not connect the adapter VCC.

## 7. Power rails

| Rail | Source | Range | Notes |
|---|---|---|---|
| VBAT | CR2032 | 2.0 to 3.0 V | MCU VDD, boost VIN |
| +3V3_SW | TPS610994 | 3.3 V | Enabled only by PB1; off in sleep |
| GND | Cell negative | 0 V | Single ground plane; keep boost switching loop small |

## 8. Schematic blocks

```text
CR2032 ──┬── VBAT ──► STM32L031 VDD/VDDA
         │              │
         │              ├── PA9/PA10 ── I2C1 ── FDC1004 SCL/SDA
         │              ├── PA5/PA7 ── SPI1 ── EPD SCK/MOSI
         │              ├── PA4/PA3/PA2/PA1 ── EPD CS/DC/RST/BUSY
         │              ├── PB1 ── BOOST_EN
         │              ├── PC14/PC15 ── 32.768 kHz crystal
         │              └── PA13/PA14/NRST ── SWD pads
         │
         └── L1 2.2 uH ── SW of TPS610994 ── VOUT +3V3_SW
                                                │
                                                ├── FDC1004 VDD
                                                ├── E-panel VDD/VDDD
                                                └── 4.7k I2C pull-ups

FDC1004 CIN1/CIN2/SHLD1/SHLD2 ── ESD array ── J2 ── sensor / extenders ── electrodes
```

## 9. Layout notes

- Keep the boost switching loop (VIN capacitor, L1, SW, VOUT capacitor, GND) as small as possible.
- Keep the FDC1004 close to J2. Guard the CIN lines with the SHLD traces on the head and through every stem section. Do not run the CIN traces under the boost inductor or the SPI clock.
- Keep the 32.768 kHz crystal close to PC14/PC15 with a ground guard.
- The MCU VDD and FDC1004 VDD are different rails. Do not accidentally tie them together in the layout.
- The raw panel FPC is fragile. Give it a gentle bend and no sharp crease.
- Put the SWD pads and the battery contacts where a test fixture can reach them.
