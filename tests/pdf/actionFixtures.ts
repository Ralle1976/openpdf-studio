/**
 * Documents that carry actions, written with pdf-lib.
 *
 * The repository keeps no binary fixtures, so the actions a page can bring
 * along from another file are built here: scripts that run when a page opens,
 * links that start a program, jumps that end in a script.
 */
import {
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRef,
  PDFString,
  StandardFonts,
} from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject, PDFPage } from '@cantoo/pdf-lib';

const SCRIPT = 'app.alert(1)';

/** What an action or an annotation is built from. */
export type Entries = Record<string, PDFObject | (PDFObject | number)[]>;

/** An action: its type is what a reader looks at first. */
export function action(context: PDFContext, type: string, entries: Entries = {}): PDFDict {
  return context.obj({ S: PDFName.of(type), ...entries });
}

export function script(context: PDFContext): PDFDict {
  return action(context, 'JavaScript', { JS: PDFString.of(SCRIPT) });
}

/** A link to an address. Hex strings keep tabs and line ends as they are. */
export function address(context: PDFContext, uri: string): PDFDict {
  return action(context, 'URI', { URI: PDFHexString.fromText(uri) });
}

/**
 * A place on a page, written as a destination may also be written: a dictionary
 * that names its fit in `/S` and its page in `/P`. A jump to it goes through
 * `goTo`.
 */
export function place(context: PDFContext, page: PDFRef): PDFDict {
  return context.obj({ S: PDFName.of('XYZ'), P: page, X: PDFNumber.of(0), Y: PDFNumber.of(700) });
}

/** A jump to a place on a page: a page and how it is shown. */
export function goTo(context: PDFContext, destination: PDFObject | (PDFObject | number)[]): PDFDict {
  return action(context, 'GoTo', { D: destination });
}

/** Puts a link on a page. */
export function addLink(page: PDFPage, entries: Entries): void {
  const { context } = page.doc;
  page.node.addAnnot(
    context.register(
      context.obj({
        Type: PDFName.of('Annot'),
        Subtype: PDFName.of('Link'),
        Rect: [72, 700, 300, 720],
        ...entries,
      }),
    ),
  );
}

/**
 * Three pages. The first opens with a script and closes with a jump, and
 * carries ten links; the third opens with a script and nothing else.
 *
 * Every jump leads to the first page or to the third. A jump stays in a file
 * only when the page it leads to is in it, and these tests export those pages.
 * The jumps name their place as an array, and the two that carry a script
 * beside them as a dictionary: both ways have to survive the export.
 */
export async function documentWithActions(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { context } = doc;
  const [first, , third] = [doc.addPage(), doc.addPage(), doc.addPage()];
  const toTop = [first.ref, PDFName.of('Fit')];
  const topAsDictionary = place(context, first.ref);

  first.node.set(PDFName.of('AA'), context.obj({ O: script(context), C: goTo(context, toTop) }));

  addLink(first, { A: action(context, 'Launch', { F: PDFString.of('invoice.exe') }) });
  addLink(first, { A: script(context) });
  addLink(first, { A: address(context, 'javascript:app.alert(1)') });
  addLink(first, { A: address(context, 'https://example.org/invoice') });
  addLink(first, {
    A: action(context, 'GoTo', {
      D: topAsDictionary,
      Next: action(context, 'URI', { URI: PDFString.of('https://example.org/help'), Next: script(context) }),
    }),
  });
  addLink(first, { A: action(context, 'GoTo', { D: toTop, JS: PDFString.of(SCRIPT) }) });
  addLink(first, { A: address(context, 'JaVa\tscript:app.alert(1)') });
  addLink(first, { A: address(context, 'data:text/html,<script>app.alert(1)</script>') });
  addLink(first, { A: address(context, 'mailto:billing@example.org') });
  addLink(first, {
    A: address(context, 'https://example.org/help'),
    AA: context.obj({ E: script(context), D: goTo(context, place(context, third.ref)) }),
  });

  third.node.set(PDFName.of('AA'), context.obj({ O: script(context) }));

  return doc.save();
}

/** What the two pages of the document with the jumps say. */
export const LINK_PAGE = 'THE PAGE WITH THE LINKS';
export const TARGET_PAGE = 'THE TERMS ON THE SECOND PAGE';

