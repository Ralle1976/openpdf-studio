/**
 * The questions a way out asks before work is lost (§4.19, §4.20). The browser
 * draws the box they stand in, so nothing of the workbench lays them out: they
 * are sentences, and each names what it would take.
 */

/** `waiting` names the files whose kept work still waits for a password: that work stands nowhere else, so it is named. */
function ofTheWaitingWork(waiting: readonly string[]): string {
  return waiting.length > 0 ? ` The work kept on ${waiting.join(', ')} goes with it.` : '';
}

export function closeQuestion(name: string): string {
  return `Close ${name}? The unsaved changes are lost, and so is the copy kept in this browser.`;
}

export function switchQuestion(waiting: readonly string[]): string {
  return `Turn the keeping off? The copy and saved signatures kept in this browser are discarded, and a reload or a closed tab loses the unsaved work from now on.${ofTheWaitingWork(waiting)}`;
}

export function clearQuestion(waiting: readonly string[]): string {
  return `Close every document and throw away what is kept in this browser, including saved signatures? The unsaved changes are lost.${ofTheWaitingWork(waiting)}`;
}

export function throwAwayQuestion(names: string): string {
  return `Throw away the work kept on ${names}? It is lost.`;
}
