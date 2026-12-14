/**
 * Identifiers for the objects a session creates.
 *
 * They only have to be unique inside one session, so a counter is enough when
 * the platform offers no random source.
 */
let counter = 0;

export function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
}
