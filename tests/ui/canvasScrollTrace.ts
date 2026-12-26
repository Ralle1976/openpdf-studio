/**
 * jsdom lays nothing out and scrolls nothing.
 *
 * The slots of the canvas lie a page of `PAGE` px apart in this double, and
 * the scroll of the port names the page it was sent to: so a proof reads which
 * page the canvas was sent to.
 */
const PAGE = 10_000;

/** Where the double writes the positions into. */
let trace: number[] = [];

let installed = false;

function install(): void {
  const prototype = Element.prototype;
  const rectOf = prototype.getBoundingClientRect;
  prototype.getBoundingClientRect = function (this: Element) {
    const box = rectOf.call(this);
    const position = this.classList.contains('canvas__slot') ? this.getAttribute('data-position') : null;
    if (position === null) return box;
    // The first page stands a page below the top: the top itself is 0.
    return new DOMRect(box.left, (Number(position) + 1) * PAGE, box.width, box.height);
  };
  prototype.scrollTo = function (this: Element, arg?: ScrollToOptions | number) {
    if (!this.classList.contains('canvas')) return;
    const top = typeof arg === 'object' ? arg?.top : arg;
    if (top !== undefined) trace.push(top === 0 ? 0 : top / PAGE - 1);
  };
}

/** Reads the positions the canvas is sent to from now on; the double is installed once. */
export function traceCanvasScrolls(into: number[] = []): number[] {
  trace = into;
  if (!installed) {
    installed = true;
    install();
  }
  return into;
}
