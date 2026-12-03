import { randomUUID } from "node:crypto";
import { scanOfficialProduct } from "../competitor/live-lookup.mjs";
import { manufacturerSourceFilter } from "./manufacturer-sources.mjs";

const jobs = new Map();
const SCAN_WORKERS = 4;
const RECENT_JOBS = 32;

export function manufacturerRefreshStatus(id) {
  return jobs.get(id);
}

async function scanManufacturer(job, products, save) {
  const acceptsUrl = manufacturerSourceFilter(job.manufacturer);
  const captures = new Map();
  let next = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(products.length, SCAN_WORKERS) }, async () => {
      while (next < products.length) {
        const product = products[next++];
        const capture = await scanOfficialProduct({
          manufacturer: job.manufacturer,
          model: product.sku,
          sourceUrls: product.sourceUrls,
          acceptsUrl,
        });
        if (capture) captures.set(product.id, capture);
        job.scanned++;
      }
    }));
    job.updated = captures.size ? await save(captures) : 0;
    job.state = "completed";
  } catch (error) {
    console.error("[manufacturer-refresh]", error);
    job.state = "failed";
    job.error = "Wingman could not complete this refresh. Try again.";
  }
}

export function startManufacturerRefresh(vendorType, manufacturer, products, save) {
  const active = [...jobs.values()].find((job) => job.state === "running");
  if (active) {
    return active.vendorType === vendorType && active.manufacturer === manufacturer ? active : null;
  }
  if (jobs.size >= RECENT_JOBS) jobs.delete(jobs.keys().next().value);
  const job = {
    id: randomUUID(), vendorType, manufacturer, state: "running",
    total: products.length, scanned: 0, updated: 0,
  };
  jobs.set(job.id, job);
  void scanManufacturer(job, products, save);
  return job;
}
