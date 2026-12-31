/**
 * The first page of the wiki in one run.
 *
 * GitHub makes the wiki repository with the first page, and only a person who
 * is signed in writes it in the web interface. The run does everything beside
 * it: it puts the page on the clipboard, opens the form, and looks again until
 * GitHub has made the repository. The publisher of the entry goes on from
 * there by itself.
 */
import { setTimeout as sleep } from 'node:timers/promises';

import { copyToClipboard, openInBrowser } from './desktop.mjs';
import { wikiState } from './repository.mjs';

/** How long a run waits for the page when the line of the command says nothing. */
export const WAIT_SECONDS = 600;

/** The longest a line of the command may ask a run to wait: an hour, and not until the machine dies. */
export const WAIT_MAX_SECONDS = 3600;

/** How much time goes by between two looks whether the page stands. */
const LOOK_EVERY_SECONDS = 5;

/** A span of seconds the way a person reads a clock: ten minutes are `10:00`. */
export function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Looks whether the wiki repository stands until it does or the time is over.
 *
 * A look that fails for another reason ends the wait at once: a host that
 * cannot be reached does not come back by looking again. `onWait` hears of
 * every look that found nothing, with how often the run looked and how long
 * it waited by then.
 */
export async function waitForWiki(gitRepository, options = {}) {
  const seconds = options.seconds ?? WAIT_SECONDS;
  const interval = options.interval ?? LOOK_EVERY_SECONDS;
  const probe = options.probe ?? wikiState;
  const onWait = options.onWait ?? (() => {});
  // The clock of the wait stands still while the machine sleeps, so a person who closes the lid keeps the wait.
  const start = performance.now();
  const end = start + seconds * 1000;
  for (let looks = 1; ; looks++) {
    const state = await probe(gitRepository);
    if (state.state === 'stands') return { status: 'ready', looks };
    if (state.state === 'failed') return { status: 'failed', message: state.message };
    const rest = end - performance.now();
    if (rest <= 0) return { status: 'timeout', looks };
    onWait({ looks, waited: (performance.now() - start) / 1000, seconds });
    await sleep(Math.min(interval * 1000, rest));
  }
}

/**
 * Hands the first page to a person and waits for it: the page goes onto the
 * clipboard, the form opens in the browser, and the run waits up to `seconds`.
 * Says what it does through `say` and ends with what the wait ended with.
 */
export async function firstPageRun(addresses, { title, page, text, seconds = WAIT_SECONDS, say = () => {} } = {}) {
  const copied = await copyToClipboard(text);
  say(
    copied === 'copied'
      ? 'The first page stands on the clipboard.'
      : `No tool of this machine took the page onto the clipboard: copy docs/wiki/${page} by hand.`,
  );
  say(
    openInBrowser(addresses.bootstrap)
      ? 'The browser opened the form of the first page.'
      : 'The browser did not open; the address stands above.',
  );
  say(`  Title it ${title}, paste the page into it and save it.`);
  say(`This run waits up to ${clock(seconds)} for the page and goes on by itself when it stands; Ctrl+C ends it.`);
  return waitForWiki(addresses.git, {
    seconds,
    onWait: ({ looks, waited }) => {
      // A run that says nothing for minutes looks hung; every fourth look is a heartbeat.
      if (looks % 4 === 0) say(`  still waiting — ${clock(waited)} of ${clock(seconds)}`);
    },
  });
}
