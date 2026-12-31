# QA batch: issues #104, #105 and #106

Base of the audit: `72b0296`.

## What was wrong

| Issue | Finding | Root cause |
|---|---|---|
| #104 | `sanitizeDocument` only stripped `/S /JavaScript` actions and top-level `AcroForm.Fields`, leaving non-JS unsafe actions (`/Launch`, `/SubmitForm`, `/ImportData`, `/GoToR`, `/GoToE`, unsafe `/URI` schemes, `/JS` without `/S`, unsafe `/Next` chains) and nested `AcroForm.Fields[].Kids` actions intact. | `isJavaScriptAction` only checked `/S /JavaScript` and the `AcroForm.Fields` loop did not recurse into `/Kids`. |
| #105 | `normalizeSavedSignature` accepted `data:image/svg+xml` data URLs, control characters, and unbounded `imageDataUrl` / `svgPath` strings. | `signatureVault.ts` only checked `startsWith('data:image/')` without a raster MIME allowlist, control-character check, or length caps. |
| #106 | `pageLinks` forwarded `annotation.url` without an app-level scheme allowlist, and `PageLinkBox` rendered `link.url` directly into `<a href>`. | The app relied solely on `pdfjs-dist` filtering instead of enforcing `http:`, `https:`, `mailto:` at its own boundary. |

## What was changed

- `src/pdf/sanitize.ts`: Replaced `isJavaScriptAction` with strict allowlist-based action sanitization (`GoTo`, `URI` with `http`/`https`/`mailto`/`ftp` scheme validation, `Named`), rejecting `/JS` entries, unsafe `/URI` schemes, and non-allowlisted action types while recursively cleaning `/Next` chains with cycle protection and recursing into nested `AcroForm.Fields[].Kids` with cycle protection.
- `src/core/signatureVault.ts`: Enforced the raster image data URL allowlist (`png`, `jpeg`/`jpg`, `webp`, `gif`, `bmp`, `avif`), control-character rejection, and length caps (`MAX_IMAGE_DATA_URL_LENGTH`, `MAX_SVG_PATH_LENGTH`) from `keptParse.ts` in both `normalizeSavedSignature` and `upsertSignature`.
- `src/pdf/links.ts` and `src/ui/PageSheet.tsx`: Added `sanitizeLinkUrl` enforcing an explicit `http:`, `https:`, `mailto:` allowlist (rejecting control characters, whitespace/percent-encoded schemes, and unsafe protocols such as `javascript:`, `data:`, `vbscript:`, `file:`) in `pageLinks` and as defense-in-depth in `PageLinkBox`.

## Evidence

- `npm run build` (`tsc --noEmit && vite build`): pass.
- `npm run hygiene` (`node scripts/zero-leak-guard.mjs --worktree --history`): `[ZERO-LEAK-GUARD] PASS (--worktree, --history)`.
- `npm test` (`npx vitest run`): 236 test files passed, 1761 tests passed, including new negative regression tests:
  - `tests/pdf/sanitize.test.ts` — verifies removal and `scriptsAndActionsRemoved` counting for `/Launch`, `/SubmitForm`, `/ImportData`, `/GoToR`, `/GoToE`, `/JS` without `/S`, unsafe `/URI`, unsafe `/Next` chains, and nested `AcroForm.Fields[].Kids` (with cycle protection) while preserving safe `/GoTo`, safe `/URI`, and `/V`.
  - `tests/core/signatureVault.test.ts` — verifies rejection of `data:image/svg+xml`, control characters, oversized `imageDataUrl`, and oversized `svgPath` in `parseSignatureVault` and `upsertSignature`.
  - `tests/pdf/links.test.ts` — verifies `pageLinks` and `sanitizeLinkUrl` allow `http:`, `https:`, `mailto:` and drop `javascript:`, `data:`, `vbscript:`, `file:`, disguised schemes, and control characters.
