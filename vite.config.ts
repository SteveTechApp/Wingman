import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
// The build records the bytes it read, which is what the browser walk asks for
// before it measures the bundle: a file time cannot tell an edit from a checkout.
import { buildManifestPlugin } from "./tools/lib/build-freshness.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const backendHost = String(process.env.VITE_WINGMAN_LOCAL_BACKEND_HOST || "127.0.0.1").trim();
// Deliberately does NOT fall back to the generic process.env.PORT: the backend server
// (server/competitor-lookup-server.mjs) also reads PORT for its own bind address, and
// dev launchers commonly set PORT to the frontend's own port. Trusting PORT here made
// the API proxy target itself whenever both conventions collided (see PORT usage below).
const parsedBackendPort = Number(process.env.VITE_WINGMAN_LOCAL_BACKEND_PORT || 8787);
const backendPort = Number.isFinite(parsedBackendPort) ? parsedBackendPort : 8787;
const apiProxyTarget = String(process.env.VITE_API_PROXY_TARGET || `http://${backendHost}:${backendPort}`).trim();

/**
 * The commit the bundle was built from, for the product-data revision line a
 * proposal prints.
 *
 * The define is what lets a printed document name its own code without a server
 * asking on its behalf: a browser has no commit to look up. A CI job supplies its
 * own SHA, a developer's build asks git, and a checkout git cannot answer for
 * stays `unversioned` rather than naming a commit it does not have. `+dirty` is
 * part of the value on purpose — a document generated from uncommitted code names
 * a commit whose tree it is not, and that is the one thing this line exists to
 * prevent.
 */
function resolveBuildCommit(): string {
  const injected = String(process.env.WINGMAN_BUILD_COMMIT || process.env.GITHUB_SHA || "").trim();
  if (injected) return injected.slice(0, 12);
  try {
    const commit = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      cwd: __dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const dirty = execFileSync("git", ["status", "--porcelain"], {
      cwd: __dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return commit ? `${commit}${dirty ? "+dirty" : ""}` : "unversioned";
  } catch {
    return "unversioned";
  }
}

const buildCommit = resolveBuildCommit();

const serverHost = String(process.env.VITE_SERVER_HOST || process.env.WINGMAN_UI_HOST || "127.0.0.1").trim();
const parsedUiPort = Number(process.env.WINGMAN_UI_PORT || process.env.VITE_WINGMAN_UI_PORT || 3000);
const uiPort = Number.isFinite(parsedUiPort) ? parsedUiPort : 3000;

/**
 * Replace __SW_VERSION__ in public/sw.js with a build-time timestamp so the
 * service worker cache names change on every deploy and old caches are purged.
 */
function wingmanServiceWorkerVersion(): Plugin {
  return {
    name: "wingman-sw-version",
    // Use transformIndexFile is not available; instead we use a simple
    // writeBundle hook to patch the sw.js file in the dist output.
    writeBundle: {
      order: "post",
      async handler(options) {
        const { readFile, writeFile } = await import("node:fs/promises");
        const swPath = path.resolve(options.dir || path.resolve(__dirname, "dist"), "sw.js");
        try {
          let content = await readFile(swPath, "utf-8");
          const version = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
          content = content.replace(/"__SW_VERSION__"/g, `"${version}"`);
          await writeFile(swPath, content, "utf-8");
        } catch {
          // sw.js may not exist in dev builds — ignore.
        }
      },
    },
  };
}

function compactCompetitorCatalogAsset(): Plugin {
  return {
    name: "wingman-compact-competitor-catalog-asset",
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== "asset" || !/competitor-products\.generated.*\.json$/.test(output.fileName)) continue;
        const source = typeof output.source === "string" ? output.source : Buffer.from(output.source).toString("utf8");
        output.source = JSON.stringify(JSON.parse(source));
      }
    },
  };
}

function wingmanChunkBudget(): Plugin {
  const reviewKb = Number(process.env.WM_CHUNK_REVIEW_KB ?? 500);
  const failKb = Number(process.env.WM_CHUNK_FAIL_KB ?? 850);
  const strict = /^(1|true|yes)$/i.test(String(process.env.WM_CHUNK_BUDGET_STRICT || ""));

  return {
    name: "wingman-chunk-budget",
    generateBundle(_options, bundle) {
      const overLimitChunks: string[] = [];

      for (const output of Object.values(bundle)) {
        if (output.type !== "chunk") {
          continue;
        }

        const sizeKb = Buffer.byteLength(output.code, "utf8") / 1024;

        if (sizeKb >= reviewKb) {
          this.warn(`[chunk-budget] ${output.fileName} is ${sizeKb.toFixed(2)} kB (review threshold ${reviewKb} kB).`);
        }

        if (sizeKb >= failKb) {
          overLimitChunks.push(`${output.fileName} ${sizeKb.toFixed(2)} kB`);
        }
      }

      if (overLimitChunks.length === 0) {
        return;
      }

      const report = `[chunk-budget] Chunks exceed the ${failKb} kB target:\n${overLimitChunks
        .map((item) => `- ${item}`)
        .join("\n")}`;

      if (strict) {
        this.error(report);
        return;
      }

      this.warn(`${report}\n[chunk-budget] Reporting only. Set WM_CHUNK_BUDGET_STRICT=true to enforce this target.`);
    },
  };
}

