/**
 * Keep a typed number clean whatever the keyboard does. Some Android
 * keyboards (Samsung's, others with "auto space after punctuation") insert a
 * space after "." even on a decimal pad, so "70." became "70. ". Keeps
 * digits and one decimal point; a comma counts as the point.
 */
export function cleanDecimalInput(text: string): string {
  let out = '';
  let seenPoint = false;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if ((ch === '.' || ch === ',') && !seenPoint) {
      seenPoint = true;
      out += '.';
    }
  }
  return out;
}
