import { createServer } from 'node:http';
import type { Server } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { freePort, waitForServer } from '../../scripts/visual-proof/server.mjs';

let server: Server | null = null;

afterEach(async () => {
  if (server) await new Promise((done) => server!.close(done));
  server = null;
});

/** A server that answers with the given page. */
async function answering(page: string): Promise<string> {
  server = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(page);
  });
  await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('The server has no address.');
  return `http://127.0.0.1:${address.port}/`;
}

/** A preview that is still running. */
const running = { exitCode: null };

describe('the server of the visual proof', () => {
  it('AT-H12 takes a port that is free', async () => {
    const port = await freePort();
    expect(port).toBeGreaterThan(0);

    // The port can be taken afterwards: nothing else holds it.
    const taken = createServer();
    await new Promise<void>((done) => taken.listen(port, '127.0.0.1', done));
    await new Promise((done) => taken.close(done));
  });

  it('AT-H12 measures the workbench when the server answers with it', async () => {
    const url = await answering('<html><head><title>OpenPDF Studio</title></head></html>');
    await expect(waitForServer(url, running, 5000)).resolves.toBeUndefined();
  });

  it('AT-H12 refuses a server that does not serve the workbench', async () => {
    // The proof used the port 4173, the default of Vite. A server that held it
    // — the preview of another application — took the place of the bundle, and
    // the proof measured a page that was not the workbench.
    const url = await answering('<html><head><title>Another application</title></head></html>');
    await expect(waitForServer(url, running, 5000)).rejects.toThrow(/does not serve the workbench/);
  });

  it('AT-H12 says so when the preview of the proof did not start', async () => {
    const url = await answering('<html><head><title>OpenPDF Studio</title></head></html>');
    await expect(waitForServer(url, { exitCode: 1 }, 5000)).rejects.toThrow(/stopped \(exit 1\)/);
  });
});
