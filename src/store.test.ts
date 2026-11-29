import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Data, isRecord, setIcons } from "./data.ts";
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
      return isRecord(parsed) ? Promise.resolve(parsed) : Promise.reject(new Error("no object"));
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

/** A store of the file, and how many times it told that it holds something else */
function storeOf(file: ReturnType<typeof memoryFile>) {
  const told = { times: 0 };
  return { store: new Store(file, () => (told.times += 1)), told };
}

describe("the store", () => {
  it("keeps what was written to the file since it was read, unlike a plugin that writes what it has in mind", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const { store } = storeOf(file);
    await store.reload();
    // A sync writes the icon of another device, and nobody tells the plugin
    file.text = JSON.stringify({ icons: { A: "a", B: "b" } });
    assert.equal(await store.update((data) => setIcons(data, ["C"], "c")), "written");
    assert.deepEqual(JSON.parse(file.text), { icons: { A: "a", B: "b", C: "c" } });
    assert.deepEqual(store.data, { icons: { A: "a", B: "b", C: "c" } });
    assert.equal(store.json, JSON.stringify(store.data));
  });

  it("writes nothing for a change that leaves the file as it is", async () => {
    const text = JSON.stringify({ icons: { A: "a" } }, undefined, 2);
    const file = memoryFile(text);
    const { store } = storeOf(file);
    assert.equal(await store.update((data) => setIcons(data, ["A"], "a")), "same");
    assert.equal(await store.update((data) => data), "same");
    assert.equal(file.writes, 0);
    assert.equal(file.text, text);
  });

  it("writes nothing for a change that cannot be made any more, and takes in what the file holds", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const { store, told } = storeOf(file);
    assert.equal(await store.update(() => null), "stale");
    assert.equal(file.writes, 0);
    assert.deepEqual(store.data, { icons: { A: "a" } });
    assert.equal(told.times, 1);
  });

  it("writes nothing while the file cannot be read, and keeps what it had", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const { store, told } = storeOf(file);
    await store.reload();
    file.text = '<<<<<<< HEAD\n{"icons": {}}\n=======\n{"icons": {"B": "b"}}\n>>>>>>> theirs\n';
    await assert.rejects(store.update((data) => setIcons(data, ["C"], "c")));
    await assert.rejects(store.reload());
    assert.equal(file.writes, 0);
    assert.deepEqual(store.data, { icons: { A: "a" } });
    assert.equal(told.times, 1);
    // Once the file can be read again, all goes on
    file.text = JSON.stringify({ icons: { B: "b" } });
    await store.reload();
    assert.equal(told.times, 2);
    assert.equal(await store.update((data) => setIcons(data, ["C"], "c")), "written");
    assert.deepEqual(JSON.parse(file.text), { icons: { B: "b", C: "c" } });
  });

  it("keeps what the file holds when it cannot be written", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    file.write = () => Promise.reject(new Error("read-only"));
    const { store } = storeOf(file);
    await assert.rejects(store.update((data) => setIcons(data, ["C"], "c")));
    assert.deepEqual(store.data, { icons: { A: "a" } });
  });

  it("starts from nothing when there is no file", async () => {
    const file = memoryFile(null);
    const { store, told } = storeOf(file);
    await store.reload();
    assert.equal(told.times, 0);
    assert.equal(await store.update((data) => setIcons(data, ["A"], "a")), "written");
    assert.deepEqual(JSON.parse(file.text ?? "null"), { icons: { A: "a" } });
  });

  it("makes one change after the other, each to what the one before wrote", async () => {
    const file = memoryFile("{}");
    const { store, told } = storeOf(file);
    await Promise.all(["A", "B", "C"].map((path) => store.update((data) => setIcons(data, [path], path.toLowerCase()))));
    assert.deepEqual(JSON.parse(file.text ?? "null"), { icons: { A: "a", B: "b", C: "c" } });
    assert.equal(file.writes, 3);
    assert.equal(told.times, 3);
  });

  it("tells only when the file holds something else than before", async () => {
    const file = memoryFile(JSON.stringify({ icons: { A: "a" } }));
    const { store, told } = storeOf(file);
    await store.reload();
    assert.equal(told.times, 1);
    await store.reload();
    assert.equal(told.times, 1);
    file.text = JSON.stringify({ icons: { A: "b" } });
    await store.reload();
    assert.equal(told.times, 2);
    // A change that comes to nothing still takes in what another program wrote
    file.text = JSON.stringify({ icons: { A: "c" } });
    assert.equal(await store.update((data) => data), "same");
    assert.equal(told.times, 3);
    assert.deepEqual(store.data, { icons: { A: "c" } });
  });
});