/**
 * Two pages with text of their own. The first opens with a jump and carries
 * eight links: to the second page by destination, by action, behind an
 * address and on the cursor; by name; to a page that does not exist; to the
 * page itself; and to an address.
 */
export async function documentWithJumps(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { context } = doc;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const [first, second] = [doc.addPage(), doc.addPage()];
  first.drawText(LINK_PAGE, { x: 72, y: 700, size: 14, font });
  second.drawText(TARGET_PAGE, { x: 72, y: 700, size: 14, font });
  const toSecond = [second.ref, PDFName.of('Fit')];

  first.node.set(PDFName.of('AA'), context.obj({ O: goTo(context, toSecond) }));

  addLink(first, { Dest: toSecond });
  addLink(first, { A: goTo(context, toSecond) });
  addLink(first, { Dest: PDFString.of('terms') });
  addLink(first, {
    A: action(context, 'URI', {
      URI: PDFHexString.fromText('https://example.org/chain'),
      Next: context.obj([context.register(goTo(context, toSecond)), context.register(address(context, 'https://example.org/after'))]),
    }),
  });
  addLink(first, {
    A: address(context, 'https://example.org/hover'),
    AA: context.obj({ E: goTo(context, toSecond) }),
  });
  addLink(first, { Dest: [PDFRef.of(9999, 0), PDFName.of('Fit')] });
  addLink(first, { Dest: [first.ref, PDFName.of('Fit')] });
  addLink(first, { A: address(context, 'https://example.org/terms') });

  return doc.save();
}

/**
 * One page with seven links: entries that are no action at all, a chain that
 * loops back on itself, a jump behind an address, and a script behind the old
 * entry for the triggers of a page.
 */
export async function documentWithOddActions(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { context } = doc;
  const page = doc.addPage();
  const here = [page.ref, PDFName.of('Fit')];

  // A reference to nothing, a string and a number where an action should be.
  addLink(page, { A: PDFRef.of(9999, 0), PA: PDFString.of('not an action'), AA: PDFNumber.of(7) });
  addLink(page, { AA: context.obj({ E: PDFString.of('not an action'), X: PDFRef.of(9998, 0) }) });

  // A jump whose next step points back at it. Only indirect objects can loop.
  const loop = action(context, 'GoTo', { D: here });
  const loopRef = context.register(loop);
  const middle = action(context, 'URI', { URI: PDFString.of('https://example.org/loop'), Next: loopRef });
  loop.set(PDFName.of('Next'), context.obj([context.register(middle), script(context)]));

  addLink(page, { A: loopRef });
  addLink(page, { A: address(context, 'https://example.org/prev'), PA: script(context) });
  addLink(page, {
    A: address(context, 'https://example.org/next'),
    PA: action(context, 'GoTo', { D: here, Next: script(context) }),
  });
  addLink(page, {
    A: address(context, 'https://example.org/fit'),
    IF: context.obj({ A: [0.5, 0.5], S: PDFName.of('B') }),
  });
  addLink(page, { A: address(context, 'https://example.org/old'), PA: context.obj({ O: script(context) }) });

  return doc.save();
}

/**
 * Three pages with a radio group whose options lie on the first and on the
 * third page, and a button on the first.
 *
 * The group keeps the scripts of its field, the widget on the third page has
 * a script of its own - and both are within reach of the first page.
 */
export async function documentWithFieldActions(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { context } = doc;
  const [first, , third] = [doc.addPage(), doc.addPage(), doc.addPage()];
  const form = doc.getForm();
  const spot = { x: 50, y: 700, width: 20, height: 20 };

  const group = form.createRadioGroup('plan');
  group.addOptionToPage('basic', first, spot);
  group.addOptionToPage('pro', third, spot);
  group.acroField.getWidgets()[1]!.dict.set(PDFName.of('A'), script(context));
  group.acroField.dict.set(
    PDFName.of('AA'),
    context.obj({ K: script(context), F: script(context), V: script(context), C: script(context) }),
  );

  const button = form.createButton('send');
  button.addToPage('Send', first, { x: 300, y: 700, width: 100, height: 30 });
  button.acroField.getWidgets()[0]!.dict.set(PDFName.of('A'), script(context));

  return doc.save();
}
