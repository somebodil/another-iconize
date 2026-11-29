import { debounce, type Menu, normalizePath, Notice, Plugin, type TAbstractFile, TFile, TFolder } from "obsidian";
import { chooseIcon, type IconSources } from "./choose.ts";
import { type Data, defaultsOf, extensionsOf, iconsOf, isRecord, moveIcons, removeIcons, rulesOf, setIcons } from "./data.ts";
import { ExplorerIcons } from "./explorer.ts";
import { IconPicker } from "./picker.ts";
import { compileRule } from "./rules.ts";
import { IconSettingTab } from "./settings-tab.ts";
import { type Outcome, Store } from "./store.ts";

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What decides the icons, as the settings file has it */
function sourcesOf(data: Data): IconSources {
  return {
    own: iconsOf(data),
    rules: rulesOf(data).map((placed) => compileRule(placed.rule)),
    extensions: extensionsOf(data),
    defaults: defaultsOf(data),
  };
}

export default class AnotherIconizePlugin extends Plugin {
  readonly store = new Store({ read: () => this.readFile(), write: (data) => this.saveData(data) });
  /** What decides the icons, as the store last had it */
  private sources: IconSources = sourcesOf({});
  private readonly explorer = new ExplorerIcons(this.app, (file) => this.iconOf(file));
  private readonly requestDraw = debounce(() => this.explorer.drawAll(), 50, true);
  private tab: IconSettingTab | null = null;

  override async onload(): Promise<void> {
    await this.reload();
    this.tab = new IconSettingTab(this.app, this);
    this.addSettingTab(this.tab);
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => this.addMenuItems(menu, [file])));
    this.registerEvent(this.app.workspace.on("files-menu", (menu, files) => this.addMenuItems(menu, files)));
    this.addCommand({
      id: "change-icon-of-current-file",
      name: "Change icon of the current file",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (file === null) {
          return false;
        }
        if (!checking) {
          this.pickIcon((icon) => void this.changeIcons((data) => setIcons(data, [file.path], icon)));
        }
        return true;
      },
    });
    this.app.workspace.onLayoutReady(() => {
      this.explorer.drawAll();
      // Only from here on: while Obsidian opens a vault it tells of every file as one that was made
      this.registerEvent(this.app.workspace.on("layout-change", () => this.requestDraw()));
      this.registerEvent(this.app.vault.on("create", () => this.requestDraw()));
      this.registerEvent(this.app.vault.on("rename", (file, oldPath) => this.renamed(file, oldPath)));
    });
  }

  override onunload(): void {
    this.requestDraw.cancel();
    this.explorer.clear();
  }

  /** Obsidian tells that the settings file was changed by something else, as a sync */
  override async onExternalSettingsChange(): Promise<void> {
    await this.reload();
  }

  /** The settings file of the plugin, in its folder */
  private dataPath(): string {
    const dir = this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
    return normalizePath(`${dir}/data.json`);
  }

  /**
   * Reads the settings file. Not with `loadData`, which takes a file that
   * cannot be read (one with the marks of a merge that went wrong, say) for
   * an empty one: a change made to that would write over all that it holds.
   */
  private async readFile(): Promise<Data | null> {
    const { adapter } = this.app.vault;
    const path = this.dataPath();
    if (!(await adapter.exists(path))) {
      return null;
    }
    const parsed: unknown = JSON.parse(await adapter.read(path));
    if (!isRecord(parsed)) {
      throw new Error("It holds no JSON object.");
    }
    return parsed;
  }

  /** Reads the settings file anew, and draws the icons anew if it holds something else now */
  async reload(): Promise<void> {
    try {
      if (await this.store.reload()) {
        this.understand();
        this.requestDraw();
        this.tab?.refresh();
      }
    } catch (error) {
      new Notice(`The settings file of another-iconize could not be read, so the icons stay as they were. ${reason(error)}`);
    }
  }

  /**
   * Makes a change to the settings file and draws the icons anew. Gives what
   * the change came to, or null if the file could not be read.
   */
  async change(change: (data: Data) => Data | null): Promise<Outcome | null> {
    try {
      const outcome = await this.store.update(change);
      this.understand();
      this.requestDraw();
      return outcome;
    } catch (error) {
      new Notice(`The change was not saved, because the settings file of another-iconize could not be read. ${reason(error)}`);
      return null;
    }
  }

  /** A change to the icons of single files and folders, made outside the settings tab, which shows how many there are */
  private async changeIcons(change: (data: Data) => Data | null): Promise<void> {
    await this.change(change);
    this.tab?.refresh();
  }

  /** Takes in what the store has now */
  private understand(): void {
    this.sources = sourcesOf(this.store.data);
  }

  /** The icon that a file or folder shows, or null for none */
  iconOf(file: TAbstractFile): string | null {
    return chooseIcon(this.sources, file.path, file instanceof TFolder, file instanceof TFile ? file.extension : "");
  }

  /** Opens the list of icons, and hands on the one that is chosen */
  pickIcon(choose: (icon: string) => void): void {
    new IconPicker(this.app, choose).open();
  }

  private renamed(file: TAbstractFile, oldPath: string): void {
    this.requestDraw();
    // Obsidian tells of what is inside a renamed folder too. Only a rename that moves icons is written.
    const moves = [...this.sources.own.keys()].some((path) => path === oldPath || path.startsWith(`${oldPath}/`));
    if (moves) {
      void this.changeIcons((data) => moveIcons(data, oldPath, file.path));
    }
  }

  private addMenuItems(menu: Menu, files: TAbstractFile[]): void {
    const paths = files.filter((file) => !(file instanceof TFolder && file.isRoot())).map((file) => file.path);
    if (paths.length === 0) {
      return;
    }
    menu.addItem((item) =>
      item
        .setSection("action")
        .setTitle("Change icon")
        .setIcon("lucide-smile-plus")
        .onClick(() => this.pickIcon((icon) => void this.changeIcons((data) => setIcons(data, paths, icon)))),
    );
    if (paths.some((path) => this.sources.own.has(path))) {
      menu.addItem((item) =>
        item
          .setSection("action")
          .setTitle("Reset icon")
          .setIcon("lucide-rotate-ccw")
          .onClick(() => void this.changeIcons((data) => removeIcons(data, paths))),
      );
    }
  }
}
