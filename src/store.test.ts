import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Data, setIcons } from "./data.ts";
import { Store } from "./store.ts";

/** A settings file in memory. `text` is what the file holds, as another program could change it. */
function memoryFile(text: string | null) {
  const file = {
    text,
    writes: 0,
    read(): Promise<Data | null> {
      if (file.text === null) {
        return Promise.resolve(null);
      }
      const parsed: unknown = JSON.parse(file.text);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return Promise.reject(new Error("no object"));
      }
      return Promise.resolve(parsed as Data);
    },
    write(data: Data): Promise<void> {
      file.writes += 1;
      // As Obsidian writes it
      file.text = JSON.stringify(data, undefined, 2);
      return Promise.resolve();
    },
  };
  return file;
}

describe("the store", () => {
  it("keeps what was written to the file since it was read, unlike a plugin that writes what it has in mind", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const store = new Store(file);
    await store.reload();
    // A sync writes the icon of another device, and nobody tells the plugin
    file.text = JSON.stringify({ icons: { A: "a", B: "b" } });
    assert.equal(await store.update((data) => setIcons(data, ["C"], "c")), "written");
    assert.deepEqual(JSON.parse(file.text), { icons: { A: "a", B: "b", C: "c" } });
    assert.deepEqual(store.data, { icons: { A: "a", B: "b", C: "c" } });
  });

  it("writes nothing for a change that leaves the file as it is", async () => {
    const text = JSON.stringify({ icons: { A: "a" } }, undefined, 2);
    const file = memoryFile(text);
    const store = new Store(file);
    assert.equal(await store.update((data) => setIcons(data, ["A"], "a")), "same");
    assert.equal(await store.update((data) => data), "same");
    assert.equal(file.writes, 0);
    assert.equal(file.text, text);
  });

  it("writes nothing for a change that cannot be made any more", async () => {
    const file = memoryFile("{}");
    const store = new Store(file);
    assert.equal(await store.update(() => null), "stale");
    assert.equal(file.writes, 0);
  });

  it("writes nothing while the file cannot be read, and keeps what it had", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const store = new Store(file);
    await store.reload();
    file.text = '<<<<<<< HEAD\n{"icons": {}}\n=======\n{"icons": {"B": "b"}}\n>>>>>>> theirs\n';
    await assert.rejects(store.update((data) => setIcons(data, ["C"], "c")));
    await assert.rejects(store.reload());
    assert.equal(file.writes, 0);
    assert.deepEqual(store.data, { icons: { A: "a" } });
    // Once the file can be read again, all goes on
    file.text = JSON.stringify({ icons: { B: "b" } });
    assert.equal(await store.reload(), true);
    assert.equal(await store.update((data) => setIcons(data, ["C"], "c")), "written");
    assert.deepEqual(JSON.parse(file.text), { icons: { B: "b", C: "c" } });
  });

  it("starts from nothing when there is no file", async () => {
    const file = memoryFile(null);
    const store = new Store(file);
    assert.equal(await store.reload(), false);
    assert.equal(await store.update((data) => setIcons(data, ["A"], "a")), "written");
    assert.deepEqual(JSON.parse(file.text ?? "null"), { icons: { A: "a" } });
  });

  it("makes one change after the other, each to what the one before wrote", async () => {
    const file = memoryFile("{}");
    const store = new Store(file);
    await Promise.all(["A", "B", "C"].map((path) => store.update((data) => setIcons(data, [path], path.toLowerCase()))));
    assert.deepEqual(JSON.parse(file.text ?? "null"), { icons: { A: "a", B: "b", C: "c" } });
    assert.equal(file.writes, 3);
  });

  it("says whether a reload found something new", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const store = new Store(file);
    assert.equal(await store.reload(), true);
    assert.equal(await store.reload(), false);
    file.text = JSON.stringify({ icons: { A: "b" } });
    assert.equal(await store.reload(), true);
  });
});
