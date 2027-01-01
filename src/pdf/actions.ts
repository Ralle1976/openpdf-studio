/**
 * Actions a page brings along from another file.
 *
 * A page can do things when it is opened, when the cursor crosses an
 * annotation, when a link is clicked: start a program, run a script. The
 * workbench writes none of these, but a page taken out of a document carries
 * every one it had. They are removed here from the copy the export works on.
 * The document the user has open is not touched.
 *
 * What stays is what a link is for: opening an address, jumping to a page.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFRef, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFObject, PDFPageLeaf } from '@cantoo/pdf-lib';

import { walk } from './walk';

/** Address schemes a reader may safely open as a link target. */
const ALLOWED_URI_SCHEMES: ReadonlySet<string> = new Set(['http', 'https', 'mailto', 'ftp']);

/**
 * The entries that hold one action or a list of actions. `Next` is what a
 * jump leads on to: following it step by step cleans a whole chain, and a
 * chain that loops back ends where it started, because each dictionary is
 * handled once.
 */
const ACTION_ENTRIES: readonly PDFName[] = [
  PDFName.of('A'),
  PDFName.of('PA'),
  PDFName.of('Next'),
];

const ADDITIONAL_ACTIONS = PDFName.of('AA');
const SCRIPT = PDFName.of('JS');
const SUBTYPE = PDFName.of('S');
const URI = PDFName.of('URI');

/**
 * Removes the unsafe actions of a page and of everything the page refers to.
 *
 * The walk does not stop at the annotations of the page. A field whose
 * widgets lie on several pages is copied as a whole, so one widget leads to
 * the field, the field to the other widgets - and those to scripts on pages
 * that are not exported. Every dictionary is looked at, and each once.
 */
export function removeUnsafeActions(context: PDFContext, page: PDFPageLeaf): void {
  walk(context, page, (object) => {
    if (object instanceof PDFDict) cleanActions(context, object);
  });
}

/** Removes the unsafe actions a dictionary holds, and the entries left empty. */
function cleanActions(context: PDFContext, dict: PDFDict): void {
  const triggers = resolve(context, dict.get(ADDITIONAL_ACTIONS));
  if (triggers instanceof PDFDict) {
    for (const key of triggers.keys()) {
      dropUnsafe(context, triggers, key);
    }
    // A page or a field without a trigger left is left without the entry.
    if (triggers.keys().length === 0) dict.delete(ADDITIONAL_ACTIONS);
  }
  for (const key of ACTION_ENTRIES) {
    dropUnsafe(context, dict, key);
  }
}

/**
 * Removes the action an entry holds when it is unsafe; the entry goes when
 * nothing is left of it. A value that is no action at all is left alone.
 */
function dropUnsafe(context: PDFContext, holder: PDFDict, key: PDFName): void {
  const value = resolve(context, holder.get(key));
  if (value instanceof PDFDict) {
    if (isUnsafe(context, value)) holder.delete(key);
    return;
  }
  if (!(value instanceof PDFArray)) return;

  for (let index = value.size() - 1; index >= 0; index -= 1) {
    const entry = resolve(context, value.get(index));
    if (entry instanceof PDFDict && isUnsafe(context, entry)) value.remove(index);
  }
  if (value.size() === 0) holder.delete(key);
}

/**
 * Whether an action starts a program or runs a script.
 *
 * Its type says so, or it carries a script whatever its type says, or the
 * address it opens is one a reader runs as code.
 */
function isUnsafe(context: PDFContext, action: PDFDict): boolean {
  if (isScriptAction(context, action)) return true;
  return carriesScript(context, action);
}

/**
 * Whether an action starts a program or runs a script.
 *
 * Only a jump within the document (`/GoTo`) and a link to an allowlisted
 * address (`/URI`) survive the export. Every other subtype — `/Launch`,
 * `/JavaScript`, `/SubmitForm`, `/ImportData`, `/ResetForm`, `/Sound`,
 * `/Movie`, `/Rendition`, `/Named` and anything without a recognised type —
 * is unsafe and is stripped.
 */
function isScriptAction(context: PDFContext, action: PDFDict): boolean {
  if (action.has(SCRIPT)) return true;

  const subtype = resolve(context, action.get(SUBTYPE));
  if (!(subtype instanceof PDFName)) return true;
  const name = subtype.asString();
  if (name === '/GoTo') return false;
  if (name !== '/URI') return true;

  const address = resolve(context, action.get(URI));
  return address instanceof PDFString || address instanceof PDFHexString
    ? isScriptAddress(address.decodeText())
    : true;
}

/**
 * Whether a dictionary holds a script behind one of its entries.
 *
 * A trigger-style entry - the `/O` of a former action - holds an action of
 * its own, and the script behind it goes with it. The chain of a jump is
 * left out: it is followed on its own, and a jump that ends in a script is
 * safe until the step behind it is reached. The destination of a jump is
 * asked as a destination: written as a dictionary, its `/S` names a fit and
 * not an action.
 */
function carriesScript(context: PDFContext, action: PDFDict): boolean {
  const subtype = resolve(context, action.get(SUBTYPE));
  const destination = subtype instanceof PDFName && subtype.asString() === '/GoTo' ? '/D' : null;
  for (const key of action.keys()) {
    const name = key.asString();
    if (name === '/Next') continue;
    const entry = resolve(context, action.get(key));
    if (!(entry instanceof PDFDict)) continue;
    if (name === destination ? !isDestination(context, entry) : isScriptAction(context, entry)) return true;
  }
  return false;
}

/** The ways a destination shows its page, as its `/S` names them. */
const FITS: ReadonlySet<string> = new Set(['/XYZ', '/Fit', '/FitH', '/FitV', '/FitR', '/FitB', '/FitBH', '/FitBV']);

/**
 * Whether a dictionary where the destination of a jump stands is one: it
 * carries no script, and what it names under `/S` - when it names anything -
 * is a fit. An action written there is no place to jump to, and goes with
 * the jump.
 */
function isDestination(context: PDFContext, destination: PDFDict): boolean {
  if (destination.has(SCRIPT)) return false;
  const fit = resolve(context, destination.get(SUBTYPE));
  return fit === undefined || (fit instanceof PDFName && FITS.has(fit.asString()));
}

/**
 * Whether an address carries an unsafe or disguised scheme.
 *
 * Readers ignore spaces, control characters and case inside a scheme, and some
 * decode percent escapes before dispatching. Only explicit safe schemes
 * (`http`, `https`, `mailto`, `ftp`) are allowed through — any percent-encoded,
 * malformed, script or unknown scheme is dropped.
 */
function isScriptAddress(address: string): boolean {
  const compact = address.replace(/[\s\u0000-\u001f\u007f]/g, '');
  const colon = compact.indexOf(':');
  if (colon <= 0) return true;
  const rawScheme = compact.slice(0, colon);
  if (rawScheme.includes('%')) return true;
  const scheme = rawScheme.toLowerCase();
  return !ALLOWED_URI_SCHEMES.has(scheme);
}

function resolve(context: PDFContext, object: PDFObject | undefined): PDFObject | undefined {
  return object instanceof PDFRef ? context.lookup(object) : object;
}
