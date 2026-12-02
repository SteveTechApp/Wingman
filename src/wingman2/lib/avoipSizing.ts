/** Sales planning guidance from field experience. Product specifications govern the build. */
export const AVOIP_DISPLAY_THRESHOLD = 12;
export const AVOIP_CONTROLLER_REVIEW_THRESHOLD = 900;

export const AVOIP_TYPICAL_SCALE =
  "A typical AVoIP deployment has 8–50 source inputs and 12–500 decoders. Smaller and larger systems can also fit.";

export const AVOIP_NETWORK_CHECK =
  "Confirm managed switch configuration, multicast/IGMP, AV VLANs, switch port capacity and PoE, certified cabling, and inter-switch uplink capacity for the peak concurrent streams on each link.";

export const AVOIP_CONTROLLER_SCALE_CHECK =
  "For deployments approaching 900–1,000 combined endpoints or larger, confirm the selected controller and firmware capacity with WyreStorm and whether PC-hosted control is required.";
