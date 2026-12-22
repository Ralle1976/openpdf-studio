/**
 * scripts/visual-proof/status-room.mjs — the room of the status bar.
 *
 * The bar names the document, the keeping, the tool that is armed, the
 * progress of an export and the measure strip, and its room is the window. A
 * bar too narrow for all of it used to let its last reading run past the
 * padding and over the edge of the window. Since, the readings give way in a
 * fixed order, measured in the page (`src/ui/useStatusBarYield.ts`): this
 * module reads what the bar shows and where it lies, and says what is wrong.
 */

/** The order in which the readings give way, first to last. */
export const YIELD_ORDER = ['hint', 'privacy', 'spread', 'geometry', 'weight', 'zoom', 'kept'];

/**
 * What the bar shows and where it lies, read in the page.
 *
 * A reading that is not in the page is `null`; one that is hidden, by the
 * attribute of the yield or by the rule of a narrow screen, is `{ hidden }`.
 * The text of the strip is read from what is shown: a part that gave way
 * leaves no dot behind.
 */
export const BAR = () => {
  const bar = document.querySelector('.status');
  if (!bar) throw new Error('The page shows no status bar.');
  const style = getComputedStyle(bar);
  const box = (selector) => {
    const node = bar.querySelector(selector);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    // A part of a reading that is hidden — the strip under a warning — is
    // not hidden by a rule of its own; it simply has no box.
    if (getComputedStyle(node).display === 'none' || (rect.width === 0 && rect.height === 0)) {
      return { hidden: true };
    }
    return { l: rect.left, r: rect.right, t: rect.top, b: rect.bottom, w: rect.width, h: rect.height };
  };
  const strip = bar.querySelector('.status__measure');
  const text = document.createRange();
  let cut = null;
  let words = '';
  if (strip && getComputedStyle(strip).display !== 'none') {
    text.selectNodeContents(strip);
    cut = text.getBoundingClientRect().width - strip.getBoundingClientRect().width;
    for (const part of strip.children) {
      if (getComputedStyle(part).display !== 'none') words += part.textContent;
    }
  }
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    bar: box('.status') ?? {
      l: bar.getBoundingClientRect().left,
      r: bar.getBoundingClientRect().right,
      t: bar.getBoundingClientRect().top,
      b: bar.getBoundingClientRect().bottom,
    },
    padLeft: Number.parseFloat(style.paddingLeft),
    padRight: Number.parseFloat(style.paddingRight),
    document: box('.status__document'),
    privacy: box('.status__privacy'),
    kept: box('.status__kept'),
    warning: box('.status__warning'),
    hint: box('.status__hint'),
    export: box('.status__export'),
    cancel: box('.status__export .btn'),
    strip: box('.status__measure'),
    spread: box('.status__spread'),
    geometry: box('.status__geometry'),
    weight: box('.status__weight'),
    zoom: box('.status__zoom'),
    stripWords: words,
    stripCut: cut,
    link: box('.status__link'),
  };
};

/** The readings that give way and are in the page, in their order. */
function yieldings(bar) {
  return YIELD_ORDER.filter((name) => bar[name] !== null);
}

/**
 * What is wrong with the bar, one line each, and nothing where all is well.
 *
 * Nothing shown lies outside the padding of the bar. The strip lies whole:
 * outside the stacked layout it never shrinks, and in the states the proof
 * opens the readings give way before it does. And the readings that gave way
 * are the first of their order: once a reading stands, no reading after it is
 * hidden — by the attribute of the yield or by the rule of a narrow screen.
 */
export function barProblems(bar) {
  const problems = [];
  const shown = Object.entries(bar).filter(
    ([, value]) => value && typeof value === 'object' && !('hidden' in value),
  );
  for (const [name, box] of shown) {
    if (name === 'bar') continue;
    if (
      box.l < bar.bar.l + bar.padLeft - 0.5 ||
      box.r > bar.bar.r - bar.padRight + 0.5 ||
      box.t < bar.bar.t - 0.5 ||
      box.b > bar.bar.b + 0.5
    ) {
      problems.push(
        `the ${name} lies at ${Math.round(box.l)}–${Math.round(box.r)} px and ${Math.round(box.t)}–${Math.round(box.b)} px, ` +
          `outside the bar's room of ${Math.round(bar.bar.l + bar.padLeft)}–${Math.round(bar.bar.r - bar.padRight)} px ` +
          `and ${Math.round(bar.bar.t)}–${Math.round(bar.bar.b)} px`,
      );
    }
  }
  const order = yieldings(bar);
  const firstShown = order.findIndex((name) => !bar[name].hidden);
  const hiddenAfter = order.slice(firstShown + 1).filter((name) => bar[name].hidden);
  if (firstShown > -1 && hiddenAfter.length > 0) {
    problems.push(`${hiddenAfter.join(', ')} gave way while ${order[firstShown]} stands`);
  }
  return problems;
}

/**
 * Whether a pointer at the middle of the cancel button reaches the button
 * itself, and the target of the button is the height of the bar: the button
 * is the way out of a file that is being written, and it has to be reached
 * where it stands, without scrolling for it.
 */
export const CANCEL_REACHED = () => {
  const button = document.querySelector('.status__export .btn');
  if (!button) return 'the bar shows no button to cancel the export';
  const rect = button.getBoundingClientRect();
  const x = Math.min(Math.max(rect.left + rect.width / 2, 1), window.innerWidth - 1);
  const y = Math.min(Math.max(rect.top + rect.height / 2, 1), window.innerHeight - 1);
  const hit = document.elementFromPoint(x, y);
  if (hit !== button) return `a pointer at the middle of the button reaches ${hit?.className ?? 'nothing'}`;
  const target = getComputedStyle(button, '::after');
  const reach = rect.height - Number.parseFloat(target.top) - Number.parseFloat(target.bottom);
  const bar = document.querySelector('.status').getBoundingClientRect().height;
  if (target.position !== 'absolute' || reach < bar - 0.5) {
    return `the target of the button is ${reach} px high, the bar ${bar} px`;
  }
  return '';
};
