/**
 * scripts/visual-proof/reach.mjs — the ways a hand has to reach, measured.
 *
 * A way — a button, a file to carry away — is worth what a finger finds: it
 * lies whole in the window, is a row a finger reaches, with its label on one
 * line, and nothing stands over it. Each function hands back what is wrong,
 * one line each, and nothing where all is well.
 */

/**
 * Measures the ways the way a finger finds them: each is brought into view
 * first — on a phone the row of the first screen scrolls — and then has to
 * lie whole in the window, its buttons have to be rows a finger reaches, with
 * the label on one line, and nothing may stand over them: the point in the
 * middle of a button has to be the button.
 *
 * `ways` names each way and the selector that stands for it.
 */
export async function waysWithinReach(page, place, ways) {
  const problems = [];
  for (const { name, selector } of ways) {
    const way = page.locator(selector).first();
    if ((await way.count()) === 0) {
      problems.push(`the ${place} shows no ${name}`);
      continue;
    }
    await way.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const laid = await page.evaluate(
      (target) => {
        const node = document.querySelector(target);
        const frame = node.getBoundingClientRect();
        // The lines a label takes: the tops of what it draws, each taken as the line it stands on.
        const linesOf = (label) => {
          const range = document.createRange();
          range.selectNodeContents(label);
          const tops = [...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top / 6));
          return new Set(tops).size;
        };
        return {
          left: frame.left,
          right: frame.right,
          top: frame.top,
          bottom: frame.bottom,
          cut: node.scrollWidth > node.clientWidth + 1,
          edge: window.innerWidth,
          height: window.innerHeight,
          buttons: [...node.querySelectorAll('button')].map((button) => {
            const box = button.getBoundingClientRect();
            const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
            return {
              width: box.width,
              height: box.height,
              lines: linesOf(button),
              whole: box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight,
              reached: hit === button || button.contains(hit),
            };
          }),
        };
      },
      selector,
    );
    if (laid.left < 0 || laid.right > laid.edge) {
      problems.push(
        `the ${name} runs from ${Math.round(laid.left)} to ${Math.round(laid.right)} px in a window of ${laid.edge} px`,
      );
    }
    if (laid.top < 0 || laid.bottom > laid.height) {
      problems.push(
        `the ${name} stands from y ${Math.round(laid.top)} to ${Math.round(laid.bottom)} px in a window of ` +
          `${laid.height} px`,
      );
    }
    if (laid.cut) problems.push(`the ${name} is cut`);
    for (const button of laid.buttons) {
      const size = `${Math.round(button.width)} x ${Math.round(button.height)} px`;
      if (button.lines > 1) problems.push(`the label of a button of the ${name} breaks into ${button.lines} lines`);
      if (button.width < 43.5 || button.height < 43.5) problems.push(`a button of the ${name} is ${size}`);
      else if (!button.whole) problems.push(`a button of the ${name} lies not whole in the window`);
      else if (!button.reached) problems.push(`a button of the ${name} is covered`);
    }
  }
  return problems;
}

/**
 * What a notice stands over, though it may not: one line for each button of
 * the zones whose box the box of the notice touches. The point in the middle
 * of a button says nothing about a button that lies half under the notice —
 * a swatch of the inspector was, and the middle of it was free.
 *
 * `zones` names each zone and the selector that stands for it.
 */
export async function noticeCovers(page, selector, zones) {
  return page.evaluate(
    ({ target, zones }) => {
      const notice = document.querySelector(target);
      if (!notice) return zones.map(({ name }) => `the page shows no notice over the ${name}`);
      const over = notice.getBoundingClientRect();
      const touches = (box) =>
        box.left < over.right && box.right > over.left && box.top < over.bottom && box.bottom > over.top;
      return zones.flatMap(({ name, selector }) => {
        const zone = document.querySelector(selector);
        if (!zone) return [`the page shows no ${name}`];
        return [...zone.querySelectorAll('button')]
          .filter((button) => touches(button.getBoundingClientRect()))
          .map((button) => `the notice covers "${button.getAttribute('aria-label') ?? button.innerText}" of the ${name}`);
      });
    },
    { target: selector, zones },
  );
}
