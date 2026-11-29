import { type App, debounce, Notice, PluginSettingTab, requireApiVersion, Setting, type SettingDefinitionItem } from "obsidian";
import { addRule, changeRule, type Data, iconsOf, moveRule, placeRule, type PlacedRule, removeIcons, removeRule, type Rule, rulesOf, type Target } from "./data.ts";
import { renderIcon } from "./icon.ts";
import type AnotherIconizePlugin from "./main.ts";

const TARGET_NAMES: Record<Target, string> = {
  folders: "Folders",
  files: "Files",
  all: "Files and folders",
};

/** The rule that a new rule starts as */
const NEW_RULE: Rule = { pattern: "*", target: "folders", icon: "lucide-folder" };

const RULES_DESC =
  "An item without an icon of its own takes the icon of the first rule that matches it. " +
  "A pattern with a slash in it is matched against the path of the item, and one without against its name. " +
  "* stands for any characters but a slash, ** for any characters, and ? for one.";

const STALE = "The rules were changed somewhere else in the meantime. Here they are as they are now.";

/** What the tab says about the icons of single files and folders, and the paths of those that are not in the vault */
interface OwnIcons {
  name: string;
  desc: string;
  gone: string[];
}

export class IconSettingTab extends PluginSettingTab {
  private readonly plugin: AnotherIconizePlugin;
  /**
   * The rules as the tab shows them, in their order. A change names the rule
   * as it is shown, and changes nothing if the file holds another rule in
   * that place (another device changed the rules in the meantime).
   */
  private shown: PlacedRule[] = [];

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

  /** Makes a change to the rules, and shows them anew afterwards */
  private async changeRules(change: (data: Data) => Data | null): Promise<void> {
    if ((await this.plugin.change(change)) === "stale") {
      new Notice(STALE);
    }
    this.refresh();
  }

  private ownIcons(): OwnIcons {
    const icons = iconsOf(this.plugin.store.data);
    const gone = [...icons.keys()].filter((path) => this.app.vault.getAbstractFileByPath(path) === null);
    const name =
      icons.size === 1 ? "1 file or folder has an icon of its own" : `${icons.size} files and folders have an icon of their own`;
    let desc = "Choose Change icon in the menu of a file or folder to give it one.";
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
        button.setButtonText("Remove those").onClick(() => void this.changeRules((now) => removeIcons(now, gone))),
      );
    }
  }

  /**
   * What Obsidian 1.13 and later makes the tab from. It shows the rules as a
   * list that has its own ways to add, move and delete them.
   */
  override getSettingDefinitions(): SettingDefinitionItem[] {
    this.shown = rulesOf(this.plugin.store.data);
    const own = this.ownIcons();
    return [
      { type: "group", items: [{ name: "How rules work", desc: RULES_DESC }] },
      {
        type: "list",
        heading: "Rules",
        emptyState: "No rules yet.",
        addItem: { name: "Add rule", action: () => void this.changeRules((now) => addRule(now, NEW_RULE)) },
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
    this.shown = rulesOf(this.plugin.store.data);
    new Setting(containerEl).setName("How rules work").setDesc(RULES_DESC);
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
      button
        .setButtonText("Add rule")
        .setCta()
        .onClick(() => void this.changeRules((now) => addRule(now, NEW_RULE))),
    );
    const own = this.ownIcons();
    new Setting(containerEl).setName("Icons of single files and folders").setHeading();
    this.addRemoveGone(new Setting(containerEl).setName(own.name).setDesc(own.desc), own.gone);
    // What the file holds may have changed without Obsidian telling: then it is shown anew
    void this.plugin.reload();
  }

  /** Adds, moves or removes the rule that is shown in the given place */
  private async changeShown(n: number, change: (data: Data, at: PlacedRule) => Data | null): Promise<void> {
    const at = this.shown[n];
    if (at !== undefined) {
      await this.changeRules((now) => change(now, at));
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
      // An icon that this Obsidian does not have is named, so that it can be told what is wrong
      const draw = (icon: string): void => {
        if (!renderIcon(button.buttonEl, icon)) {
          button.setButtonText(icon);
        }
      };
      button.setTooltip("Change icon");
      button.buttonEl.addClass("another-iconize-rule-icon");
      draw(placed.rule.icon);
      button.onClick(() =>
        this.plugin.pickIcon((icon) => {
          void this.editRule(n, (rule) => ({ ...rule, icon })).then(() => {
            const now = this.shown[n];
            if (now !== undefined) {
              draw(now.rule.icon);
            }
          });
        }),
      );
    });
    setting.addText((text) =>
      text
        .setPlaceholder("Pattern")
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
