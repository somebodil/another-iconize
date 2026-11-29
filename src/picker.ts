import { type App, FuzzySuggestModal, type FuzzyMatch, getIconIds } from "obsidian";
import { renderIcon } from "./icon.ts";
import { iconWords, isTextIcon } from "./names.ts";

/** The choice of no icon, which the list has first */
const NONE = "";

/** Finds an icon among the icons of Obsidian by its name, takes an emoji that is typed in, or no icon */
export class IconPicker extends FuzzySuggestModal<string> {
  /** No icon, then the icons of Obsidian */
  private readonly icons: string[];
  /** The name of each icon of Obsidian, as words */
  private readonly words: Map<string, string>;
  private readonly choose: (icon: string) => void;
  /** What was typed, if it is an icon of its own */
  private typed: string | null = null;

  constructor(app: App, choose: (icon: string) => void) {
    super(app);
    const ids = getIconIds();
    this.icons = [NONE, ...ids];
    this.words = new Map(ids.map((id) => [id, iconWords(id)]));
    this.choose = choose;
    this.setPlaceholder("Find an icon by its name, or type an emoji");
    this.modalEl.addClass("another-iconize-picker");
  }

  /** Asked on every key, before the text of each item */
  getItems(): string[] {
    const text = this.inputEl.value.trim();
    this.typed = isTextIcon(text) ? text : null;
    return this.typed === null ? this.icons : [this.typed, ...this.icons];
  }

  getItemText(icon: string): string {
    if (icon === NONE) {
      return "No icon";
    }
    return icon === this.typed ? icon : (this.words.get(icon) ?? icon);
  }

  override renderSuggestion(match: FuzzyMatch<string>, el: HTMLElement): void {
    el.addClass("another-iconize-suggestion");
    const iconEl = el.createDiv({ cls: "another-iconize-suggestion-icon" });
    if (match.item !== NONE) {
      renderIcon(iconEl, match.item);
    }
    super.renderSuggestion(match, el.createDiv());
  }

  onChooseItem(icon: string): void {
    this.choose(icon);
  }
}
