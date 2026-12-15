/**
 * The two sheets of one page of the word compare (§11, Wave P6).
 *
 * Each side draws its page with the words of the passages marked in the
 * colour of the pixel compare. A page only one side has leaves the other
 * sheet empty with a sentence, and a page that could not be drawn says so —
 * an empty place would read as a page without differences.
 */
import type { ReactElement, RefObject } from 'react';

import type { RenderedPageWordDiff } from '../pdf/compareWords';
import { useWords } from './locale';

export interface PageSheets {
  left: RenderedPageWordDiff | null;
  right: RenderedPageWordDiff | null;
}

export function TextDiffSheets({
  leftName,
  rightName,
  sheets,
  failed,
  hasLeft,
  hasRight,
  box,
}: {
  leftName: string;
  rightName: string;
  sheets: PageSheets | null;
  failed: boolean;
  hasLeft: boolean;
  hasRight: boolean;
  box: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const t = useWords();

  const pane = (
    name: string,
    has: boolean,
    side: RenderedPageWordDiff | null,
    alt: string,
  ): ReactElement => (
    <figure className="textdiff__sheet">
      <figcaption className="label">{name}</figcaption>
      {failed ? (
        <p className="textdiff__empty">{t('The page could not be drawn.')}</p>
      ) : !has ? (
        <p className="textdiff__empty">{t('This document has no such page.')}</p>
      ) : side !== null && side.dataUrl !== null ? (
        <img src={side.dataUrl} alt={alt} className="textdiff__img" />
      ) : (
        <p className="textdiff__empty">{t('Drawing the pages...')}</p>
      )}
    </figure>
  );

  return (
    <div className="textdiff__sheetgrid" ref={box}>
      {pane(leftName, hasLeft, sheets?.left ?? null, t('Base page comparison'))}
      {pane(rightName, hasRight, sheets?.right ?? null, t('Revised page comparison'))}
    </div>
  );
}
