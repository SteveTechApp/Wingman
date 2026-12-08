# Videowall and multiview options

Research checked 13 October 2026. The builder is at `/wingman/videowall`, linked from Home and Virtual Site Survey in both views. Recommendations are design directions with commissioning checks, not final quotations.

## Architecture choices

| Application | Signal path | Starting options |
| --- | --- | --- |
| Separate feed per LCD | Source → matrix outputs, or encoders → AV network → receiver per panel | MX-0404-SCL / MX-0812-SCL for local fixed I/O; NetworkHD 500 for distribution |
| Looped / tiled LCD | Sources → compositor → shared feed → display loop/distribution and tile mode | NHD-150-RX, NetworkHD 600, or local NHD-0401-MV |
| LED processor input | Sources → composed HDMI → processor → LED receiving cards | Same compositor choices; processor retains LED mapping |
| Single projector | Sources → selected/composed HDMI → projector | Full-screen, split, quad or supported custom layouts |

These are architecture inferences from the documented functions, not manufacturer-approved designs. Confirm that the actual LCD supports the intended loop interface, chain length, tile modes and synchronisation. A looped single canvas cannot independently switch each panel. NetworkHD families are not stream-interchangeable; cross-family transport needs an explicit HDMI decode/re-encode boundary.

Count source leads, network drops, streams and display feeds separately. An
NHD-124-TX has four HDMI inputs and one Ethernet drop. Each looped LCD group
needs its own feed from the head end. Before issue, record transmit and receive
roles for transceivers and the compatible packet stream legs of any
decode/re-encode path.

## Evidence and limits

