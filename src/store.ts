import type { Data } from "./data.ts";

/** The settings file, as the store reads and writes it */
export interface DataFile {
  /** What the file holds, or null if there is no file. Throws if it cannot be read, or holds no JSON object. */
  read(): Promise<Data | null>;
  write(data: Data): Promise<void>;
}

/** What a change came to */
export type Outcome =
  /** The file holds the change now */
  | "written"
  /** The file held it already, so nothing was written */
  | "same"
  /** The file holds something else where the change was to go, so nothing was written */
  | "stale";

/**
 * The settings file, which is where the icons are. What the plugin has in
 * mind is only what it last read there or wrote there.
 *
 * A change is made to what the file holds at that moment, not to what the
 * plugin has in mind: it reads the file, changes that, and writes it back.
 * So a change keeps what a sync or another program wrote to the file
 * since, even when Obsidian did not tell the plugin about it. Nothing is
 * written that would leave the file as it was, and nothing at all while the
 * file cannot be read.
 */
export class Store {
  /** What the file held when it was last read or written */
  data: Data = {};
  /** The same as JSON, which tells whether the file holds something else */
  json = "{}";
  private readonly file: DataFile;
  /** Told whenever the store holds something else than before */
  private readonly changed: () => void;
  /** One read or change after the other, so that no change is made to what another one is about to replace */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(file: DataFile, changed: () => void) {
    this.file = file;
    this.changed = changed;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Takes what the file holds, and tells if that is something else */
  private take(data: Data, json: string): void {
    if (json !== this.json) {
      this.data = data;
      this.json = json;
      this.changed();
    }
  }

  /** Reads the file anew */
  reload(): Promise<void> {
    return this.enqueue(async () => {
      const data = (await this.file.read()) ?? {};
      this.take(data, JSON.stringify(data));
    });
  }

  /**
   * Makes a change to what the file holds now. The change gets that, and
   * gives what the file is to hold, or null if it cannot be made any more.
   */
  update(change: (data: Data) => Data | null): Promise<Outcome> {
    return this.enqueue(async () => {
      const now = (await this.file.read()) ?? {};
      const nowJson = JSON.stringify(now);
      const changed = change(now);
      const changedJson = changed === null || changed === now ? nowJson : JSON.stringify(changed);
      if (changed === null || changedJson === nowJson) {
        this.take(now, nowJson);
        return changed === null ? "stale" : "same";
      }
      try {
        await this.file.write(changed);
      } catch (error) {
        this.take(now, nowJson);
        throw error;
      }
      this.take(changed, changedJson);
      return "written";
    });
  }
}
