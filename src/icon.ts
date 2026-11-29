import { setIcon } from "obsidian";
import { isTextIcon } from "./names.ts";

/**
 * Puts an icon into an element: the icon that Obsidian has by that id or,
 * for a few characters such as an emoji, the characters themselves. Gives
 * false, and leaves the element empty, for an id that this Obsidian has no
 * icon for, such as one from a newer version or from a plugin that is gone.
 */
export function renderIcon(el: HTMLElement, icon: string): boolean {
  el.empty();
  setIcon(el, icon);
  if (el.childElementCount > 0) {
    return true;
  }
  if (isTextIcon(icon)) {
    el.createSpan({ cls: "another-iconize-text", text: icon });
    return true;
  }
  return false;
}
