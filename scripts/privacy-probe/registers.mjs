/**
 * scripts/privacy-probe/registers.mjs — what the browser keeps, read from the browser.
 *
 * The probe holds a promise against the registers of a browser: what a page
 * asked of the network, what it sent on its way, and what stands in the stores
 * of its origin. The reading of them lives here, apart from the walks, so that
 * a check reads as the promise it holds and not as the way the browser was asked.
 */

/**
 * Records the network of a page: the method and the address of every request,
 * and a WebSocket with it. A `data:` or `blob:` resource is no request of the
 * network — the browser reads it from its own memory — so only an address that
 * names a host is measured here.
 */
export function watchNetwork(page, out) {
  page.on('request', (request) => {
    const url = request.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    out.requests.push({ method: request.method(), url });
    if (!url.startsWith(out.base)) out.offOrigin.push(url);
  });
  page.on('websocket', (socket) => out.sockets.push(socket.url()));
}

/**
 * Notes the beacons a page sends, by standing where they start.
 *
 * The hook reports through a binding of the context, so a beacon of a page
 * that is closed or reloaded before the check still stands in the record: a
 * beacon is the one request the page makes after it could be read.
 */
export async function watchBeacons(context, out) {
  await context.exposeBinding('__probeBeacon', (_source, url) => {
    out.beacons.push(String(url));
  });
  await context.addInitScript(() => {
    if (navigator.sendBeacon) {
      const send = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, data) => {
        try {
          window.__probeBeacon(String(url));
        } catch {
          // A frame the binding does not reach — the send stands either way.
        }
        return send(url, data);
      };
    }
  });
}

/**
 * A promise that may not outlast its answer: the probe reads the registers of
 * a browser, and a browser that answers nothing turns into a red check
 * instead of a run that never ends.
 */
function within(promise, ms, what) {
  let timer;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} answered not within ${ms / 1000} s.`)), ms);
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

/**
 * Everything the origin keeps in the browser, read from the browser itself:
 * the entries of the local storage, and every record of every database of the
 * indexed store, with the bytes of a blob read as text so the search reaches
 * into the kept files.
 */
export async function dumpStorage(page) {
  return within(page.evaluate(async () => {
    const decoder = new TextDecoder();
    /** The text of a record, with the bytes of a blob or of a view read into the text. */
    const stringify = async (value) => {
      if (value instanceof Blob) return `blob:${value.size}:${await value.text()}`;
      if (value instanceof ArrayBuffer) return `bytes:${decoder.decode(value)}`;
      if (ArrayBuffer.isView(value)) {
        return `bytes:${decoder.decode(value.buffer, value.byteOffset, value.byteLength)}`;
      }
      if (Array.isArray(value)) return `[${(await Promise.all(value.map(stringify))).join(',')}]`;
      if (value && typeof value === 'object') {
        const parts = await Promise.all(
          Object.entries(value).map(async ([key, item]) => `${JSON.stringify(key)}:${await stringify(item)}`),
        );
        return `{${parts.join(',')}}`;
      }
      return JSON.stringify(value);
    };
    const local = {};
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      local[key] = window.localStorage.getItem(key);
    }
    const records = [];
    for (const db of await indexedDB.databases()) {
      const open = indexedDB.open(db.name);
      const database = await new Promise((resolve) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => resolve(null);
        open.onblocked = () => resolve(null);
      });
      if (!database) continue;
      for (const store of database.objectStoreNames) {
        const read = database.transaction(store).objectStore(store).getAll();
        const rows = await new Promise((resolve) => {
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => resolve([]);
        });
        for (const row of rows) {
          records.push(`${db.name}/${store}: ${await stringify(row)}`);
        }
      }
      database.close();
    }
    return { local, records };
  }), 20000, 'the stores of the browser');
}

/**
 * The entries of the local storage that are preferences and hold nothing of a
 * document.
 */
export const PREFERENCES = ['openpdf-studio-locale', 'openpdf-studio-export-count'];

/**
 * The registers of the browser, read from the browser itself: the entries of
 * the local storage, the names of the databases of the indexed store beside the
 * count of their records, and the service workers of the origin.
 */
export async function browserState(page) {
  return within(page.evaluate(async () => {
    // `indexedDB.databases()` answers with a promise, not with a request: an
    // `onsuccess` leans on an event no browser dispatches, and the probe
    // waited on it forever once (§ the run of this stage).
    const databases = [];
    let records = 0;
    for (const db of await indexedDB.databases()) {
      databases.push(db.name);
      const open = indexedDB.open(db.name);
      const database = await new Promise((resolve) => {
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => resolve(null);
        open.onblocked = () => resolve(null);
      });
      if (!database) continue;
      for (const store of database.objectStoreNames) {
        const read = database.transaction(store).objectStore(store).count();
        records += await new Promise((resolve) => {
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => resolve(0);
        });
      }
      database.close();
    }
    return {
      entries: Object.fromEntries(
        Array.from({ length: window.localStorage.length }, (_, i) => {
          const key = window.localStorage.key(i);
          return [key, window.localStorage.getItem(key)];
        }),
      ),
      databases,
      records,
      workers: (await navigator.serviceWorker?.getRegistrations())?.length ?? 0,
    };
  }), 20000, 'the registers of the browser');
}
