import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addRule,
  changedDefaults,
  changeRule,
  defaultsOf,
  extensionsOf,
  iconsOf,
  moveIcons,
  placeRule,
  removeExtensions,
  removeIcons,
  removeRule,
  resetDefault,
  type Rule,
  rulesOf,
  setDefault,
  setExtensions,
  setIcons,
} from "./data.ts";

const folderRule: Rule = { pattern: "*", target: "folders", icon: "lucide-folder" };
const pdfRule: Rule = { pattern: "*.pdf", target: "files", icon: "lucide-file" };

describe("icons of single items", () => {
  it("reads only what can be used, with no icon as an empty one, and keeps paths that are names of things objects have", () => {
    const icons = iconsOf({ icons: { a: "x", b: 3, c: "", constructor: "y", "2026": "z" } });
    assert.deepEqual([...icons], [["2026", "z"], ["a", "x"], ["c", ""], ["constructor", "y"]]);
    assert.equal(iconsOf({}).size, 0);
    assert.equal(iconsOf({ icons: ["a"] }).size, 0);
    assert.equal(iconsOf({ icons: {} }).get("toString"), undefined);
  });

  it("sets and removes icons, with the paths in order, and leaves the rest of the file alone", () => {
    const data = { later: { kept: true }, icons: { b: "x", odd: 5 } };
    const set = setIcons(data, ["c", "a"], "y");
    assert.deepEqual(set, { later: { kept: true }, icons: { a: "y", b: "x", c: "y", odd: 5 } });
    assert.deepEqual(Object.keys(set.icons as object), ["a", "b", "c", "odd"]);
    assert.deepEqual(removeIcons(set, ["a", "nothing"]), { later: { kept: true }, icons: { b: "x", c: "y", odd: 5 } });
    // Nothing to remove: the very same object, so that nothing is written
    assert.equal(removeIcons(set, ["nothing"]), set);
    assert.equal(removeIcons({}, ["a"]).icons, undefined);
  });

  it("moves the icons of a renamed folder and of what is inside it, and of nothing else", () => {
    const data = { icons: { A: "a", "A/x": "x", "A/x/y.md": "y", AB: "ab", B: "b" } };
    assert.deepEqual(moveIcons(data, "A", "C"), { icons: { AB: "ab", B: "b", C: "a", "C/x": "x", "C/x/y.md": "y" } });
    // Nothing to move: the very same object, so that nothing is written
    assert.equal(moveIcons(data, "Z", "Q"), data);
    assert.equal(moveIcons(data, "A", "A"), data);
  });

  it("lets the icon that moves take the place of one that was at the new path", () => {
    assert.deepEqual(moveIcons({ icons: { A: "a", B: "b" } }, "A", "B"), { icons: { B: "a" } });
  });
});

describe("rules", () => {
  it("reads only the rules that can be used, and says where each is", () => {
    const data = { rules: [folderRule, { pattern: "x", target: "tags", icon: "y" }, "odd", pdfRule] };
    assert.deepEqual(rulesOf(data), [
      { rule: folderRule, index: 0 },
      { rule: pdfRule, index: 3 },
    ]);
    assert.deepEqual(rulesOf({ rules: {} }), []);
  });

  it("adds, changes, moves and removes rules, and keeps the ones it cannot use", () => {
    const later = { pattern: "x", target: "tags", icon: "y" };
    let data = addRule({ rules: [later] }, folderRule);
    data = addRule(data, pdfRule);
    const [first, second] = rulesOf(data);
    const changed = changeRule(data, first, { ...folderRule, icon: "lucide-folder-open" });
    assert.ok(changed !== null);
    assert.deepEqual((changed.rules as unknown[])[1], { ...folderRule, icon: "lucide-folder-open" });
    const moved = placeRule(data, second, 0);
    assert.ok(moved !== null);
    assert.deepEqual(moved.rules, [later, pdfRule, folderRule]);
    // To where it is: nothing changes
    assert.equal(placeRule(data, first, 0), data);
    const removed = removeRule(data, first);
    assert.deepEqual(removed?.rules, [later, pdfRule]);
  });

  it("keeps what a later version added to a rule that it changes", () => {
    const data = { rules: [{ ...folderRule, color: "red" }] };
    const changed = changeRule(data, rulesOf(data)[0], { ...folderRule, pattern: "A*" });
    assert.deepEqual(changed?.rules, [{ ...folderRule, pattern: "A*", color: "red" }]);
  });

  it("changes nothing where the file holds another rule now than the one that was seen", () => {
    const seen = rulesOf({ rules: [folderRule, pdfRule] })[1];
    // Another device took the first rule out in the meantime
    const now = { rules: [pdfRule] };
    assert.equal(changeRule(now, seen, folderRule), null);
    assert.equal(removeRule(now, seen), null);
    assert.equal(placeRule(now, seen, 0), null);
  });
});

