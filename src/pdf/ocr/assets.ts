import { PdfError } from '../document';

/**
 * Where the proof assets live: beside the bundle, on the origin of the
 * workbench and nowhere else (§8 of the wall). The address is built here, so
 * no caller can point the engine at another host.
 */
export function assetUrl(path: string): string {
  // Without a browser location the assets resolve beside this module, so the
  // same-origin check stays honest outside the window too.
  const base = globalThis.location?.href ?? new URL(import.meta.url).href;
  const url = new URL(`${import.meta.env.BASE_URL}ocr/${path}`, base);
  if (url.origin !== new URL(base).origin) {
    throw new PdfError('unsupported', 'The proof assets must stay on the origin of the workbench.');
  }
  return url.href;
}
