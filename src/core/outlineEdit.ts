/**
 * Immutable bookmark / outline tree editing operations (Wave P4).
 */
import { uid } from './ids';
import { MAX_OUTLINE_DEPTH } from './outline';
import type { OutlineEntry } from './outline';

function cloneOutline(entries: readonly OutlineEntry[]): OutlineEntry[] {
  return entries.map((entry) => ({
    ...entry,
    children: cloneOutline(entry.children),
  }));
}

/**
 * Inserts a new bookmark pointing to `pageIndex` after `afterId` (if found) or at root end.
 */
export function addOutlineEntry(
  entries: readonly OutlineEntry[],
  title: string,
  pageIndex: number,
  afterId?: string | null,
): { entries: OutlineEntry[]; created: OutlineEntry } {
  const created: OutlineEntry = {
    id: uid('outline'),
    title: title.trim() || `Page ${pageIndex + 1}`,
    pageIndex: Math.max(0, pageIndex),
    children: [],
  };
  const next = cloneOutline(entries);
  if (afterId && insertAfter(next, afterId, created)) {
    return { entries: next, created };
  }
  next.push(created);
  return { entries: next, created };
}

function insertAfter(list: OutlineEntry[], afterId: string, node: OutlineEntry): boolean {
  const idx = list.findIndex((entry) => entry.id === afterId);
  if (idx !== -1) {
    list.splice(idx + 1, 0, node);
    return true;
  }
  return list.some((entry) => insertAfter(entry.children, afterId, node));
}

/**
 * Renames the matching bookmark in the tree.
 */
export function renameOutlineEntry(
  entries: readonly OutlineEntry[],
  id: string,
  title: string,
): OutlineEntry[] {
  const cleaned = title.trim();
  if (!cleaned) return [...entries];
  return entries.map((entry) => ({
    ...entry,
    title: entry.id === id ? cleaned : entry.title,
    children: renameOutlineEntry(entry.children, id, cleaned),
  }));
}

/**
 * Deletes a bookmark (and its nested children) by id.
 */
export function deleteOutlineEntry(
  entries: readonly OutlineEntry[],
  id: string,
): OutlineEntry[] {
  return entries
    .filter((entry) => entry.id !== id)
    .map((entry) => ({
      ...entry,
      children: deleteOutlineEntry(entry.children, id),
    }));
}

/**
 * Moves a bookmark up or down among its siblings.
 */
export function moveOutlineEntry(
  entries: readonly OutlineEntry[],
  id: string,
  direction: 'up' | 'down',
): OutlineEntry[] {
  const next = cloneOutline(entries);
  moveInList(next, id, direction);
  return next;
}

function moveInList(list: OutlineEntry[], id: string, direction: 'up' | 'down'): boolean {
  const index = list.findIndex((entry) => entry.id === id);
  if (index !== -1) {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= list.length) return true;
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item!);
    return true;
  }
  return list.some((entry) => moveInList(entry.children, id, direction));
}

/**
 * Nests a bookmark as the last child of its immediately preceding sibling.
 */
export function indentOutlineEntry(
  entries: readonly OutlineEntry[],
  id: string,
): OutlineEntry[] {
  const next = cloneOutline(entries);
  indentInList(next, id);
  return next;
}

function subtreeHeight(entry: OutlineEntry): number {
  if (entry.children.length === 0) return 0;
  let deepest = 0;
  for (const child of entry.children) {
    const h = 1 + subtreeHeight(child);
    if (h > deepest) deepest = h;
  }
  return deepest;
}

function indentInList(list: OutlineEntry[], id: string, depth = 0): boolean {
  const index = list.findIndex((entry) => entry.id === id);
  if (index !== -1) {
    if (index === 0) return true;
    const item = list[index]!;
    if (depth + 1 + subtreeHeight(item) > MAX_OUTLINE_DEPTH) return true;
    const prev = list[index - 1]!;
    list.splice(index, 1);
    prev.children.push(item);
    return true;
  }
  return list.some((entry) => indentInList(entry.children, id, depth + 1));
}

/**
 * Promotes a nested bookmark one level up so it stands immediately after its parent.
 */
export function outdentOutlineEntry(
  entries: readonly OutlineEntry[],
  id: string,
): OutlineEntry[] {
  const next = cloneOutline(entries);
  outdentInList(next, id);
  return next;
}

function outdentInList(list: OutlineEntry[], id: string): boolean {
  for (let i = 0; i < list.length; i += 1) {
    const parent = list[i]!;
    const childIndex = parent.children.findIndex((child) => child.id === id);
    if (childIndex !== -1) {
      const [item] = parent.children.splice(childIndex, 1);
      list.splice(i + 1, 0, item!);
      return true;
    }
    if (outdentInList(parent.children, id)) return true;
  }
  return false;
}
