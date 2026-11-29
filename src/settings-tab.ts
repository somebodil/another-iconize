import { type App, type ButtonComponent, debounce, Modal, Notice, PluginSettingTab, requireApiVersion, Setting, type SettingDefinitionItem } from "obsidian";
import {
  addRule,
  changedDefaults,
  changeRule,
  type Data,
  defaultsOf,
  extensionsOf,
  iconsOf,
  moveRule,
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

const STALE = "The rules were changed somewhere else in the meantime. Here they are as they are now.";

/** What a row of a kind says under its name */
function kindDesc(kind: KindInfo): string {
  return kind.id === "other" ? "Files of every other extension" : kind.extensions.join(", ");
}

/** Shows an icon on a button: the icon, an emoji, the id of an icon that this Obsidian does not have, or that there is none */
function drawIcon(button: ButtonComponent, icon: string): void {
  if (icon === "") {
    button.setButtonText("None");
  } else if (!renderIcon(button.buttonEl, icon)) {
    button.setButtonText(icon);
  }
}

/** What the tab says about the icons of single files and folders, and the paths of those that are not in the vault */
interface OwnIcons {
  name: string;
  desc: string;
  gone: string[];
}

/** Asks for extensions, as `ts, js` */
class ExtensionsModal extends Modal {
  private readonly done: (extensions: string[]) => void;

  constructor(app: App, done: (extensions: string[]) => void) {
    super(app);
    this.done = done;
  }

  override onOpen(): void {
    this.titleEl.setText("Add extensions");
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
          if (event.key === "Enter") {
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

export class IconSettingTab extends PluginSettingTab {
  private readonly plugin: AnotherIconizePlugin;
  /**
   * The rules as the tab shows them, in their order. A change names the rule
   * as it is shown, and changes nothing if the file holds another rule in
   * that place (another device changed the rules in the meantime).
   */
  private shown: PlacedRule[] = [];
  /** The extensions as the tab shows them, in their order */
  private shownExtensions: string[] = [];

  constructor(app: App, plugin: AnotherIconizePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  /** Shows what the store holds now, where the tab is open */
  refresh(): void {
    // Obsidian 1.13 and later make the tab from its definitions, and make them anew with update()
    if (requireApiVersion("1.13.0")) {
      this.update();
    } else if (this.containerEl.isShown()) {
      this.display();
    }
  }

  /** Makes a change, and shows the settings anew afterwards */
  private async changeAndShow(change: (data: Data) => Data | null): Promise<void> {
    if ((await this.plugin.change(change)) === "stale") {
      new Notice(STALE);
    }
    this.refresh();
  }

  /** Takes in what the tab is to show */
  private takeIn(): void {
    this.shown = rulesOf(this.plugin.store.data);
    this.shownExtensions = [...extensionsOf(this.plugin.store.data).keys()].sort();
  }

  private ownIcons(): OwnIcons {
    const icons = iconsOf(this.plugin.store.data);
    const gone = [...icons.keys()].filter((path) => this.app.vault.getAbstractFileByPath(path) === null);
    const name =
      icons.size === 1 ? "1 file or folder has an icon of its own" : `${icons.size} files and folders have an icon of their own`;
    let desc = "Change icon in the menu of a file or folder gives it one, and Reset icon takes it away again.";
    if (gone.length > 0) {
      desc +=
        gone.length === 1
          ? " 1 of them is for a path that is not in the vault: the icon of a file or folder stays when it is deleted."
          : ` ${gone.length} of them are for paths that are not in the vault: the icon of a file or folder stays when it is deleted.`;
    }
    return { name, desc, gone };
  }

  private addRemoveGone(setting: Setting, gone: string[]): void {
    if (gone.length > 0) {
      setting.addButton((button) =>
        button.setButtonText("Remove those").onClick(() => void this.changeAndShow((now) => removeIcons(now, gone))),
      );
    }
  }

  /** Asks for extensions and an icon, and gives them the icon */
  private addExtensions(): void {
    new ExtensionsModal(this.app, (extensions) =>
      this.plugin.pickIcon((icon) => void this.changeAndShow((now) => setExtensions(now, extensions, icon))),
    ).open();
  }

  private removeShownExtension(n: number): void {
    const extension = this.shownExtensions[n];
    if (extension !== undefined) {
      void this.changeAndShow((now) => removeExtensions(now, [extension]));
    }
  }

  /**
   * What Obsidian 1.13 and later makes the tab from. It shows the extensions
   * and the rules as lists that have their own ways to add, move and delete.
   */
  override getSettingDefinitions(): SettingDefinitionItem[] {
    this.takeIn();
    const extensions = extensionsOf(this.plugin.store.data);
    const own = this.ownIcons();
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
        items: KINDS.map((kind) => ({ name: kind.name, desc: kindDesc(kind), render: (setting: Setting) => this.drawKind(setting, kind) })),
      },
      {
        type: "list",
        heading: "Extensions",
        emptyState: "No extensions yet. The icon of an extension comes before the icon of its kind.",
        addItem: { name: "Add extensions", action: () => this.addExtensions() },
        onDelete: (n) => this.removeShownExtension(n),
        items: this.shownExtensions.map((extension) => ({
          name: extension,
          searchable: false,
          render: (setting: Setting) => this.drawExtension(setting, extension, extensions.get(extension) ?? ""),
        })),
      },
      {
        type: "list",
        heading: "Rules",
        emptyState: "No rules yet. A rule gives its icon to the files or folders whose name or path matches its pattern.",
        addItem: { name: "Add rule", action: () => void this.changeAndShow((now) => addRule(now, NEW_RULE)) },
        onReorder: (from, to) => void this.changeShown(from, (now, at) => placeRule(now, at, to)),
        onDelete: (n) => void this.changeShown(n, removeRule),
        items: this.shown.map((_placed, n) => ({
          name: `Rule ${n + 1}`,
          searchable: false,
          render: (setting: Setting) => this.drawRule(setting, n),
        })),
      },
      {
        type: "group",
        heading: "Icons of single files and folders",
        items: [{ name: own.name, desc: own.desc, render: (setting: Setting) => this.addRemoveGone(setting, own.gone) }],
      },
    ];
  }

  /** The same for Obsidian before 1.13, which has to be given each row */
  override display(): void {
    const { containerEl } = this;
    containerEl.empty();
    this.takeIn();
    new Setting(containerEl).setName("How icons are chosen").setDesc(HOW_DESC);
    new Setting(containerEl).setName("How rules work").setDesc(RULES_DESC);

    new Setting(containerEl).setName("Defaults").setHeading();
    for (const kind of KINDS) {
      this.drawKind(new Setting(containerEl).setName(kind.name).setDesc(kindDesc(kind)), kind);
    }

    new Setting(containerEl).setName("Extensions").setHeading();
    const extensions = extensionsOf(this.plugin.store.data);
    this.shownExtensions.forEach((extension, n) => {
      const setting = new Setting(containerEl).setName(extension);
      this.drawExtension(setting, extension, extensions.get(extension) ?? "");
      setting.addExtraButton((button) =>
        button
          .setIcon("lucide-trash-2")
          .setTooltip("Delete extension")
          .onClick(() => this.removeShownExtension(n)),
      );
    });
    new Setting(containerEl).addButton((button) => button.setButtonText("Add extensions").onClick(() => this.addExtensions()));

    new Setting(containerEl).setName("Rules").setHeading();
    this.shown.forEach((_placed, n) => {
      const setting = new Setting(containerEl).setName(`Rule ${n + 1}`);
      this.drawRule(setting, n);
      setting.addExtraButton((button) =>
        button
          .setIcon("lucide-arrow-up")
          .setTooltip("Move up")
          .setDisabled(n === 0)
          .onClick(() => void this.changeShown(n, (now, at) => moveRule(now, at, -1))),
      );
      setting.addExtraButton((button) =>
        button
          .setIcon("lucide-arrow-down")
          .setTooltip("Move down")
          .setDisabled(n === this.shown.length - 1)
          .onClick(() => void this.changeShown(n, (now, at) => moveRule(now, at, 1))),
      );
      setting.addExtraButton((button) =>
        button
          .setIcon("lucide-trash-2")
          .setTooltip("Delete rule")
          .onClick(() => void this.changeShown(n, removeRule)),
      );
    });
    new Setting(containerEl).addButton((button) =>
      button.setButtonText("Add rule").onClick(() => void this.changeAndShow((now) => addRule(now, NEW_RULE))),
    );

    const own = this.ownIcons();
    new Setting(containerEl).setName("Icons of single files and folders").setHeading();
    this.addRemoveGone(new Setting(containerEl).setName(own.name).setDesc(own.desc), own.gone);
    // What the file holds may have changed without Obsidian telling: then it is shown anew
    void this.plugin.reload();
  }

  /** The icon of a kind of item, and, once it was changed, a way back to the one it comes with */
  private drawKind(setting: Setting, kind: KindInfo): void {
    const data = this.plugin.store.data;
    setting.settingEl.addClass("another-iconize-kind");
    setting.addButton((button) => {
      button.setTooltip("Change icon");
      button.buttonEl.addClass("another-iconize-icon-button");
      drawIcon(button, defaultsOf(data)[kind.id]);
      button.onClick(() => this.plugin.pickIcon((icon) => void this.changeAndShow((now) => setDefault(now, kind.id, icon))));
    });
    if (changedDefaults(data).has(kind.id)) {
      setting.addExtraButton((button) =>
        button
          .setIcon("lucide-rotate-ccw")
          .setTooltip("Back to the icon it comes with")
          .onClick(() => void this.changeAndShow((now) => resetDefault(now, kind.id))),
      );
    }
  }

  /** The icon of an extension */
  private drawExtension(setting: Setting, extension: string, icon: string): void {
    setting.settingEl.addClass("another-iconize-extension");
    setting.addButton((button) => {
      button.setTooltip("Change icon");
      button.buttonEl.addClass("another-iconize-icon-button");
      drawIcon(button, icon);
      button.onClick(() => this.plugin.pickIcon((chosen) => void this.changeAndShow((now) => setExtensions(now, [extension], chosen))));
    });
  }

  /** Moves or removes the rule that is shown in the given place */
  private async changeShown(n: number, change: (data: Data, at: PlacedRule) => Data | null): Promise<void> {
    const at = this.shown[n];
    if (at !== undefined) {
      await this.changeAndShow((now) => change(now, at));
    }
  }

  /** Changes what the rule in the given place is, and keeps what is shown of it up with that */
  private async editRule(n: number, make: (rule: Rule) => Rule): Promise<void> {
    const outcome = await this.plugin.change((now) => {
      const at = this.shown[n];
      if (at === undefined) {
        return null;
      }
      const rule = make(at.rule);
      const changed = changeRule(now, at, rule);
      if (changed !== null) {
        this.shown[n] = { rule, index: at.index };
      }
      return changed;
    });
    if (outcome === "stale") {
      new Notice(STALE);
      this.refresh();
    }
  }

  /** The icon, the pattern and the kind of items of the rule in the given place, each of which saves itself when it is changed */
  private drawRule(setting: Setting, n: number): void {
    const placed = this.shown[n];
    if (placed === undefined) {
      return;
    }
    const savePattern = debounce((pattern: string) => void this.editRule(n, (rule) => ({ ...rule, pattern })), 500, true);
    setting.settingEl.addClass("another-iconize-rule");
    setting.addButton((button) => {
      button.setTooltip("Change icon");
      button.buttonEl.addClass("another-iconize-icon-button");
      drawIcon(button, placed.rule.icon);
      button.onClick(() =>
        this.plugin.pickIcon((icon) => {
          void this.editRule(n, (rule) => ({ ...rule, icon })).then(() => {
            const now = this.shown[n];
            if (now !== undefined) {
              button.buttonEl.empty();
              drawIcon(button, now.rule.icon);
            }
          });
        }),
      );
    });
    setting.addText((text) =>
      text
        .setPlaceholder("Pattern, as Daily or *.pdf")
        .setValue(placed.rule.pattern)
        .onChange((pattern) => savePattern(pattern)),
    );
    setting.addDropdown((dropdown) =>
      dropdown
        .addOptions(TARGET_NAMES)
        .setValue(placed.rule.target)
        .onChange((target) => void this.editRule(n, (rule) => ({ ...rule, target: target as Target }))),
    );
  }
}
