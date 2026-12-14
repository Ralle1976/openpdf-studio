/**
 * scripts/visual-proof/server.mjs — the server the proof measures.
 *
 * The proof serves the bundle it built on a port of its own and refuses to
 * measure a server that does not answer with the workbench.
 */
import { createServer } from 'node:net';

/** The title the built application carries. */
export const TITLE = 'OpenPDF Studio';

/**
 * The answer of a server that is not the workbench.
 *
 * It has its own name so that the wait below can tell it apart from a server
 * that is not up yet and from a fetch that failed.
 */
export class ForeignServer extends Error {}

/**
 * A port that is free.
 *
 * The proof used the port 4173, the default of Vite, and every server that
 * held it before took the place of the bundle: `--strictPort` refused to start
 * the preview of the proof, the proof went on talking to the stranger and
 * measured a page that was not the workbench. The proof asks the system for a
 * port of its own instead of arguing over one.
 */
export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/**
 * Waits until the preview server answers with the workbench.
 *
 * The answer has to carry the title of the application: a server that holds
 * the port by other means would answer too, and the proof would measure it.
 */
export async function waitForServer(url, preview, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (preview.exitCode !== null) {
      throw new Error(
        `The preview server stopped (exit ${preview.exitCode}) before it answered on ${url}.`,
      );
    }
    try {
      const response = await fetch(url);
      if (response.ok) {
        const html = await response.text();
        if (!html.includes(`<title>${TITLE}</title>`)) {
          throw new ForeignServer(`The server on ${url} does not serve the workbench.`);
        }
        return;
      }
    } catch (cause) {
      if (cause instanceof ForeignServer) throw cause;
      // The server is not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The preview server did not answer on ${url}.`);
}
