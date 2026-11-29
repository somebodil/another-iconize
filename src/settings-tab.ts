import { type App, type ButtonComponent, debounce, Modal, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import {
  addRule,
  changedDefaults,
  changeRule,
  type Data,
  extensionsOf,
  iconsOf,
  placeRule,
  type PlacedRule,
  removeExtensions,
  removeIcons,
  removeRule,
  resetDefault,
  type Rule,
  rulesOf,
  setDefault,
  setExtensions,
  type Target,
} from "./data.ts";
import { renderIcon } from "./icon.ts";
import { extensionsIn, type KindInfo, KINDS } from "./kinds.ts";
import type AnotherIconizePlugin from "./main.ts";

const TARGET_NAMES: Record<Target, string> = {
  folders: "Folders",
  files: "Files",
  all: "Files and folders",
};

/** The rule that a new rule starts as: it matches nothing until it is given a pattern */
const NEW_RULE: Rule = { pattern: "", target: "all", icon: "lucide-star" };

const HOW_DESC =
  "A file or folder shows the first of these that it has: its own icon, which its menu gives it; " +
  "the icon of the first rule that matches it; the icon of its extension; the icon of its kind.";

const RULES_DESC =
  "A pattern with a slash in it is matched against the path of an item, and one without against its name. " +
  "* stands for any characters but a slash, ** for any characters, and ? for one.";

/** The class of the rows of kinds and extensions, which show an icon only */
const ICON_ROW_CLASS = "another-iconize-icon-row";

/** What a row of a kind says under its name */
function kindDesc(kind: KindInfo): string {
  return kind.id === "other" ? "Files of every other extension" : kind.extensions.join(", ");
}

/** What the settings say about the icons of single items, and about those of them that are for paths not in the vault */
function ownDesc(gone: number): string {
  const desc = "Change icon in the menu of a file or folder gives it one, and Reset icon takes it away again.";
  if (gone === 0) {
    return desc;
  }
  const which = gone === 1 ? "1 of them is for a path that is" : `${gone} of them are for paths that are`;
  return `${desc} ${which} not in the vault: the icon of a file or folder stays when it is deleted.`;
}

/** Shows an icon on a button: the icon, an emoji, the id of an icon that this Obsidian does not have, or that there is none */
function drawIcon(button: ButtonComponent, icon: string): void {
  if (icon === "") {
    button.setButtonText("None");
  } else if (!renderIcon(button.buttonEl, icon)) {
    button.setButtonText(icon);
  }
}

/** Adds a button that shows an icon, for choosing another one */
function addIconButton(setting: Setting, icon: string, onClick: (button: ButtonComponent) => void): void {
  setting.addButton((button) => {
    button
      .setTooltip("Change icon")
      .setClass("another-iconize-icon-button")
      .onClick(() => onClick(button));
    drawIcon(button, icon);
  });
}

/** Asks for extensions, as `ts, js` */
class ExtensionsModal extends Modal {
  private readonly done: (extensions: string[]) => void;

  constructor(app: App, done: (extensions: string[]) => void) {
    super(app);
    this.done = done;
  }

  override onOpen(): void {
    this.setTitle("Add extensions");
    let value = "";
    const submit = (): void => {
      const extensions = extensionsIn(value);
      if (extensions.length > 0) {
        this.close();
        this.done(extensions);
      }
    };
    new Setting(this.contentEl)
      .setName("Extensions")
      .setDesc("One or more, separated by commas, as ts, js")
      .addText((text) => {
        text.setPlaceholder("ts, js").onChange((typed) => (value = typed));
        text.inputEl.addEventListener("keydown", (event) => {
          // Not the Enter that ends a letter of an input method, as for Korean
          if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            submit();
          }
        });
      });
    new Setting(this.contentEl).addButton((button) => button.setButtonText("Choose icon").setCta().onClick(submit));
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}

/**
 * The settings: the icons of the kinds and of extensions, the rules, and
 * the icons of single items. Obsidian makes them from the definitions,
 * which `update()` makes anew from the settings file whenever it holds
 * something else than they show.
 */
export class IconSettingTab extends PluginSettingTab {
  private readonly plugin: AnotherIconizePlugin;
  /** The settings file as the settings show it, as JSON */
  private shown = "";
  /** The rules as the settings show them. Their rows keep them up to date. */
  private rules: PlacedRule[] = [];

  constructor(app: App, plugin: AnotherIconizePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** Shows what the settings file holds now, if the settings show something else */
  show(): void {
    if (this.plugin.store.json !== this.shown) {
      this.update();
    }
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const { data, json } = this.plugin.store;
    this.shown = json;
    const changed = changedDefaults(data);
    const extensions = [...extensionsOf(data)].sort(([a], [b]) => (a < b ? -1 : 1));
    // A change names a rule as it is shown, and changes nothing if the file holds another rule in that place now,
    // as when another device changed the rules in the meantime
    const rules = rulesOf(data);
    this.rules = rules;
    const own = iconsOf(data);
    return [
      {
        type: "group",
        items: [
          { name: "How icons are chosen", desc: HOW_DESC },
          { name: "How rules work", desc: RULES_DESC },
        ],
      },
      {
        type: "group",
        heading: "Defaults",
        items: KINDS.map((kind) => ({
          name: kind.name,
          desc: kindDesc(kind),
          render: (setting: Setting) => this.drawKind(setting, kind, changed.get(kind.id)),
        })),
      },
      {
        type: "list",
        heading: "Extensions",
        emptyState: "No extensions yet. The icon of an extension comes before the icon of its kind.",
        addItem: { name: "Add extensions", action: () => this.addExtensions() },
        onDelete: (n) => {
          const shown = extensions[n];
          if (shown !== undefined) {
            void this.plugin.change((now) => removeExtensions(now, [shown[0]]));
          }
        },
        items: extensions.map(([extension, icon]) => ({
          name: extension,
          searchable: false,
          render: (setting: Setting) => this.drawExtension(setting, extension, icon),
        })),
      },
      {
        type: "list",
        heading: "Rules",
        emptyState: "No rules yet. A rule gives its icon to the files or folders whose name or path matches its pattern.",
        addItem: { name: "Add rule", action: () => void this.plugin.change((now) => addRule(now, NEW_RULE)) },
        onReorder: (from, to) => this.changeShown(rules[from], (now, at) => placeRule(now, at, to)),
        onDelete: (n) => this.changeShown(rules[n], removeRule),
        items: rules.map((_placed, n) => ({
          name: `Rule ${n + 1}`,
          searchable: false,
          render: (setting: Setting) => this.drawRule(setting, rules, n),
        })),
      },
      {
        type: "group",
        heading: "Icons of single files and folders",
        items: [
          {
            name: own.size === 1 ? "1 file or folder has an icon of its own" : `${own.size} files and folders have an icon of their own`,
            render: (setting: Setting) => this.drawOwn(setting, own),
          },
        ],
      },
    ];
  }

  /** Asks for extensions and an icon, and gives them the icon */
  private addExtensions(): void {
    new ExtensionsModal(this.app, (extensions) =>
      this.plugin.pickIcon((icon) => void this.plugin.change((now) => setExtensions(now, extensions, icon))),
    ).open();
  }

  /** Moves or removes a rule as it is shown */
  private changeShown(at: PlacedRule | undefined, change: (data: Data, at: PlacedRule) => Data | null): void {
    if (at !== undefined) {
      void this.plugin.change((now) => change(now, at));
    }
  }

  /** The icon of a kind of item, and, once it was given another one, a way back to the one it comes with */
  private drawKind(setting: Setting, kind: KindInfo, changed: string | undefined): void {
    setting.settingEl.addClass(ICON_ROW_CLASS);
    addIconButton(setting, changed ?? kind.icon, () =>
      this.plugin.pickIcon((icon) => void this.plugin.change((now) => setDefault(now, kind.id, icon))),
    );
    if (changed !== undefined) {
      setting.addExtraButton((button) =>
        button
          .setIcon("lucide-rotate-ccw")
          .setTooltip("Back to the icon it comes with")
          .onClick(() => void this.plugin.change((now) => resetDefault(now, kind.id))),
      );
    }
  }

  /** The icon of an extension */
  private drawExtension(setting: Setting, extension: string, icon: string): void {
    setting.settingEl.addClass(ICON_ROW_CLASS);
    addIconButton(setting, icon, () =>
      this.plugin.pickIcon((chosen) => void this.plugin.change((now) => setExtensions(now, [extension], chosen))),
    );
  }

  /** How many items have an icon of their own, and a way to remove those for paths that are not in the vault now */
  private drawOwn(setting: Setting, own: ReadonlyMap<string, string>): void {
    const gone = this.notInVault(own.keys()).length;
    setting.setDesc(ownDesc(gone));
    if (gone > 0) {
      setting.addButton((button) =>
        button.setButtonText("Remove those").onClick(() => void this.plugin.change((now) => removeIcons(now, this.notInVault(iconsOf(now).keys())))),
      );
    }
  }

  /** The paths that no file or folder of the vault has now */
  private notInVault(paths: Iterable<string>): string[] {
    return [...paths].filter((path) => this.app.vault.getAbstractFileByPath(path) === null);
  }

  /**
   * The icon, the pattern and the kind of items of the rule in the given
   * place, each of which saves itself when it is changed. A saved change
   * shows itself already, so the settings are not made anew for it: that
   * would take the pattern away from under the fingers. They are if they
   * showed something else than the file held, or show other rules now.
   */
  private drawRule(setting: Setting, rules: PlacedRule[], n: number): () => void {
    const edit = (make: (rule: Rule) => Rule): Promise<void> =>
      this.plugin.change((now) => {
        const at = rules[n];
        const rule = make(at.rule);
        const changed = changeRule(now, at, rule);
        if (changed !== null) {
          rules[n] = { rule, index: at.index };
          if (rules === this.rules && JSON.stringify(now) === this.shown) {
            this.shown = JSON.stringify(changed);
          }
        }
        return changed;
      });
    const savePattern = debounce((pattern: string) => void edit((rule) => ({ ...rule, pattern })), 500, true);
    const { rule } = rules[n];
    setting.settingEl.addClass("another-iconize-rule");
    addIconButton(setting, rule.icon, (button) =>
      this.plugin.pickIcon((icon) => void edit((now) => ({ ...now, icon })).then(() => drawIcon(button, rules[n].rule.icon))),
    );
    setting.addText((text) => text.setPlaceholder("Pattern, as Daily or *.pdf").setValue(rule.pattern).onChange(savePattern));
    setting.addDropdown((dropdown) =>
      dropdown
        .addOptions(TARGET_NAMES)
        .setValue(rule.target)
        .onChange((target) => void edit((now) => ({ ...now, target: target as Target }))),
    );
    // What was typed and not saved yet is saved when the row goes, as when the settings are made anew
    return () => savePattern.run();
  }
}
