/**
 * What an export says it left behind.
 *
 * The kinds come back from the export as a list, and the workbench turns the
 * list into one message. The message names every kind the list names, each
 * once, and always in the same order.
 */
import { describe, expect, it } from 'vitest';

import { EXPORT_LOSSES, exportLossMessage } from '../../src/core/exportLoss';

describe('what an export says it left behind', () => {
  it('says nothing for an export that carried everything', () => {
    expect(exportLossMessage([])).toBe('');
  });

  it('AT-U139 names the kinds in one message, in the fixed order, whatever order they come in', () => {
    expect(exportLossMessage(['tags', 'bookmarks'])).toBe(
      'The export does not carry the bookmarks and the tags for screen readers.',
    );
    expect(exportLossMessage(['signatures', 'page-labels', 'buttons'])).toBe(
      'The export does not carry the page labels. Its form does not list the buttons. ' +
        'A signature of the document does not hold for a file that was written again.',
    );
    expect(
      exportLossMessage([
        'annotations-on-flattened-pages',
        'links-to-pages',
        'fields-on-flattened-pages',
      ]),
    ).toBe(
      'The form fields of a redacted page are gone: the page is a picture. ' +
        'The links and the notes of a redacted page are part of its picture and cannot be opened. ' +
        'A link on an exported page is written without its target.',
    );
  });

  it('AT-X64 names a value that stayed fillable when the form was flattened', () => {
    expect(exportLossMessage(['fields-not-flattened'])).toBe(
      'A value of the form could not be baked into its page and stays fillable: the reader draws it.',
    );
  });

  it('AT-J09 names the fields of a form the reader did not read, before a value that stayed fillable', () => {
    expect(exportLossMessage(['fields-not-read', 'fields-not-flattened'])).toBe(
      'Fields of a form were not read: the export carries them as the file drew them, not as fields. ' +
        'A value of the form could not be baked into its page and stays fillable: the reader draws it.',
    );
  });

  it('AT-U139 can name every kind, and names each kind once', () => {
    expect(new Set(EXPORT_LOSSES).size).toBe(EXPORT_LOSSES.length);
    for (const kind of EXPORT_LOSSES) {
      expect(exportLossMessage([kind])).not.toBe('');
    }
  });
});
