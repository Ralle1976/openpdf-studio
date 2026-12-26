/**
 * Build version and short Git SHA stamped by Vite at build time.
 *
 * Falls back cleanly to `package.json` version and `dev` when executed in
 * unit tests outside a Vite bundle.
 */
import pkg from '../../package.json';

declare const __APP_VERSION__: string | undefined;
declare const __GIT_SHA__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : pkg.version;

export const GIT_SHA: string =
  typeof __GIT_SHA__ === 'string' && __GIT_SHA__.length > 0 ? __GIT_SHA__ : 'dev';

export const BUILD_LABEL = `v${APP_VERSION} #${GIT_SHA}`;
