import { type App, TAbstractFile, type View } from "obsidian";
import { isRecord } from "./data.ts";
import { renderIcon } from "./icon.ts";

/** The class of the element that holds the icon of an item */
const ICON_CLASS = "another-iconize-icon";

/**
 * What a file explorer keeps for each file and folder that it shows: the
 * line of the item, and right in it the name, before which the icon goes.
 * The file explorer makes one for every file and folder of the vault when
 * it opens, and keeps it until the file or folder is gone; a renamed one
 * keeps its own.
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
  return isRecord(value) && "insertBefore" in value && "classList" in value;
}

function isItem(value: unknown): value is Item {
  return isRecord(value) && value.file instanceof TAbstractFile && isElement(value.selfEl) && isElement(value.innerEl) && value.innerEl.parentElement === value.selfEl;
}

/** What a file explorer keeps for its items, by their paths */
function itemsOf(view: View): Record<string, unknown> {
  const items = (view as View & { fileItems?: unknown }).fileItems;
  return isRecord(items) ? items : {};
}

/** The icon in the line of an item: its element, and the icon it shows, or null if this Obsidian has no icon by that id */
interface Drawn {
  el: HTMLElement;
  icon: string | null;
}

/** The icons before the names of files and folders in every file explorer */
export class ExplorerIcons {
  private readonly app: App;
  private readonly iconOf: (file: TAbstractFile) => string | null;
  /** The icon in each line that has one, by the line */
  private readonly drawnIcons = new WeakMap<HTMLElement, Drawn>();
  /** The file explorers that have been drawn. One that opens later, or is made at last, is another one. */
  private readonly drawnViews = new WeakSet<View>();
  /** Once the icons are taken away for good, as the plugin is turned off, nothing is drawn any more */
  private stopped = false;

  constructor(app: App, iconOf: (file: TAbstractFile) => string | null) {
    this.app = app;
    this.iconOf = iconOf;
  }

  private views(): View[] {
    return this.stopped ? [] : this.app.workspace.getLeavesOfType("file-explorer").map((leaf) => leaf.view);
  }

  /** Gives every item of every file explorer the icon it should have, and takes away the icons that items should not have */
  drawAll(): void {
    for (const view of this.views()) {
      this.drawView(view);
    }
  }

  /** Draws only the file explorers that have not been drawn yet */
  drawNew(): void {
    for (const view of this.views()) {
      if (!this.drawnViews.has(view)) {
        this.drawView(view);
      }
    }
  }

  /** Draws the items at these paths only, as ones that were just made or renamed */
  drawPaths(paths: readonly string[]): void {
    for (const view of this.views()) {
      const items = itemsOf(view);
      for (const path of paths) {
        const item = items[path];
        if (isItem(item)) {
          this.draw(item);
        }
      }
    }
  }

  private drawView(view: View): void {
    const items = Object.values(itemsOf(view)).filter(isItem);
    for (const item of items) {
      this.draw(item);
    }
    // A file explorer that is not made yet, as one in a sidebar that was not opened, has no items so far
    if (items.length > 0) {
      this.drawnViews.add(view);
    }
  }

  private draw(item: Item): void {
    const icon = this.iconOf(item.file);
    const known = this.drawnIcons.get(item.selfEl);
    // The element is gone if the file explorer made the line anew
    const drawn = known?.el.parentElement === item.selfEl ? known : undefined;
    if (icon === null) {
      drawn?.el.remove();
      this.drawnIcons.delete(item.selfEl);
      return;
    }
    if (drawn?.icon === icon) {
      return;
    }
    let el = drawn?.el;
    if (el === undefined) {
      // Made by the line itself, so that it belongs to the window of the line
      el = item.selfEl.createDiv({ cls: ICON_CLASS });
      item.selfEl.insertBefore(el, item.innerEl);
    }
    el.dataset.icon = icon;
    // An icon that this Obsidian does not have leaves the element empty, which then takes no room. It is tried
    // again the next time, as another plugin may add it in the meantime.
    this.drawnIcons.set(item.selfEl, { el, icon: renderIcon(el, icon) ? icon : null });
  }

  /** Takes all icons away for good */
  clear(): void {
    for (const view of this.views()) {
      for (const item of Object.values(itemsOf(view)).filter(isItem)) {
        this.drawnIcons.get(item.selfEl)?.el.remove();
      }
    }
    this.stopped = true;
  }
}
