import { type App, FuzzySuggestModal, type FuzzyMatch, getIconIds } from "obsidian";
import { renderIcon } from "./icon.ts";
import { iconWords, isTextIcon } from "./names.ts";

/** Finds an icon among the icons of Obsidian by its name, or takes an emoji that is typed in */
export class IconPicker extends FuzzySuggestModal<string> {
  private readonly ids: string[];
  private readonly choose: (icon: string) => void;

  constructor(app: App, choose: (icon: string) => void) {
    super(app);
    this.ids = getIconIds();
    this.choose = choose;
    this.setPlaceholder("Find an icon by its name, or type an emoji");
    this.modalEl.addClass("another-iconize-picker");
  }

  /** What was typed, if it is an icon of its own */
  private typed(): string | null {
    const text = this.inputEl.value.trim();
    return isTextIcon(text) ? text : null;
  }

  getItems(): string[] {
    const typed = this.typed();
    return typed === null ? this.ids : [typed, ...this.ids];
  }

  getItemText(icon: string): string {
    return icon === this.typed() ? icon : iconWords(icon);
  }

  override renderSuggestion(match: FuzzyMatch<string>, el: HTMLElement): void {
    el.addClass("another-iconize-suggestion");
    renderIcon(el.createDiv({ cls: "another-iconize-suggestion-icon" }), match.item);
    super.renderSuggestion(match, el.createDiv({ cls: "another-iconize-suggestion-name" }));
  }

  onChooseItem(icon: string): void {
    this.choose(icon);
  }
}
