import { PassThrough } from 'node:stream';

import { describe, expect, it, vi } from 'vitest';

import config from '../../vite.config';
import { openDocument } from '../engine';
import { threeTextLines } from '../fixtures';

type FontHandler = (
  request: { url?: string },
  response: PassThrough & { setHeader: (name: string, value: string) => void },
  next: () => void,
) => void;

interface FontPlugin {
  name: string;
  configureServer?: (server: unknown) => void;
}

/**
 * The plugins of the config, however they are nested.
 */
function pluginsOf(options: unknown[]): FontPlugin[] {
  const found: FontPlugin[] = [];
  for (const option of options) {
    if (!option || typeof option !== 'object') continue;
    if (Array.isArray(option)) {
      found.push(...pluginsOf(option));
      continue;
    }
    const plugin = option as FontPlugin;
    if (typeof plugin.name === 'string') found.push(plugin);
  }
  return found;
}

/**
 * The middleware of the font plugin, as the dev server would install it.
 */
function fontHandler(): FontHandler {
  const plugin = pluginsOf(config.plugins ?? []).find(
    (candidate) => candidate.name === 'openpdf-studio:standard-fonts',
  );
  if (!plugin?.configureServer) {
    throw new Error('the standard font plugin is not configured');
  }

  const installed = new Map<string, FontHandler>();
  const server = {
    middlewares: {
      use: (path: string, handler: FontHandler) => installed.set(path, handler),
    },
  };
  plugin.configureServer(server);

  const handler = installed.get('/standard_fonts');
  if (!handler) throw new Error('the standard font plugin serves no middleware');
  return handler;
}

/**
 * Asks the middleware for a path and collects what it answered.
 */
async function request(url: string): Promise<{ served: boolean; bytes: number; passed: boolean }> {
  const response = new PassThrough() as PassThrough & { setHeader: (name: string, value: string) => void };
  response.setHeader = () => undefined;
  let bytes = 0;
  response.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
  });

  let passed = false;
  let settle: () => void = () => undefined;
  const answered = new Promise<void>((resolveAnswer) => {
    settle = resolveAnswer;
  });
  response.on('end', () => settle());
  response.on('close', () => settle());

  fontHandler()({ url }, response, () => {
    passed = true;
    settle();
  });

  await answered;
  return { served: bytes > 0, bytes, passed };
}

describe('the standard fonts of the dev server', () => {
  it('serves a font that pdf.js asks for', async () => {
    const answer = await request('/LiberationSans-Regular.ttf');

    expect(answer.served).toBe(true);
    expect(answer.bytes).toBeGreaterThan(0);
    expect(answer.passed).toBe(false);
  });

  it('does not serve a file outside the font directory', async () => {
    const answer = await request('/../../../../../../../../../../Windows/System32/drivers/etc/hosts');

    expect(answer.served).toBe(false);
    expect(answer.passed).toBe(true);
  });

  it('does not serve a file of the project either', async () => {
    const answer = await request('/../../../package.json');

    expect(answer.served).toBe(false);
    expect(answer.passed).toBe(true);
  });

  it('passes on a name that names no font', async () => {
    const answer = await request('/NoSuchFont.pfb');

    expect(answer.served).toBe(false);
    expect(answer.passed).toBe(true);
  });
});

describe('the standard fonts of the engine', () => {
  it('AT-H11 opens a document without a warning about the fonts', async () => {
    // The engine needs the metrics of the 14 standard fonts for a document
    // that does not embed its own. Without them it falls back to its own
    // metrics and says so on every run of the suite.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let said = '';

    try {
      const viewer = await openDocument(await threeTextLines());
      await (await viewer.getPage(1)).getTextContent();
      said = warn.mock.calls.map((call) => call.map(String).join(' ')).join('\n');
    } finally {
      warn.mockRestore();
    }

    expect(said).not.toMatch(/font/i);
  });
});