describe("placing a rule", () => {
  const a: Rule = { pattern: "a", target: "all", icon: "1" };
  const b: Rule = { pattern: "b", target: "all", icon: "2" };
  const c: Rule = { pattern: "c", target: "all", icon: "3" };
  const odd = { pattern: "x", target: "tags", icon: "y" };

  it("moves a rule down after the one in its new place, and up before it, past rules it cannot use", () => {
    const data = { rules: [a, odd, b, c] };
    const [first, , third] = rulesOf(data);
    assert.deepEqual(placeRule(data, first, 2)?.rules, [odd, b, c, a]);
    assert.deepEqual(placeRule(data, first, 1)?.rules, [odd, b, a, c]);
    assert.deepEqual(placeRule(data, third, 0)?.rules, [c, a, odd, b]);
    assert.equal(placeRule(data, third, 2), data);
    assert.equal(placeRule(data, third, 7), data);
  });
});

describe("defaults", () => {
  it("has the icon each kind comes with, and the one it was given instead", () => {
    const defaults = defaultsOf({ defaults: { folder: "lucide-folder-open", note: "", odd: "x", image: 3 } });
    assert.equal(defaults.folder, "lucide-folder-open");
    assert.equal(defaults.note, "");
    assert.equal(defaults.image, "lucide-image");
    assert.equal(defaults.other, "lucide-file");
    assert.deepEqual([...changedDefaults({ defaults: { folder: "a", odd: "b" } })], [["folder", "a"]]);
    assert.equal(defaultsOf({ defaults: ["x"] }).folder, "lucide-folder");
  });

  it("writes only what differs from what a kind comes with, and leaves the file as it is where nothing changes", () => {
    const data = { defaults: { odd: 1 }, later: true };
    const set = setDefault(data, "note", "");
    assert.deepEqual(set, { defaults: { note: "", odd: 1 }, later: true });
    assert.deepEqual(setDefault(set, "note", "lucide-file-text"), { defaults: { odd: 1 }, later: true });
    assert.deepEqual(resetDefault(set, "note"), { defaults: { odd: 1 }, later: true });
    assert.equal(resetDefault(data, "note"), data);
    assert.equal(setDefault({}, "folder", "lucide-folder").defaults, undefined);
  });
});

describe("extensions", () => {
  it("reads the icons of extensions in small letters and without a dot", () => {
    assert.deepEqual([...extensionsOf({ extensions: { ".TS": "code", js: "", json: 5, "": "x" } })], [["ts", "code"], ["js", ""]]);
    assert.equal(extensionsOf({ extensions: "x" }).size, 0);
  });

  it("gives extensions an icon, also in place of one written in another way, and takes it away", () => {
    const data = { extensions: { PNG: "old", ts: "code" } };
    const set = setExtensions(data, ["png", "js"], "x");
    assert.deepEqual(set, { extensions: { js: "x", png: "x", ts: "code" } });
    assert.deepEqual(removeExtensions(set, ["png", "ts"]), { extensions: { js: "x" } });
    assert.deepEqual(removeExtensions({ extensions: { ".Md": "pen", js: "x" } }, ["md"]), { extensions: { js: "x" } });
    assert.equal(removeExtensions(set, ["md"]), set);
  });
});
