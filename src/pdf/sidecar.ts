/**
 * The markup sidecar (§4.11).
 *
 * The sidecar is a JSON file next to the export that carries the markups of
 * the document. It keeps the annotations readable for tools that do not read
 * PDF annotations.
 */
import type { Markup } from '../core/types';

export interface SidecarPage {
  /** 1-based page number. */
  page: number;
  markups: Markup[];
}

export interface Sidecar {
  /** Name of the document the markups belong to. */
  document: string;
  /** Version of the sidecar format. */
  version: 1;
  pages: SidecarPage[];
}

/**
 * Builds the sidecar of a document.
 */
export function buildSidecar(document: string, pages: SidecarPage[]): Sidecar {
  return { document, version: 1, pages };
}

/**
 * The sidecar as it is written to disk.
 */
export function serializeSidecar(sidecar: Sidecar): string {
  return JSON.stringify(sidecar, null, 2);
}
