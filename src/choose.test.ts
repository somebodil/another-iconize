import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseIcon, type IconSources } from "./choose.ts";
import { defaultsOf, extensionsOf, iconsOf, rulesOf } from "./data.ts";
import { extensionsIn, kindOfFile } from "./kinds.ts";
import { compileRule } from "./rules.ts";

function sources(data: Record<string, unknown>): IconSources {
  return {
    own: iconsOf(data),
    rules: rulesOf(data).map((placed) => compileRule(placed.rule)),
    extensions: extensionsOf(data),
    defaults: defaultsOf(data),
  };
}

describe("kinds", () => {
  it("knows the kind of a file by its extension, in any case, and takes any other for another file", () => {
    assert.equal(kindOfFile("md"), "note");
    assert.equal(kindOfFile("PNG"), "image");
    assert.equal(kindOfFile("webm"), "video");
    assert.equal(kindOfFile("ts"), "other");
    assert.equal(kindOfFile(""), "other");
  });

  it("finds the extensions in what is typed", () => {
    assert.deepEqual(extensionsIn(" ts, .JS  tsx,,ts "), ["ts", "js", "tsx"]);
    assert.deepEqual(extensionsIn(" , "), []);
  });
});

describe("choosing an icon", () => {
  it("gives folders and files the icons of their kinds when nothing else is given", () => {
    const empty = sources({});
    assert.equal(chooseIcon(empty, "Notes", true, ""), "lucide-folder");
    assert.equal(chooseIcon(empty, "Notes/a.md", false, "md"), "lucide-file-text");
    assert.equal(chooseIcon(empty, "a.JPG", false, "JPG"), "lucide-image");
    assert.equal(chooseIcon(empty, "c.canvas", false, "canvas"), "lucide-layout-dashboard");
    assert.equal(chooseIcon(empty, "x.ts", false, "ts"), "lucide-file");
    assert.equal(chooseIcon(empty, "Makefile", false, ""), "lucide-file");
  });

  it("takes its own icon first, then the first rule that matches, then its extension, then its kind", () => {
    const data = {
      icons: { "Daily/today.md": "sun" },
      rules: [{ pattern: "Daily/*", target: "files", icon: "calendar" }],
      extensions: { md: "pen", ts: "code" },
      defaults: { note: "page", folder: "box" },
    };
    const all = sources(data);
    assert.equal(chooseIcon(all, "Daily/today.md", false, "md"), "sun");
    assert.equal(chooseIcon(all, "Daily/yesterday.md", false, "md"), "calendar");
    assert.equal(chooseIcon(all, "Notes/a.md", false, "md"), "pen");
    assert.equal(chooseIcon(all, "src/x.ts", false, "ts"), "code");
    assert.equal(chooseIcon(all, "Daily", true, ""), "box");
  });

  it("shows no icon where the first that it has is empty, and does not look further", () => {
    const data = {
      icons: { "a.md": "" },
      rules: [{ pattern: "Archive", target: "folders", icon: "" }],
      extensions: { png: "" },
      defaults: { note: "", folder: "box" },
    };
    const all = sources(data);
    assert.equal(chooseIcon(all, "a.md", false, "md"), null);
    assert.equal(chooseIcon(all, "b.md", false, "md"), null);
    assert.equal(chooseIcon(all, "Archive", true, ""), null);
    assert.equal(chooseIcon(all, "Other", true, ""), "box");
    assert.equal(chooseIcon(all, "i.png", false, "png"), null);
    assert.equal(chooseIcon(all, "i.gif", false, "gif"), "lucide-image");
  });
});
