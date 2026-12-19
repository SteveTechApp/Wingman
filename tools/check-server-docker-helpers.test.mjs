import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DOCKERFILE_PATH,
  importedLocalHelpers,
  localImportSpecifiers,
  missingDockerfileCopies,
} from "./check-server-docker-helpers.mjs";

describe("server Dockerfile helper copy guard", () => {
  it("reads relative static and dynamic imports, ignoring comments and strings", () => {
    const source = [
      'import fs from "node:fs";',
      '// import { fake } from "./comment.mjs";',
      'const quoted = \'import "./quoted.mjs"\';',
      'import { a } from "./lib/a.mjs";',
      'export { b } from "../b.mjs";',
      'const c = import("./lib/c.mjs");',
      'import "./side-effect.mjs";',
    ].join("\n");
    expect(localImportSpecifiers(source)).toEqual([
      "./lib/a.mjs",
      "../b.mjs",
      "./lib/c.mjs",
      "./side-effect.mjs",
    ]);
  });

  it("finds direct and transitive helpers imported by the data source compiler", () => {
    const helpers = importedLocalHelpers(process.cwd());
    expect(helpers).toContain("tools/product-update-utils.mjs");
    expect(helpers).toContain("tools/lib/governance-profile-digest.mjs");
    expect(helpers).toContain("tools/lib/governed-product-facts.mjs");
    expect(helpers).toContain("tools/lib/product-fact-terms.mjs");
    expect(helpers).not.toContain("tools/build-product-data-sources.mjs");
  });

  it("fails when a helper is absent or copied after the build command", () => {
    const dockerfile = [
      "WORKDIR /app",
      "COPY tools/build-product-data-sources.mjs /app/tools/",
      "RUN node tools/build-product-data-sources.mjs",
      "COPY tools/lib/late.mjs /app/tools/lib/late.mjs",
    ].join("\n");
    expect(missingDockerfileCopies(dockerfile, ["tools/lib/late.mjs"])).toEqual([
      "tools/lib/late.mjs",
    ]);
  });

  it("fails when a helper is copied to the wrong container path", () => {
    const dockerfile = [
      "WORKDIR /app",
      "COPY tools/build-product-data-sources.mjs /app/tools/",
      "COPY tools/lib/helper.mjs /app/wrong/helper.mjs",
      "RUN node tools/build-product-data-sources.mjs",
    ].join("\n");
    expect(missingDockerfileCopies(dockerfile, ["tools/lib/helper.mjs"])).toEqual([
      "tools/lib/helper.mjs",
    ]);
  });

  it("accepts explicit, grouped, directory and JSON COPY instructions", () => {
    const dockerfile = [
      "WORKDIR /app",
      'COPY ["tools/build-product-data-sources.mjs", "/app/tools/build-product-data-sources.mjs"]',
      "COPY tools/product-update-utils.mjs /app/tools/",
      "COPY tools/lib /app/tools/lib/",
      "COPY tools/extra.mjs /app/tools/extra.mjs",
      "RUN node tools/build-product-data-sources.mjs",
    ].join("\n");
    expect(
      missingDockerfileCopies(dockerfile, [
        "tools/build-product-data-sources.mjs",
        "tools/product-update-utils.mjs",
        "tools/lib/governed-product-facts.mjs",
        "tools/extra.mjs",
      ]),
    ).toEqual([]);
  });

  it("the repository Dockerfile copies every imported helper before the build", () => {
    const root = process.cwd();
    const helpers = importedLocalHelpers(root);
    const dockerfile = readFileSync(path.join(root, DOCKERFILE_PATH), "utf8");
    expect(missingDockerfileCopies(dockerfile, helpers)).toEqual([]);
  });
});
