/**
 * A text that is taken as an icon of its own: one with a character that is
 * not a plain letter, digit or sign, as an emoji is, and short enough to fit.
 */
export function isTextIcon(text: string): boolean {
  return text !== "" && text.length <= 16 && /[^ -~]/u.test(text);
}

/** The id of an icon of Obsidian as words: `lucide-folder-open` as `folder open` */
export function iconWords(id: string): string {
  return id.replace(/^lucide-/, "").replace(/-/g, " ");
}
