import { type App, type TAbstractFile, TFolder, type View } from "obsidian";
import { renderIcon } from "./icon.ts";

/** The class of the element that holds the icon of an item */
const ICON_CLASS = "another-iconize-icon";

/**
 * What a file explorer keeps for each file and folder that it shows: the
 * line of the item, and in it the name. The file explorer makes one for
 * every file and folder of the vault when it opens, and keeps it until the
 * file or folder is gone; a renamed one keeps its own.
 *
 * Obsidian does not give this to plugins as part of its API, so whatever
 * is found is checked before it is used, and a file explorer without it is
 * left alone.
 */
interface Item {
  file: TAbstractFile;
  selfEl: HTMLElement;
  innerEl: HTMLElement;
}

function isElement(value: unknown): value is HTMLElement {
  return typeof value === "object" && value !== null && "insertBefore" in value && "classList" in value;
}

function isItem(value: unknown): value is Item {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const item = value as Partial<Record<keyof Item, unknown>>;
  return typeof item.file === "object" && item.file !== null && isElement(item.selfEl) && isElement(item.innerEl);
}

function itemsOf(view: View): Item[] {
  const items = (view as View & { fileItems?: unknown }).fileItems;
  if (typeof items !== "object" || items === null) {
    return [];
  }
  return Object.values(items).filter(isItem);
}

function iconElOf(item: Item): HTMLElement | null {
  return item.selfEl.querySelector<HTMLElement>(`:scope > .${ICON_CLASS}`);
}

/** The icons before the names of files and folders in every file explorer */
export class ExplorerIcons {
  private readonly app: App;
  private readonly iconOf: (file: TAbstractFile) => string | null;

  constructor(app: App, iconOf: (file: TAbstractFile) => string | null) {
    this.app = app;
    this.iconOf = iconOf;
  }

  private items(): Item[] {
    return this.app.workspace.getLeavesOfType("file-explorer").flatMap((leaf) => itemsOf(leaf.view));
  }

  /** Gives every item the icon it should have, and takes away the icons that items should not have */
  drawAll(): void {
    for (const item of this.items()) {
      const icon = item.file instanceof TFolder && item.file.isRoot() ? null : this.iconOf(item.file);
      let el = iconElOf(item);
      if (icon === null) {
        el?.remove();
        continue;
      }
      if (el?.getAttribute("data-icon") === icon) {
        continue;
      }
      if (el === null) {
        el = item.selfEl.createDiv({ cls: ICON_CLASS });
        item.selfEl.insertBefore(el, item.innerEl);
      }
      // An icon that this Obsidian does not have leaves the element empty, which then takes no room
      renderIcon(el, icon);
      el.setAttribute("data-icon", icon);
    }
  }

  /** Takes all icons away */
  clear(): void {
    for (const item of this.items()) {
      iconElOf(item)?.remove();
    }
  }
}