export default defineConfig({
  // `src/vite-env.d.ts` declares this and three other build-time names; this is
  // the one a document prints, so it is the one that has to be real.
  define: { __APP_BUILD_COMMIT__: JSON.stringify(buildCommit) },
  plugins: [
    tailwindcss(),
    react(),
    wingmanServiceWorkerVersion(),
    compactCompetitorCatalogAsset(),
    wingmanChunkBudget(),
    buildManifestPlugin(),
  ],
  // Inline configuration prevents parent/nested checkouts from supplying a v3 PostCSS relic.
  css: { postcss: { plugins: [] } },
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  // Prebundle the lazy diagram runtime with the shell on the first dev load.
  optimizeDeps: { include: ["@xyflow/react", "react", "react-dom", "react-dom/client", "react/jsx-dev-runtime"] },
  build: {
    chunkSizeWarningLimit: 850,
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Group dependency walks would strand the react-dom runtime inside
          // the lazy wm-visual-canvas chunk (the canvas group's recursive
          // dependency capture takes react-dom before vendor-react can). With
          // the recursive capture off, vendor-react keeps the whole React
          // runtime eagerly loaded while groups still split the app by feature.
          includeDependenciesRecursively: false,
          groups: [
            // The eager application shell. The `$initial` tag captures only the
            // wingman2 modules that are statically reachable from the entry
            // (main.tsx and its static dependency chain). Because this group has
            // the highest priority, those modules are removed from the broad
            // heavy-feature groups below — so an always-on module whose filename
            // happens to contain "compare"/"project"/"template" (e.g. the
            // startup shims, projectStore, its ingest normaliser) can no longer
            // drag an entire multi-hundred-KB feature chunk into the initial
            // modulepreload. The Compare engine, competitor registry, product
            // evidence and project-workflow chunks now load only with the lazy
            // routes that actually use them, cutting the eager JS the dashboard
            // downloads from ~3.1 MB to ~0.47 MB. Verified via the entry HTML's
            // modulepreload set (see the initial:js size budget).
            {
              name: "wm-app-core",
              tags: ["$initial"],
              test: /src[\\/]wingman2[\\/]/,
              priority: 100,
            },
            {
              // Visual-design canvas: @xyflow/dagre plus the canvas component
              // that renders it. Only the proposal-visuals and template review
              // workspaces use it, so it must stay out of the eager preload set
              // (the entry previously pulled it via VisualStudioCanvas's import).
              name: "wm-visual-canvas",
              test: /src[\\/]wingman2[\\/](?:components[\\/](?:VisualStudioCanvas|visualStudioCanvasEntry)|lib[\\/]visualStudio(?:DiagramFactory|PrintLayout))\.tsx?$/,
              priority: 95,
            },
            {
              // All React runtime modules must live in one eagerly loaded chunk.
              // A narrower pattern can strand react-dom inside a lazy chunk
              // (the canvas) that the browser cannot fetch until a lazy route
              // mounts, which breaks first paint. The $initial app-core group
              // takes priority for wingman2 sources; vendor-react takes all
              // react/react-dom/scheduler modules.
              name: "vendor-react",
              test: /node_modules[\\/](react|react-dom|scheduler|use-sync-external-store)[\\/]/,
              priority: 92,
            },
            {
              name: "vendor-ui",
              test: /node_modules[\\/](@radix-ui|lucide-react|clsx|class-variance-authority)[\\/]/,
            },
            {
              name: "vendor-visual-tools",
              test: /node_modules[\\/](@xyflow|reactflow|dagre)[\\/]/,
            },
            {
              name: "wm-competitor-catalogue",
              test: /src[\\/]wingman2[\\/]lib[\\/]competitorProductIntelligence\.tsx?$/,
              priority: 85,
            },
            {
              name: "wm-competitor-registry",
              test: /src[\\/]wingman2[\\/]lib[\\/](competitorProductIntelligence|competitorSpecRegistry|knownCompareProfiles|knownWyrestormCompareProfiles)\.tsx?$/,
            },
            {
              name: "wm-compare-engine",
              test: /src[\\/]wingman2[\\/]lib[\\/].*(compare|Compare|competitor|Competitor).*\.tsx?$/,
            },
            {
              name: "wm-compare-ui",
              test: /src[\\/]wingman2[\\/]components[\\/].*(compare|Compare|competitor|Competitor).*\.tsx?$/,
            },
            {
              // Keep lifecycle initialization together so eager successor validation
              // cannot execute before its business-status sets are initialized.
              name: "wm-product-lifecycle",
              test: /src[\\/]wingman2[\\/]lib[\\/](?:wyrestormProductLifecycle|wyrestormSkuBusinessStatus|skuAliasResolver|adminProductOverrides)\.tsx?$/,
              priority: 85,
            },
            {
              // Template constructors and authored data initialize as one unit.
              name: "wm-room-catalogue",
              test: /src[\\/]wingman2[\\/]lib[\\/](?:roomTemplates.*|roomTemplateDeployment|roomTemplateAudio|templateMarketStories|templateApplicationProfiles|templateMarkets|projectScope)\.tsx?$/,
              priority: 85,
            },
            {
              name: "wm-product-evidence",
              test: /src[\\/]wingman2[\\/](lib|data)[\\/].*(productStory|productPositioning|recommendationEvidence|salesReadiness|wyrestormSkuBusinessStatus|roomTemplates).*\.tsx?$/,
            },
            {
              // Proposal compilation and DOCX authoring are needed only by the
              // lazy project/template workflow. Keep their document runtime and
              // market-story compiler out of the shared project workspace chunk.
              name: "wm-proposal-generation",
              test: /src[\\/]wingman2[\\/]lib[\\/](?:proposalCompiler|proposalDocxExport)\.tsx?$/,
              priority: 20,
            },
            {
              name: "vendor-docx",
              test: /node_modules[\\/]docx[\\/]/,
              priority: 20,
            },
            {
              name: "wm-project-sync",
              test: /src[\\/]wingman2[\\/]data[\\/]project(?:Hydration(?:Fetch|Merge)|SyncConflict)\.tsx?$/,
              priority: 30,
            },
            {
              name: "wm-product-governance",
              test: /(?:data[\\/]governance[\\/]wyrestorm-technical-profiles\.json|data-sources[\\/]wyrestorm[\\/]lifecycle\.csv)/,
              priority: 90,
            },
            {
              name: "wm-product-stories",
              test: /src[\\/]wingman2[\\/]data[\\/]productStories\.ts$/,
              priority: 80,
            },
            {
              // The project store is loaded on demand by the shell and lazy
              // routes. Its command modules and normalisers previously sat in
              // the eager app-core chunk; keep them together in one on-demand
              // chunk instead of spilling topology/ingest helpers into the
              // tracked Compare, room-catalogue and project-workflow chunks.
              name: "wm-store",
              test: /src[\\/]wingman2[\\/](?:features[\\/]projects[\\/](?:index\.ts|useProjects\.ts|(?:commands|model|persistence)[\\/].*\.tsx?)|lib[\\/](?:projectTopology(?:DisplayPlan|SourcePlan|Planning)?|projectRoomGeometry|templateMarkets|roomBriefDisplayCounts|visualDesign|resultRevisionLock|productDataRevision|sha256|strandedBriefQuoteSafety|wallLinkDetail|avCableLimits|rackMounting|discovery(?:DisplayRoles|DisplayCount|LaptopConnections|SourceInputs|DeskBox|SourceCount|CameraBridges|CameraRouting|NetworkScope))\.tsx?|lib[\\/]documentIngest[\\/](?:multiSkuCompetitorIngest|skuTriage)\.tsx?)$/,
              priority: 96,
            },
            {
              name: "wm-project-core",
              test: /src[\\/]wingman2[\\/](?:data[\\/]projectStore|features[\\/]projects[\\/](?:commands|model)[\\/].*)\.tsx?$/,
              priority: 40,
            },
            {
              name: "wm-design-workflow",
              test: /src[\\/]wingman2[\\/](?:lib[\\/]designProposal|components[\\/]DesignProposalReview)\.tsx?$/,
              priority: 25,
            },
            {
              // Export validation and readiness are loaded by proposal-facing
              // routes, but do not belong in the shared project workspace.
              name: "wm-proposal-readiness",
              test: /src[\\/]wingman2[\\/]lib[\\/]proposal(?:Diff|Export|ExportValidation|Readiness)\.tsx?$/,
              priority: 20,
            },
            {
              name: "wm-room-design",
              test: /src[\\/]wingman2[\\/](?:components[\\/](?:TemplateRoomBrief|ProjectScopeSchedule|DiagramViewport|TechnicalSchematic|TemplateConceptOverview|TemplateSchematic)|lib[\\/]schematic[\\/].*)\.tsx?$/,
              priority: 20,
            },
            {
              name: "wm-project-workflow",
              test: /src[\\/]wingman2[\\/](data|lib|components)[\\/].*(project|Project|proposal|Proposal|template|Template).*\.tsx?$/,
            },
          ],
        },
      },
    },
  },
  server: {
    host: serverHost,
    port: uiPort,
    strictPort: false,
    proxy: {
      "/api": {
        target: apiProxyTarget,
        changeOrigin: false,
        secure: false,
      },
    },
  },
  preview: {
    host: serverHost,
    port: uiPort,
    strictPort: false,
    proxy: {
      "/api": {
        target: apiProxyTarget,
        changeOrigin: false,
        secure: false,
      },
    },
  },
});
