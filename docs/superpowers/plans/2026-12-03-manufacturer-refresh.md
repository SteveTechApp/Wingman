# Manufacturer refresh implementation plan

**Goal** Remove routine product-data audit warnings during development and let an administrator refresh the local records of one manufacturer.

**Architecture** Keep catalogue builders and application tests in verification. Move checks of the working dataset to explicitly invoked tools. Reuse the file-backed Product Intelligence store and the existing official-page parser for a bounded background scan.

- [x] Update the verification chains, acceptance test selection and GitHub workflows. Run the verification wiring checks.
- [x] Extend the product intelligence refresh handler to scan the selected manufacturer's known SKUs and save findings against matching local records. Exercise the handler with an exact product page, a missing source and an unrelated manufacturer.
- [x] Add manufacturer selection and scan progress to Data Manager. Remove the automatic quality and age warnings and allow incomplete administrative drafts. Verify the UI and TypeScript.
