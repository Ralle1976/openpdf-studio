/**
 * The boundary of a kept record reads what the studio itself wrote (§2.13):
 * a form value named like a member of Object.prototype is a value like any
 * other (#128), and a value or image outside its bounds costs that value or
 * image and never the record (#127).
 */
import { describe, expect, it } from 'vitest';

import type { BurnLayer } from '../../src/core/types';
import { ownFormValue } from '../../src/core/formValues';
import { parseKeptSession } from '../../src/core/keptRecord';
import { keptSession } from '../../src/state/keepRecord';
import { initialState, reducer } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { makeDocState, makeOrder } from '../state/fixture';
import { jpegDeclaring, pngDeclaring } from './declaredRaster';

const PROTOTYPE_NAMES = ['__proto__', 'constructor', 'prototype'];
const USUAL_NAME = 'invoice.recipient';

const VALID_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const VALID_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxAA/9k=';

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function setForm(state: SessionState, name: string, value: string): SessionState {
  return reducer(state, { type: 'doc/form/set', name, value });
}

/** A page carrying one signature layer with `image`, the way the sheet places one. */
function withSignatureImage(image: string): SessionState {
  const burn: BurnLayer = {
    id: 'burn-1',
    kind: 'signature',
    pageId: 'page-0',
    rect: { x: 10, y: 10, width: 120, height: 60 },
    text: '',
    color: '#1b1f27',
    fontSize: 12,
    opacity: 1,
    angle: 0,
    strokes: [],
    author: 'Studio',
    imageDataUrl: image,
  };
  const base = makeDocState();
  const doc = { ...base, pageCount: 1, order: [{ ...makeOrder(1)[0]!, burns: [burn] }], active: 0, selection: [] };
  return { ...initialState, docs: { [doc.id]: doc }, order: [doc.id], activeDocId: doc.id };
}

/** What a reload reads back out of the record the keeper writes for this state. */
function reread(state: SessionState) {
  const record = keptSession(state, [], () => 'file-1');
  expect(record).not.toBeNull();
  const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
  expect(parsed).not.toBeNull();
  return parsed!;
}

describe('a form value named like a member of Object.prototype (#128)', () => {
  it('is kept and read back as a value of its own, under the three names and beside a usual one', () => {
    let state = opened();
    for (const name of [...PROTOTYPE_NAMES, USUAL_NAME]) state = setForm(state, name, `value of ${name}`);

    const values = reread(state).documents[0]!.formValues;

    expect(Object.getPrototypeOf(values)).toBeNull();
    for (const name of [...PROTOTYPE_NAMES, USUAL_NAME]) {
      expect(ownFormValue(values, name), name).toBe(`value of ${name}`);
    }
    expect(Object.keys(values)).toEqual([...PROTOTYPE_NAMES, USUAL_NAME]);
  });

  it('costs the value alone when it is past its cap or its name carries a control character', () => {
    let state = setForm(opened(), USUAL_NAME, 'ACME');
    state = setForm(state, 'terms', 'a'.repeat(65_537));
    state = setForm(state, 'Line\nBreak', 'x');
    state = setForm(state, 'Bell\u0007', 'y');

    const values = reread(state).documents[0]!.formValues;

    expect(Object.keys(values)).toEqual([USUAL_NAME]);
    expect(ownFormValue(values, USUAL_NAME)).toBe('ACME');
  });

  it('drops the one entry of the tab order that carries a control character and keeps the rest', () => {
    const state = reducer(opened(), { type: 'doc/form/tabOrder', order: ['Line\nBreak', 'a', 'Bell\u0007', 'b'] });

    expect(reread(state).documents[0]!.formTabOrder).toEqual(['a', 'b']);
  });
});

describe('a signature image the vault takes (#127)', () => {
  it('of every raster type whose header the studio can read is kept as it is', () => {
    const ofVault = [
      ['png', VALID_PNG],
      ['jpeg', VALID_JPEG],
      ['webp', 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA=='],
      ['gif', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'],
      ['bmp', 'data:image/bmp;base64,Qk1eAAAAAAAAAD4AAAAoAAAABAAAAAEAAAABAAEAAAAAAIgAAADEDgAAxA4='],
    ] as const;

    for (const [type, url] of ofVault) {
      const burn = reread(withSignatureImage(url)).documents[0]!.order[0]!.burns[0]!;
      expect(burn.imageDataUrl, type).toBe(url);
    }
  });

  it('AT-T67: a type whose header the studio cannot read is no image to keep', () => {
    // An AVIF names its size in a box the studio does not read: the browser
    // would decode the whole of it, and the studio cannot say how much that is.
    const avif = 'data:image/avif;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28ybW9yYgAA';

    const burn = reread(withSignatureImage(avif)).documents[0]!.order[0]!.burns[0]!;

    expect(burn).toMatchObject({ id: 'burn-1', kind: 'signature' });
    expect(burn.imageDataUrl).toBeUndefined();
  });

  it('that is a PNG or JPEG the decoder refuses costs the image and keeps the layer', () => {
    const refused = [
      'data:image/png;base64,iVBORw0KGgo=',
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'data:image/jpeg;base64,AAAA',
      'data:image/png;base64,####',
      'data:image/png;base64,',
    ];

    for (const url of refused) {
      const record = reread(withSignatureImage(url)).documents[0]!;
      const burn = record.order[0]!.burns[0]!;
      expect(burn, url).toMatchObject({ id: 'burn-1', kind: 'signature', rect: { x: 10, y: 10, width: 120, height: 60 } });
      expect(burn.imageDataUrl, url).toBeUndefined();
    }
  });

  it('AT-T67: an image that declares more pixels than a canvas takes costs the image and keeps the layer', () => {
    for (const url of [pngDeclaring(16_000, 16_000), jpegDeclaring(16_000, 16_000)]) {
      const burn = reread(withSignatureImage(url)).documents[0]!.order[0]!.burns[0]!;

      expect(burn, url.slice(0, 22)).toMatchObject({ id: 'burn-1', kind: 'signature' });
      expect(burn.imageDataUrl, url.slice(0, 22)).toBeUndefined();
    }
  });

  it('still refuses an image of a scheme that is no raster, which the studio never places', () => {
    const record = keptSession(withSignatureImage('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), [], () => 'file-1');
    expect(parseKeptSession(JSON.parse(JSON.stringify(record)))).toBeNull();
  });
});
