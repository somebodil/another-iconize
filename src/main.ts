import { debounce, type Menu, normalizePath, Notice, Plugin, type TAbstractFile, TFile, TFolder } from "obsidian";
import { chooseIcon, type IconSources, sourcesOf } from "./choose.ts";
import { type Data, isRecord, moveIcons, removeIcons, setIcons } from "./data.ts";
import { ExplorerIcons } from "./explorer.ts";
import { IconPicker } from "./picker.ts";
import { IconSettingTab } from "./settings-tab.ts";
import { Store } from "./store.ts";

const NOT_SAVED = "The change was not saved, because the settings file of another-iconize could not be read or written.";
const NOT_MOVED = "The icons of what was renamed stay at the old paths, because the settings file of another-iconize could not be read or written.";
const STALE = "The rules were changed somewhere else in the meantime. Here they are as they are now.";

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default class AnotherIconizePlugin extends Plugin {
  readonly store = new Store({ read: () => this.readFile(), write: (data) => this.saveData(data) }, () => this.understand());
  /** What decides the icons, as the store has it */
  private sources: IconSources = sourcesOf({});
  private readonly explorer = new ExplorerIcons(this.app, (file) => this.iconOf(file));
  private readonly requestDraw = debounce(() => this.explorer.drawAll(), 50, true);
  private readonly requestDrawNew = debounce(() => this.explorer.drawNew(), 50, true);
  /** The paths of items that were made, and are to be drawn */
  private readonly made = new Set<string>();
  private readonly requestDrawMade = debounce(() => {
    this.explorer.drawPaths([...this.made]);
    this.made.clear();
  }, 50);
  /** Renames that are to move icons, as old and new paths */
  private renames: [string, string][] = [];
  private tab: IconSettingTab | null = null;

  override async onload(): Promise<void> {
    await this.reload();
    this.tab = new IconSettingTab(this.app, this);
    this.addSettingTab(this.tab);
    this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => this.addMenuItems(menu, [file])));
    this.registerEvent(this.app.workspace.on("files-menu", (menu, files) => this.addMenuItems(menu, files)));
    this.registerEvent(this.app.vault.on("rename", (file, oldPath) => this.renamed(file, oldPath)));
    this.app.workspace.onLayoutReady(() => {
      // Only from here on: while Obsidian opens a vault it tells of every file as one that was made
      this.registerEvent(
        this.app.vault.on("create", (file) => {
          this.made.add(file.path);
          this.requestDrawMade();
        }),
      );
      this.registerEvent(this.app.workspace.on("layout-change", () => this.requestDrawNew()));
      this.explorer.drawAll();
    });
  }

  override onunload(): void {
    this.requestDraw.cancel();
    this.requestDrawNew.cancel();
    this.requestDrawMade.cancel();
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
    let text: string;
    try {
      text = await adapter.read(path);
    } catch (error) {
      // No file is the plugin as it comes. A file that is there and cannot be read is not.
      if (!(await adapter.exists(path))) {
        return null;
      }
      throw error;
    }
    const parsed: unknown = JSON.parse(text);
    if (!isRecord(parsed)) {
      throw new Error("It holds no JSON object.");
    }
    return parsed;
  }

  /** Reads the settings file anew, and shows what it holds */
  private async reload(): Promise<void> {
    try {
      await this.store.reload();
      this.tab?.show();
    } catch (error) {
      new Notice(`The settings file of another-iconize could not be read, so the icons stay as they were. ${reason(error)}`);
    }
  }

  /** Makes a change to the settings file, and shows what the file holds then */
  async change(change: (data: Data) => Data | null, failed = NOT_SAVED): Promise<void> {
    try {
      if ((await this.store.update(change)) === "stale") {
        new Notice(STALE);
      }
      this.tab?.show();
    } catch (error) {
      new Notice(`${failed} ${reason(error)}`);
      // The settings may show what was not saved
      this.tab?.update();
    }
  }

  /** Takes in what the store holds now, and draws the icons anew */
  private understand(): void {
    this.sources = sourcesOf(this.store.data);
    this.requestDraw();
  }

  /** The icon that a file or folder shows, or null for none */
  private iconOf(file: TAbstractFile): string | null {
    const folder = file instanceof TFolder;
    if (folder && file.isRoot()) {
      return null;
    }
    return chooseIcon(this.sources, file.path, folder, file instanceof TFile ? file.extension : "");
  }

  /** Opens the list of icons, and hands on the one that is chosen */
  pickIcon(choose: (icon: string) => void): void {
    new IconPicker(this.app, choose).open();
  }

  /** Obsidian tells of what is inside a renamed folder too, one after the other. They move their icons in one change. */
  private renamed(file: TAbstractFile, oldPath: string): void {
    if (this.renames.push([oldPath, file.path]) === 1) {
      queueMicrotask(() => void this.moveRenamed());
    }
  }

  /** Moves the icons of what was renamed, as the file has them, to the new paths, and draws what was renamed */
  private async moveRenamed(): Promise<void> {
    const renames = this.renames;
    this.renames = [];
    await this.change((data) => renames.reduce((now, [from, to]) => moveIcons(now, from, to), data), NOT_MOVED);
    this.explorer.drawPaths(renames.map(([, to]) => to));
  }

  /** Change icon and Reset icon in the menu of files and folders, also the one of the open file */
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
        .onClick(() => this.pickIcon((icon) => void this.change((data) => setIcons(data, paths, icon)))),
    );
    if (paths.some((path) => this.sources.own.has(path))) {
      menu.addItem((item) =>
        item
          .setSection("action")
          .setTitle("Reset icon")
          .setIcon("lucide-rotate-ccw")
          .onClick(() => void this.change((data) => removeIcons(data, paths))),
      );
    }
  }
}
