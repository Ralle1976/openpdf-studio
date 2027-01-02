export declare function bundlesOf(html: string): string[];
export declare function entryOf(bundles: readonly string[]): string;
export declare function extractReaderWorkerPath(bundleJs: string): string | null;
export declare function videosOf(manifest: {
  videos?: ReadonlyArray<{ id?: string; slug?: string } | null | undefined>;
}): string[];
export declare function assertVideoServed(
  name: string,
  status: number,
  contentType: string | null,
  contentLength: string | null,
): void;
export declare function readerWorkerPathOf(
  bundles: readonly string[],
  open: (name: string) => Promise<{
    ok: boolean;
    status: number;
    headers: Headers | Record<string, string>;
    text: () => Promise<string>;
  }>,
): Promise<string>;
export declare function assertPageSecurityHeaders(
  headers: Headers | Record<string, string>,
  isHttps: boolean,
): void;
export declare function assertWorkerSecurityHeaders(
  headers: Headers | Record<string, string>,
  label: string,
): void;
export declare function assertAssetCacheHeaders(headers: Headers | Record<string, string>): void;
export declare function ocrAssetsOf(root?: string): Promise<string[]>;
export declare function assertRevalidatedCacheHeaders(
  name: string,
  headers: Headers | Record<string, string>,
): void;
export declare function assertNoServerVersion(headers: Headers | Record<string, string>): void;
export declare function assertHttpToHttpsRedirect(
  status: number,
  location: string | null,
  expectedOrigin: string,
): void;