- [MX-0404-SCL](https://www.wyrestorm.com/product/mx-0404-scl/): four inputs/four outputs, scaling, bezel-adjusted walls and preset multiview. Confirm the exact operating mode and geometry.
- [MX-0812-SCL](https://www.wyrestorm.com/product/mx-0812-scl/): eight HDMI inputs/twelve outputs. Four-source multiview is mirrored on outputs 1–4; rotation is specified on outputs 9–12. Do not assume twelve independent multiview outputs or simultaneous composition and wall cropping.
- [NetworkHD 500 v2](https://www.wyrestorm.com/product/nhd-500-tx-rx-v2/): 1GbE distribution and walls up to 16×16, with bezel adjustment and rotation. Allow an encoder per source and a receiver per directly driven panel. Standard receivers do not compose multiview. Saved product selections use catalogue family SKUs; order the current v2 hardware.
- [NHD-150-RX](https://www.wyrestorm.com/global/product/nhd-150-rx/): nine 1080p streams or eight higher-resolution streams; the narrative specifies 4K30 input streams. Confirm output timing and firmware because the page also describes 4K60 output. The previous six-floating-window rule is not retained. [NHD-124-TX](https://www.wyrestorm.com/global/product/nhd-124-tx/) offers four local inputs; [NHD-120-TX](https://www.wyrestorm.com/product/nhd-120-tx/) serves individual remote sources.
- [NHD-600-TRX](https://www.wyrestorm.com/product/nhd-600-trx/): 10GbE SDVoE with up to sixteen multiview windows and placement/size control. Validate stream scaling, processing latency and exact wall capacity. The builder budgets separate TX/RX roles; sixteen windows is not a promise of sixteen native-4K windows.
- [NHD-600-TRXF](https://www.wyrestorm.com/global/product/nhd-600-trxf/) provides the same documented 16-window composition limit over SFP+. [NHD-610-RX](https://www.wyrestorm.com/product/nhd-610/) also supports up to 16 windows and pairs with the [NHD-610-TX v2](https://www.wyrestorm.com/product/nhd-610-tx-v2/) for source-side Dante/AES67.
- [NHD-0401-MV](https://www.wyrestorm.com/product/nhd-0401-mv/): four HDMI inputs, one output and six presets. For 500-series sources, provide HDMI decoder feeds to its inputs; its LAN port is for control.
- [SW-0204-VW](https://www.wyrestorm.com/global/product/sw-0204-vw/) and [SW-0206-VW](https://www.wyrestorm.com/global/product/sw-0206-vw/): four/six panel outputs for one selected source, with two alternative HDMI inputs. They are not two-window compositors. Cascades require a separate design.
- [NHD-CTL-PRO v2](https://www.wyrestorm.com/product/nhd-ctl-pro-v2/): allow a controller alongside engineered network switching and commissioning.

## Example allowances

A 3×3 LCD wall with six sources can use one MX-0812-SCL, subject to geometry/mode checks, or six 500-series transmitters, nine receivers, a controller and AV switching. Four local sources into a looped wall, LED processor or projector can start with one NHD-0401-MV. For a 500-series source network, add up to four receivers at that compositor. The 120-series alternative feeds streams directly to an NHD-150-RX.

## Processor and projection boundaries

Confirm the precise sink input format, EDID, HDCP, pixel budget and aspect ratio. The official [NovaStar VX information](https://www.novastar.tech/tpl/VX400_VX600_VX1000.html) describes 4K×1K at 60Hz; this is not a blanket UHD 4K60 guarantee. Upstream composition does not replace receiving-card mapping or calibration.

For projection, agree audio-follow behaviour, layout recall and minimum readable text size. Lens geometry, warping and multi-projector edge blending need separate design. More screens do not create more source pixels; choose crop, letterbox or stretch deliberately.

## Lifecycle and unresolved options

[MX-0808-SCL](https://www.wyrestorm.com/product/mx-0808-scl/) and [NHD-250-RX](https://www.wyrestorm.com/product/nhd-250-rx/) are marked discontinued and excluded from new recommendations. [MX-1616-SCL](https://www.wyrestorm.com/product/mx-1616-scl/) remains a larger switching/scaling direction; confirm its card population and wall/multiview functions before adding an automatic wall recommendation. Match the NHD-610-TX v2 to NHD-610-RX when source-side Dante/AES67 is required.

## Custom LED timing and mixed endpoints

Research checked 24 November 2026. A custom LED design has three independent values: the physical cabinet canvas, the HDMI timing the LED processor accepts, and the source or receiver output that must supply that timing. Record width, height, refresh, chroma, bit depth, pixel clock and EDID on the signal path. Equal active pixel counts alone only establish geometry. Custom EDID can request a mode from the source. The exact encoder, decoder, receiver mode and processor input each need to carry it.

| Platform | Documented wall functions | Positions to mix |
| --- | --- | --- |
| NetworkHD 100 | NHD-120-RX supports tiled and mosaic LCD walls up to 16 × 16. NHD-150-RX composes up to nine 1080p60 or eight 4K30 streams. | Use NHD-120-TX for an individual HDMI source or NHD-124-TX for four local inputs. WyreStorm shows NHD-120-RX tiling and NHD-150-RX composition alongside one another. The documented NHD-110 keyboard/mouse route is useful for legacy systems and the current Wingman catalogue marks NHD-110-TX/RX discontinued. [120-RX](https://www.wyrestorm.com/global/product/nhd-120-rx/) · [150-RX](https://www.wyrestorm.com/global/product/nhd-150-rx/) · [Retail system diagram](https://www.wyrestorm.com/wp-content/uploads/2026/03/11.-Retail-Distributed-AV-over-IP.pdf) · [110-RX](https://www.wyrestorm.com/global/product/nhd-110-rx/) |
| NetworkHD 500 | 500 v2 and 500-E provide tiled wall processing over 1GbE. For a composed LED feed, an NHD-0401-MV can take up to four decoded HDMI feeds and compose one output. | Use 500-E-RX at ordinary video positions and 500-RX v2 at a KVM position, paired with a USB-capable encoder at each controllable host. Options include 500-TX v2, 510-TX for USB-C, 500-IW-TX v2 for a wall plate, and 500-DNT-TX where source-side Dante is required. Qualify the USB path for the exact encoder and receiver. [500-E](https://www.wyrestorm.com/global/product/nhd-500-e/) · [500 v2](https://www.wyrestorm.com/global/product/nhd-500-tx-rx-v2/) · [510-TX](https://www.wyrestorm.com/global/product/nhd-510-tx/) · [500-IW-TX v2](https://www.wyrestorm.com/product/nhd-500-iw-tx-v2/) · [500-DNT-TX](https://www.wyrestorm.com/global/product/nhd-500-dnt-tx/) · [0401-MV](https://www.wyrestorm.com/product/nhd-0401-mv/) |
| NetworkHD 600 | TRX, TRXF and 610-RX document up to 8 × 8 tiled displays and up to 16 simultaneous windows on a composed output. 600-E is documented for core SDVoE distribution. | Mix copper and fibre positions on the same engineered SDVoE fabric. A 600-E-TX can supply a video-only source, 610-TX v2 can supply source-side Dante/AES67 and USB HID, and TRX, TRXF or 610-RX can handle composition. TRXF has USB 2.0, while the copper TRX and 610-TX v2 specify USB 1.1. Qualify the host end as well as the desk end for higher-bandwidth peripherals. [600 series mix-and-match](https://www.wyrestorm.com/blog/av-over-ip-networkhd-600s/) · [600 series specification sheet](https://www.esistemas.pt/fotos/produtos/nhd600-e-rx_159837673469e25452dd029.pdf) · [610-RX](https://www.wyrestorm.com/product/nhd-610/) |

### Unusual canvas examples

- **500 series.** The 500 v2 and 500-E product tables list 5120 × 1440 and 5120 × 2160 at 50/60 Hz in 4:2:0 CVT. Verify pass-through and scaler modes separately, especially if the same design needs LCD cropping, rotation or refresh conversion. Check fine text with the actual content if the mode uses 4:2:0. [500 v2](https://www.wyrestorm.com/global/product/nhd-500-tx-rx-v2/) · [500-E](https://www.wyrestorm.com/global/product/nhd-500-e/) · [WyreStorm technical reference, pp. 14–15](https://www.audiovision.gr/wp-content/uploads/2025/09/NetworkHD_TechnicalReferenceGuide_v7.1.pdf)
- **600 series.** WyreStorm's 260205 series sheet lists 5120 × 2160 at 60 Hz 4:2:0, and 5120 × 2160 or 5120 × 1440 at 30 Hz 4:4:4, with 5K limited to Genlock. Qualify 5K as a source-following path. For a recalled multiview or Fast Switch design, check the actual receiver output timings in that mode. [600 series specification sheet](https://www.esistemas.pt/fotos/produtos/nhd600-e-rx_159837673469e25452dd029.pdf) · [WyreStorm technical reference, p. 15](https://www.audiovision.gr/wp-content/uploads/2025/09/NetworkHD_TechnicalReferenceGuide_v7.1.pdf)
- **LED processor.** A documented 5120-wide NetworkHD mode can still exceed a particular input. The NovaStar VX1000 specifies HDMI examples of 3840 × 1080 at 60 Hz and 3840 × 2160 at 30 Hz, with a 4092-pixel maximum custom HDMI input width. Its cabinet loading specification lists a much wider output. Depending on the processor, use an agreed HDMI timing with processor mapping or design multiple synchronised feeds. Reserve a 1:1 claim for the tested path. [VX1000 specifications, pp. 5–6](https://oss.novastar.tech/uploads/2024/07/VX1000-All-in-One-Controller-Specifications-V1.6.0.pdf#page=9)

### Control one source without disturbing the wall

A desk decoder can preview a host on its HDMI monitor while the keyboard and mouse return through that decoder to the host's USB-capable encoder. The LED processor input or wall group stays on its own AV selection. An operator can then send the prepared source to the wall with a distinct action. A KVM-capable receiver at a single LCD wall position is another valid starting design when that panel is assigned as an operator position. For a composed display, define which window or source has keyboard/mouse focus. WyreStorm documents discrete USB routing on 500 v2 and mouse roaming for supported single-display hosts in the controller WebUI. Confirm route behaviour, peripheral type and firmware for the selected pair. [500 v2 routing](https://www.wyrestorm.com/blog/wyrestorm-nhd-500-v2-series/) · [WyreStorm technical reference, p. 14](https://www.audiovision.gr/wp-content/uploads/2025/09/NetworkHD_TechnicalReferenceGuide_v7.1.pdf)

The equipment schedule should allocate models per source and per destination to represent a mixed system. Capture USB independently of the wall video route, including its host, operator location, peripherals, and whether focus follows the desk feed or is selected separately. The current presets are family-level starting builds. A mixed endpoint schedule and the exact custom timing still need design qualification.

## Saved projects

Summaries retain requirements, equipment quantities, signal paths, checks and references. Changing architecture replaces earlier builder-owned selections. Unsupported combinations cannot be saved as a product direction. Layout previews are conceptual and do not control hardware.
