/**
 * The actions a page brings along into an export.
 *
 * A page of another file can start a program or run a script - when it opens,
 * when the cursor crosses a link, when the link is clicked. None of these
 * survive the export; what a link is for does.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, PDFString } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import {
  action,
  addLink,
  address,
  documentWithActions,
  documentWithFieldActions,
  documentWithOddActions,
  goTo,
  place,
  script,
} from './actionFixtures';
import { decodedFile, scriptActions, snapshot } from './objectModel';
import { annotationText, annotations, exportPage, loadDocument } from './support';

async function exportFirst(document: Uint8Array): Promise<Uint8Array> {
  const source = await loadPdf(document);
  const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)]);
  return bytes;
}

describe('the actions of a page', () => {
  it('AT-X14 removes the actions of an annotation that start a program or run a script', async () => {
    // The page is exported without any markup of its own.
    const exported = await loadDocument(await exportFirst(await documentWithActions()));
    const [launch, script, scripted, https, jump, disguised, mixedCase, data, mail] =
      annotations(exported, 0);

    for (const link of [launch, script, scripted, disguised, mixedCase, data]) {
      expect(link?.has(PDFName.of('A'))).toBe(false);
    }

    const kept = https?.lookup(PDFName.of('A'), PDFDict);
    expect(annotationText(kept!, 'URI')).toBe('https://example.org/invoice');
    expect(annotationText(mail?.lookup(PDFName.of('A'), PDFDict)!, 'URI')).toBe(
      'mailto:billing@example.org',
    );

    // The jump and the address in front of the script stay; the script behind them goes.
    const step = jump?.lookup(PDFName.of('A'), PDFDict);
    expect(step?.lookup(PDFName.of('S'), PDFName).asString()).toBe('/GoTo');
    const next = step?.lookup(PDFName.of('Next'), PDFDict);
    expect(annotationText(next!, 'URI')).toBe('https://example.org/help');
    expect(next?.has(PDFName.of('Next'))).toBe(false);

    expect(scriptActions(exported)).toEqual([]);
  });

  it('AT-X15 keeps the harmless triggers of a page and of an annotation and drops the others', async () => {
    const source = await loadPdf(await documentWithActions());
    const before = snapshot(source);
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [
      exportPage('a', 0),
      exportPage('a', 2),
    ]);

    const exported = await loadDocument(bytes);
    const [opened, thirdPage] = exported.getPages();

    const triggers = opened?.node.lookup(PDFName.of('AA'), PDFDict);
    expect(triggers?.keys().map((key) => key.asString())).toEqual(['/C']);
    expect(triggers?.lookup(PDFName.of('C'), PDFDict).lookup(PDFName.of('S'), PDFName).asString()).toBe(
      '/GoTo',
    );

    // The link that reacts to the cursor keeps its jump and loses its script.
    const [, , , , , , , , , link] = annotations(exported, 0);
    const own = link?.lookup(PDFName.of('AA'), PDFDict);
    expect(own?.keys().map((key) => key.asString())).toEqual(['/D']);

    // A page whose triggers all ran a script is left without the entry.
    expect(thirdPage?.node.has(PDFName.of('AA'))).toBe(false);

    // The document itself carries nothing either.
    expect(exported.catalog.has(PDFName.of('OpenAction'))).toBe(false);
    expect(exported.catalog.has(PDFName.of('AA'))).toBe(false);

    // The document the user has open is read, never written.
    expect(snapshot(source)).toBe(before);
    expect(source.getPages()[0]?.node.lookup(PDFName.of('AA'), PDFDict).has(PDFName.of('O'))).toBe(true);
  });

  it('AT-X14 leaves entries that are no action alone and follows a chain that loops back', async () => {
    const exported = await loadDocument(await exportFirst(await documentWithOddActions()));
    const [odd, oddTriggers, looping, previous, previousJump, iconFit] = annotations(exported, 0);

    // A reference to nothing, a string and a number are passed on as they are.
    expect(odd?.get(PDFName.of('A'))).toBeInstanceOf(PDFRef);
    expect(odd?.get(PDFName.of('PA'))).toBeInstanceOf(PDFString);
    expect(odd?.get(PDFName.of('AA'))).toBeInstanceOf(PDFNumber);
    const triggers = oddTriggers?.lookup(PDFName.of('AA'), PDFDict);
    expect(triggers?.keys().map((key) => key.asString())).toEqual(['/E', '/X']);
    expect(triggers?.get(PDFName.of('E'))).toBeInstanceOf(PDFString);

    // The jump stays, the loop stays closed, the script next to it goes.
    const start = looping?.lookup(PDFName.of('A'), PDFDict);
    const next = start?.lookup(PDFName.of('Next'), PDFArray);
    expect(next?.size()).toBe(1);
    const middle = next?.lookup(0, PDFDict);
    expect(annotationText(middle!, 'URI')).toBe('https://example.org/loop');
    expect(middle?.lookup(PDFName.of('Next'), PDFDict)).toBe(start);

    // A link keeps its own action and loses the one it had before.
    expect(annotationText(previous?.lookup(PDFName.of('A'), PDFDict)!, 'URI')).toBe(
      'https://example.org/prev',
    );
    expect(previous?.has(PDFName.of('PA'))).toBe(false);
    const former = previousJump?.lookup(PDFName.of('PA'), PDFDict);
    expect(former?.lookup(PDFName.of('S'), PDFName).asString()).toBe('/GoTo');
    expect(former?.has(PDFName.of('Next'))).toBe(false);

    // `/A` inside an icon fit is a number pair, not an action.
    const fit = iconFit?.lookup(PDFName.of('IF'), PDFDict);
    expect(fit?.lookup(PDFName.of('A'), PDFArray).size()).toBe(2);
    expect(fit?.lookup(PDFName.of('S'), PDFName).asString()).toBe('/B');
    expect(annotationText(iconFit?.lookup(PDFName.of('A'), PDFDict)!, 'URI')).toBe(
      'https://example.org/fit',
    );

    expect(scriptActions(exported)).toEqual([]);
  });

  it('AT-X15 removes the scripts of the fields a page keeps', async () => {
    const exported = await loadDocument(await exportFirst(await documentWithFieldActions()));
    // The button stays the way the source carried it; the radio widget is
    // written anew and stands beside it on the page.
    const [button, radio] = annotations(exported, 0);
    expect(radio?.lookup(PDFName.of('Subtype'), PDFName).asString()).toBe('/Widget');
    expect(button?.lookup(PDFName.of('Subtype'), PDFName).asString()).toBe('/Widget');

    // The button loses its script and keeps the rest of its looks.
    expect(button?.has(PDFName.of('A'))).toBe(false);
    expect(button?.has(PDFName.of('AP'))).toBe(true);

    // The group is written anew: the option of the exported page stands in the
    // form of the export, without the scripts the source carried on the field
    // and on the widget of the page it does not keep.
    const group = radio?.lookup(PDFName.of('Parent'), PDFDict);
    const widgets = group?.lookup(PDFName.of('Kids'), PDFArray);
    expect(widgets?.size()).toBe(1);
    expect(group?.has(PDFName.of('AA'))).toBe(false);
    expect(radio?.has(PDFName.of('A'))).toBe(false);
    expect(scriptActions(exported)).toEqual([]);
  });

  it('Issue #60: strips percent-encoded and non-allowlisted URI schemes while keeping https/http/mailto/ftp links', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const { context } = doc;

    addLink(page, { A: address(context, 'java%73cript:app.alert(1)') });
    addLink(page, { A: address(context, 'JAVA%73CRIPT:app.alert(1)') });
    addLink(page, { A: address(context, 'java%0ascript:app.alert(1)') });
    addLink(page, { A: address(context, 'javascript%3aapp.alert(1)') });
    addLink(page, { A: address(context, 'file:///etc/passwd') });
    addLink(page, { A: address(context, 'https://example.org/invoice') });
    addLink(page, { A: address(context, 'http://example.org/public') });
    addLink(page, { A: address(context, 'mailto:billing@example.org') });
    addLink(page, { A: address(context, 'ftp://files.example.org/spec.pdf') });

    const exported = await loadDocument(await exportFirst(await doc.save()));
    const links = annotations(exported, 0);
    const [pctLower, pctUpper, pctNewline, pctColon, fileScheme, https, http, mailto, ftp] = links;

    for (const unsafe of [pctLower, pctUpper, pctNewline, pctColon, fileScheme]) {
      expect(unsafe?.has(PDFName.of('A'))).toBe(false);
    }
    expect(annotationText(https!.lookup(PDFName.of('A'), PDFDict), 'URI')).toBe('https://example.org/invoice');
    expect(annotationText(http!.lookup(PDFName.of('A'), PDFDict), 'URI')).toBe('http://example.org/public');
    expect(annotationText(mailto!.lookup(PDFName.of('A'), PDFDict), 'URI')).toBe('mailto:billing@example.org');
    expect(annotationText(ftp!.lookup(PDFName.of('A'), PDFDict), 'URI')).toBe('ftp://files.example.org/spec.pdf');
  });

  it('Issue #136: AT-X14 keeps a jump whose place is a dictionary, and the scripts hidden beside the place go', async () => {
    const doc = await PDFDocument.create();
    const [first, second] = [doc.addPage(), doc.addPage()];
    const { context } = doc;
    const toSecond = () => place(context, second.ref);

    addLink(first, { A: goTo(context, toSecond()) });
    addLink(first, { A: goTo(context, [second.ref, PDFName.of('XYZ'), PDFNumber.of(0), PDFNumber.of(700), PDFNumber.of(0)]) });
    addLink(first, { A: action(context, 'GoTo', { D: toSecond(), O: action(context, 'Launch', { F: PDFString.of('invoice.exe') }) }) });
    addLink(first, { A: action(context, 'GoTo', { D: toSecond(), O: script(context) }) });
    addLink(first, { A: action(context, 'GoTo', { D: toSecond(), JS: PDFString.of('app.alert(1)') }) });

    const source = await loadPdf(await doc.save());
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0), exportPage('a', 1)]);
    const exported = await loadDocument(bytes);
    const [asDictionary, asArray, besideLaunch, besideScript, withScript] = annotations(exported, 0);

    // Both jumps stay, and the dictionary keeps what it named: its fit and its page.
    for (const link of [asDictionary, asArray]) expect(link?.has(PDFName.of('A'))).toBe(true);
    const destination = asDictionary?.lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('D'), PDFDict)!;
    expect(destination.lookup(PDFName.of('S'), PDFName).asString()).toBe('/XYZ');
    expect(destination.get(PDFName.of('P'))).toBeInstanceOf(PDFRef);

    // A program or a script beside the place is not part of the destination: the whole action goes.
    for (const link of [besideLaunch, besideScript, withScript]) expect(link?.has(PDFName.of('A'))).toBe(false);
    expect(scriptActions(exported)).toEqual([]);
  });

  it('Issue #136: AT-X14 a program or a script written where the place of a jump stands goes with the jump', async () => {
    const doc = await PDFDocument.create();
    const [first, second] = [doc.addPage(), doc.addPage()];
    const { context } = doc;

    // What stands under `/D` is asked as a place: an action there is none, and a script beside the fit is one.
    addLink(first, { A: goTo(context, script(context)) });
    addLink(first, { A: goTo(context, action(context, 'Launch', { F: PDFString.of('invoice.exe') })) });
    addLink(first, { A: goTo(context, context.obj({ S: PDFName.of('XYZ'), P: second.ref, JS: PDFString.of('app.alert(1)') })) });
    // The place of a name is written as a dictionary that holds the array, without a fit of its own.
    addLink(first, { A: goTo(context, context.obj({ D: [second.ref, PDFName.of('Fit')] })) });

    const source = await loadPdf(await doc.save());
    const { bytes } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0), exportPage('a', 1)]);
    const exported = await loadDocument(bytes);
    const [asScript, asProgram, withScript, held] = annotations(exported, 0);

    for (const link of [asScript, asProgram, withScript]) expect(link?.has(PDFName.of('A'))).toBe(false);
    expect(held?.has(PDFName.of('A'))).toBe(true);
    expect(scriptActions(exported)).toEqual([]);
    expect(decodedFile(bytes)).not.toContain('app.alert');
  });

  it('Issue #77: strips every unsafe action subtype, not just /Launch and /JavaScript', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const { context } = doc;

    addLink(page, { A: action(context, 'SubmitForm', { F: PDFString.of('https://example.org/post') }) });
    addLink(page, { A: action(context, 'ImportData', { F: PDFString.of('data.fdf') }) });
    addLink(page, { A: action(context, 'ResetForm', { Fields: [] }) });
    addLink(page, { A: action(context, 'GoTo', { D: [page.ref, PDFName.of('Fit')] }) });
    addLink(page, { A: address(context, 'https://example.org/invoice') });

    const exported = await loadDocument(await exportFirst(await doc.save()));
    const links = annotations(exported, 0);

    // SubmitForm, ImportData, ResetForm must not travel into the export.
    const [submit, importData, reset, goto, safeUri] = links as PDFDict[];
    expect(submit!.has(PDFName.of('A'))).toBe(false);
    expect(importData!.has(PDFName.of('A'))).toBe(false);
    expect(reset!.has(PDFName.of('A'))).toBe(false);

    // GoTo and a safe URI survive.
    expect(goto!.has(PDFName.of('A'))).toBe(true);
    expect(safeUri!.has(PDFName.of('A'))).toBe(true);
    expect(scriptActions(exported)).toEqual([]);
  });
});
