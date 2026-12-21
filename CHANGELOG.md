# Changelog

## 1.2.1 - 2026-12-21

- Synchronized dependency ranges and refreshed the lockfile.

## 1.2.0 - 2026-12-16

- Added `Uploader#upload()`, a Promise-based API alongside the callback-based `uploadFile()`.
- Added `normalizeResult()` to normalize the form and XHR callback shapes into a consistent result.
- Added early configuration checks: a missing GraphicsMagick binary now yields a per-file error, and default directories inside `node_modules` trigger a warning.
- Added agent-oriented documentation: `AGENTS.md`, `llms.txt` and `llms-full.txt`.
- Added the `check:pack` script to verify the published package contents.
- Added `typesVersions` so `express-uploader/nest` and `express-uploader/next` resolve types.
- Changed the README: fixed examples and documented limits.
- Removed stale build artifacts and ad-hoc compatibility scripts.

## 1.1.6 - 2026-12-11

- Remediated December dependency vulnerabilities, including the `body-parser` update.
- Improved the Next adapter regression assertion for Multer's unexpected-field error.

## 1.1.5 - 2026-09-26

- Remediated transitive security findings through updated `qs`, `js-yaml`, and `sharp` overrides.
- Refreshed Vitest tooling and package-lock metadata.

## 1.1.2 - 2026-07-20

- Bumped development dependency `morgan` and refreshed package lockfile.
- Applied audit-related patch updates following repository security maintenance.

## 1.1.1 - 2026-06-30

- Remediated transitive multer advisory coverage.
- Updated dependency metadata and lockfile entries for recent transitive security advisories.

## 1.1.0 - 2026-05-13

- Previous public release.
