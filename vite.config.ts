import { execSync } from 'node:child_process';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

/** The 14 standard fonts pdf.js needs for documents that do not embed them. */
const STANDARD_FONTS = 'node_modules/pdfjs-dist/standard_fonts';

/**
 * Serves the standard font data of pdf.js.
 *
 * pdf.js reads the metrics of the standard fonts from a directory next to the
 * application. Without it every document that relies on Helvetica or Times
 * renders with a substitute and logs a warning.
 */
function standardFonts(): Plugin {
  // The directory the bundle is written into. The walk of the buyer veto
  // builds a bundle of its own, so the fonts have to go where that bundle
  // stands and not into the directory of another build.
  let outDir = 'dist';
  return {
    name: 'openpdf-studio:standard-fonts',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use('/standard_fonts', (request, response, next) => {
        const name = (request.url ?? '').replace(/^\/+/, '');
        const file = resolve(STANDARD_FONTS, name);
        // The name comes from the request, so a `..` in it would otherwise
        // walk out of the font directory and serve any file of the disk.
        if (!file.startsWith(resolve(STANDARD_FONTS) + sep)) {
          next();
          return;
        }
        if (!existsSync(file)) {
          next();
          return;
        }
        response.setHeader('Content-Type', 'application/octet-stream');
        createReadStream(file).pipe(response);
      });
    },
    closeBundle() {
      const target = resolve(outDir, 'standard_fonts');
      if (!existsSync(STANDARD_FONTS)) return;
      mkdirSync(target, { recursive: true });
      for (const entry of readdirSync(STANDARD_FONTS)) {
        copyFileSync(join(STANDARD_FONTS, entry), join(target, entry));
      }
    },
  };
}

/**
 * Packs a face of the export into the bundle, gzipped.
 *
 * A font gzips to a little over half of itself, and the faces are the better
 * part of what the workbench ships: inside a chunk their bytes travel as
 * base64. A file imported with `?gzip` is handed to the bundle as a data URL of
 * its gzipped bytes, and the browser unpacks it (`src/pdf/packed.ts`). The
 * source keeps the faces as they are.
 *
 * The test suite reads the faces the same way, so `vitest.config.ts` carries
 * the plugin too.
 */
export function gzipFaces(): Plugin {
  return {
    name: 'openpdf-studio:gzip-faces',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('.ttf?gzip')) return null;
      // A module id on Windows starts with a slash before the drive letter.
      const file = id.slice(0, -'?gzip'.length).replace(/^\/(?=[A-Za-z]:\/)/, '');
      const packed = gzipSync(readFileSync(file), { level: 9 });
      return {
        code: `export default ${JSON.stringify(`data:application/gzip;base64,${packed.toString('base64')}`)}`,
        map: null,
      };
    },
  };
}

function resolveBuildInfo(): { version: string; sha: string } {
  let version = '0.0.0';
  try {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version?: string };
    if (pkg.version) version = pkg.version;
  } catch {
    // ignore missing package.json
  }
  const envSha = process.env.OPENPDF_BUILD_SHA?.trim();
  let sha = envSha || 'unknown';
  if (!envSha) {
    try {
      sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'unknown';
    } catch {
      // ignore outside git repo
    }
  }
  return { version, sha };
}

function buildMeta(): Plugin {
  let outDir = 'dist';
  return {
    name: 'openpdf-studio:build-meta',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const { version, sha } = resolveBuildInfo();
      mkdirSync(outDir, { recursive: true });
      writeFileSync(
        join(outDir, 'build-meta.json'),
        JSON.stringify({ version, sha, date: new Date().toISOString() }, null, 2) + '\n',
        'utf8',
      );
    },
  };
}

const initialBuildInfo = resolveBuildInfo();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(initialBuildInfo.version),
    __GIT_SHA__: JSON.stringify(initialBuildInfo.sha),
  },
  plugins: [react(), standardFonts(), gzipFaces(), buildMeta()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        /**
         * The two PDF engines travel in chunks of their own.
         *
         * The workbench changes with every release and the engines rarely do,
         * so a browser that has seen one version keeps the engines for the
         * next. All imports stay static on purpose: the page names every chunk
         * at its load, and nothing is asked for when the first document opens
         * (the decision of the second wave in `docs/QA_GATE.md`; `AT-U06`
         * promises no request to a host outside the origin since wave 19).
         * See the test in `tests/config/engineSplit.test.ts` that guards both
         * halves. The packed faces are the one thing asked for late: they
         * travel in a chunk of their own that the first export needing a face
         * asks for (`src/pdf/unicodeGate.ts`, `AT-U157`). The face chunk is
         * separate from the entry chunk so the first screen does not wait for
         * faces that the document may never need.
         */
        manualChunks(id) {
          if (id.includes('node_modules/pdfjs-dist')) return 'pdfjs';
          if (id.includes('node_modules/@cantoo')) return 'pdf-lib';
          if (id.includes('./fonts/') && id.endsWith('.ttf?gzip')) return 'unicode-fonts';
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
