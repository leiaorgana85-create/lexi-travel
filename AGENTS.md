# App change and release rules

Preserve working app behavior, data, authentication and publishing identity.

## Visible release version — mandatory

- The active frontend release is recorded in `version.json` and embedded in the running page's small `#appVersion` label. Keep the label in Settings; Notes uses the top right because it has no Settings screen.
- Every frontend release must increment the version using `vX.xx` (for example `v1.00`, then `v1.01`, `v1.02`; use `v2.00` for a major release), update the HTML data/visible label and worker version marker, and advance that app's existing cache version. Preserve older HTML compatibility. Spend's existing frontend field must match. Do not rename separately deployed backend/API or playback-engine versions to imply they were updated.
- Before publication run `node scripts/check-version.cjs` and the existing required checks. Verify the exact repository, production URL, current main and publishing mechanism; retired/preview copies do not count.
- After successful publication run `node scripts/check-version.cjs --live`. It must byte-match the canonical live HTML and worker (plus Spend's version-setting JS) to the tested source. A successful push or an uploaded artifact is not production verification. Record the source commit and successful Pages run.
- Report every release to the owner with app name, exact visible version (for example v1.00), production URL, live-verification result and any remaining device/backend limits. Do not say the installed device is current without seeing its label. The label denotes the running/cached release and must not claim online “latest” or device “verified” from a network metadata fetch.
- Update the Canonical Map current version register and private runbook. Preserve settings, data, downloads, app identity and authorization; no reinstall/reset/storage clearing to receive a version label.

## Sheet and Apps Script changes

- Read the current ownership and release sections in the private project documents. Historical releases are rollback evidence. Check live headers, stable IDs, formulas, validations, formats and actual cell types before editing. Trace affected readers, writers, offline retries, triggers and generated rows. Do not recreate retired routes, columns or tables.
- For changed Sheet writers, test on a disposable copy with synthetic records. Check stored type, exact display and formula absence for literal text including leading equals signs, dates and decimal-like strings. Test native dates and times separately from ISO text, including a blank spreadsheet time zone. Verify unchanged adjacent cells and validation. Never run test writes on production.
- Keep interactive writes bounded to affected records. Test retries, deletion and stale clients where relevant. Measure changed write paths with the real spreadsheet engine. Verify the health checks detect drift, failed scans and stale results, then recover after repair. A successful row write must not clear a scan failure.
- Keep credentials out of URLs and logs. Test both permitted and denied requests. For backend changes, run the deployment self-test and backend regression suite, check Apps Script syntax and compare the full installed and selected version inventories with the reviewed baseline. Account for private files and the manifest. Verify the candidate, preserve the endpoint and compare both inventories again after release. Record rollback and any missing evidence.
