/**
 * The types of the script that puts the pages of the wiki into the wiki
 * repository of the project.
 *
 * The script runs under plain Node, so it is JavaScript. The suite proves
 * what it writes, and TypeScript needs to know what it offers. The modules
 * under `wiki-publish/` speak through the entry, and so do their types here.
 */

/** The addresses of the wiki of a repository. */
export interface WikiAddresses {
  /** The git repository of the wiki: `<repository>.wiki.git`. */
  git: string;
  /** The form of the web interface that writes the first page. */
  bootstrap: string;
  /** The home of the wiki. */
  home: string;
}

/** A link of a page that leads back into the code repository. */
export interface WikiLinkFinding {
  /** The page the link stands on, by its file name. */
  page: string;
  /** The line the link stands on, counted from one. */
  line: number;
  /** The target as it stands in the page. */
  target: string;
  /** What is wrong with the target. */
  problem: string;
}

/** The pages a run added, changed and removed. */
export interface WikiPagesChanged {
  added: string[];
  changed: string[];
  removed: string[];
  ledgerChanged?: boolean;
}

/** What a run of the publisher ended with. */
export type WikiPublishResult =
  | ({ status: 'pushed' | 'current' | 'outdated' } & WikiPagesChanged)
  | ({ status: 'auth'; message: string } & WikiAddresses)
  | { status: 'failed'; message: string; hint?: string }
  | { status: 'failed'; findings: WikiLinkFinding[] }
  | ({ status: 'bootstrap' } & WikiAddresses & { firstPage: string | null });

/** The addresses of the wiki of a repository. */
export declare function wikiAddresses(repository: string): WikiAddresses;

/** The links of the pages that lead back into the code repository. */
export declare function wikiLinkFindings(pages: ReadonlyMap<string, string>): WikiLinkFinding[];

/** The pages of the wiki a directory carries, by file name, their lines ended with a line feed. */
export declare function readWikiPages(directory: string): Map<string, string>;

/** The pages the publisher wrote into a wiki before, as the wiki remembers them. */
export declare function managedPages(clone: string): Set<string>;

/**
 * Writes the pages into a clone of the wiki repository and commits what
 * changed; a clone that carries every page already is `current`, and a run
 * that only looks is `outdated` and writes nothing.
 */
export declare function mirrorWikiPages(
  clone: string,
  pages: ReadonlyMap<string, string>,
  options?: { dryRun?: boolean },
): ({ status: 'current' | 'pushed' | 'outdated' } & WikiPagesChanged) | { status: 'failed'; message: string };

/** The command that opens an address in the browser of the machine. */
export declare function browserCommand(
  url: string,
  platform: string,
): { command: string; args: string[]; env?: Record<string, string> };

/** A command that puts a file on the clipboard; one that stays alive serves the clipboard. */
export interface ClipboardCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
  serves: boolean;
}

/**
 * Whether the wiki repository of a repository stands, as git says of it:
 * `stands`, `absent` — GitHub has not made it yet — `auth` when the remote
 * challenged for credentials, or `failed` for a reason of its own.
 */
export type WikiState =
  | { state: 'stands' }
  | { state: 'absent' }
  | { state: 'auth'; message: string }
  | { state: 'failed'; message: string };

/** What the wait for the first page ended with; `looks` counts the looks whether the page stands. */
export type WikiWaitResult =
  | { status: 'ready' | 'timeout'; looks: number }
  | { status: 'auth'; message: string }
  | { status: 'failed'; message: string };

/** How long a run waits for the first page when the line of the command says nothing. */
export declare const WAIT_SECONDS: number;

/** A span of seconds the way a person reads a clock: ten minutes are `10:00`. */
export declare function clock(seconds: number): string;

/** Opens an address in the browser of the machine; a browser that does not open is no failure. */
export declare function openInBrowser(
  url: string,
  options?: { platform?: string; env?: NodeJS.ProcessEnv },
): boolean;

/**
 * The commands that put the page on the clipboard of a platform, in the order
 * they are asked. Only the tool of Windows reads `file`; the others take the
 * page from their input.
 */
export declare function clipboardCommands(platform: string, file: string | null): ClipboardCommand[];

/**
 * Puts a text on the clipboard of the machine and says whether a tool took
 * it. `patience` is how long a tool may take to step aside, in milliseconds.
 */
export declare function copyToClipboard(
  text: string,
  options?: { platform?: string; env?: NodeJS.ProcessEnv; patience?: number },
): Promise<'copied' | 'none'>;

/** Whether the wiki repository of a repository stands, as git says of it. */
export declare function wikiState(gitRepository: string): WikiState;

/**
 * Looks whether the wiki repository stands until it does or `seconds` are
 * over; `probe` is the look and `onWait` hears of every look that found
 * nothing.
 */
export declare function waitForWiki(
  gitRepository: string,
  options?: {
    seconds?: number;
    interval?: number;
    probe?: (gitRepository: string) => WikiState;
    onWait?: (moment: { looks: number; waited: number; seconds: number }) => void;
  },
): Promise<WikiWaitResult>;

/**
 * Puts the pages into the wiki repository of the repository named. A run
 * starts from the wiki as it stands; its push is never forced.
 */
export declare function publishWiki(options: {
  repository: string;
  pages: ReadonlyMap<string, string>;
  dryRun?: boolean;
}): WikiPublishResult;
