/**
 * The packed bytes of a face, the way `vite.config.ts` hands them to the
 * bundle. `vite/client` declares `?inline` and its kin, but not this one.
 */
declare module '*?gzip' {
  const url: string;
  export default url;
}
