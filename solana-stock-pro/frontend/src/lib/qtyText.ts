/** "1 Caja de 30 ud": a number stays with the word after it, so a line never ends on "30" or starts with "ud". */
export function keepQtyTogether(text: string): string {
  return text.replace(/(\d(?:[\d.,]*\d)?) (?=\S)/g, '$1\u00a0');
}
