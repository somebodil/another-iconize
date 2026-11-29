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
  private readonly file: DataFile;
  /** One read or change after the other, so that no change is made to what another one is about to replace */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(file: DataFile) {
    this.file = file;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Reads the file anew. True if it holds something else than what was read before. */
  reload(): Promise<boolean> {
    return this.enqueue(async () => {
      const before = JSON.stringify(this.data);
      this.data = (await this.file.read()) ?? {};
      return JSON.stringify(this.data) !== before;
    });
  }

  /**
   * Makes a change to what the file holds now. The change gets that, and
   * gives what the file is to hold, or null if it cannot be made any more.
   */
  update(change: (data: Data) => Data | null): Promise<Outcome> {
    return this.enqueue(async () => {
      const now = (await this.file.read()) ?? {};
      this.data = now;
      const changed = change(now);
      if (changed === null) {
        return "stale";
      }
      if (JSON.stringify(changed) === JSON.stringify(now)) {
        return "same";
      }
      await this.file.write(changed);
      this.data = changed;
      return "written";
    });
  }
}
