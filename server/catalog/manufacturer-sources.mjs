// Manufacturer-owned roots used by the catalogue. A recorded source on a
// reseller or on a different brand's site is unsuitable for a refresh.
const manufacturerDomains = {
  airtame: ["airtame.com"],
  amx: ["amx.com"],
  atlona: ["atlona.com"],
  avproedge: ["avproedge.com", "avproglobal.com"],
  barco: ["barco.com"],
  binary: ["snapav.com", "snapone.com", "snapav.com.au"],
  birddog: ["birddog.tv"],
  blackbox: ["blackbox.com"],
  blustream: ["blustream.co.uk", "blustream-us.com"],
  crestron: ["crestron.com"],
  cyp: ["cypeurope.com"],
  datapath: ["datapath.co.uk"],
  extron: ["extron.com"],
  hdanywhere: ["hdanywhere.com"],
  justaddpower: ["justaddpower.com"],
  kramer: ["kramerav.com", "kramerav.com.au"],
  lightware: ["lightware.com"],
  logitech: ["logitech.com"],
  marshall: ["marshall-usa.com"],
  matroxvideo: ["matrox.com"],
  mersive: ["mersive.com"],
  poly: ["hp.com", "poly.com"],
  qsys: ["qsys.com"],
  sony: ["pro.sony", "sony.com"],
  syelectronics: ["sy.co.uk"],
  turtleav: ["turtleav.com"],
  visionary: ["visionary-av.com"],
  wyrestorm: ["wyrestorm.com"],
  zeevee: ["zeevee.com"],
};

export function manufacturerSourceFilter(manufacturer) {
  const key = manufacturer.toLowerCase().replace(/[^a-z0-9]/g, "");
  const domains = Object.hasOwn(manufacturerDomains, key) ? manufacturerDomains[key] : [];
  return (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.port && !url.username && !url.password &&
        domains.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
    } catch {
      return false;
    }
  };
}
