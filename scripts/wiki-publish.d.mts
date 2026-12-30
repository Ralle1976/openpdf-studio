/**
 * The types of the script that puts the pages of the wiki into the wiki
 * repository of the project.
 *
 * The script runs under plain Node, so it is JavaScript. The suite proves
 * what it writes, and TypeScript needs to know what it offers.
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
}

/** What a run of the publisher ended with. */
export type WikiPublishResult =
  | ({ status: 'pushed' | 'current' | 'outdated' } & WikiPagesChanged)
  | { status: 'failed'; message: string; hint?: string }
  | { status: 'failed'; findings: WikiLinkFinding[] }
  | ({ status: 'bootstrap' } & WikiAddresses & { firstPage: string | null });

/** The addresses of the wiki of a repository. */
export declare function wikiAddresses(repository: string): WikiAddresses;

/** A URL a browser may open: only https, never a shell fragment — or nothing. */
export declare function validHttpsUrl(url: string): string | null;

/** A git address the publisher may talk to: HTTPS or SSH, never an option. */
export declare function isSafeGitAddress(address: string): boolean;

/** The real address of a link, unwrapped from an HTML anchor or an angle autolink. */
export declare function linkTarget(text: string): string;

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
): { command: string; args: string[] };

/**
 * Puts the pages into the wiki repository of the repository named. A run
 * starts from the wiki as it stands; its push is never forced.
 */
export declare function publishWiki(options: {
  repository: string;
  pages: ReadonlyMap<string, string>;
  dryRun?: boolean;
}): WikiPublishResult;
