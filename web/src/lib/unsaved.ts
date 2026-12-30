/** What to ask before leaving an editor with unsaved changes; null when nothing would be lost. */
let question: string | null = null;

export function setUnsaved(ask: string | null): void {
  question = ask;
}

/** True when it is fine to leave this page: nothing unsaved, or the person said so. */
export function okToLeave(): boolean {
  return question === null || window.confirm(question);
}
