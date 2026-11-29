import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { iconWords, isTextIcon } from "./names.ts";

describe("names", () => {
  it("takes an emoji or another character for an icon of its own, and plain words for a search", () => {
    assert.ok(isTextIcon("📁"));
    assert.ok(isTextIcon("👨‍👩‍👧"));
    assert.ok(isTextIcon("★"));
    assert.ok(isTextIcon("가"));
    assert.ok(!isTextIcon("folder"));
    assert.ok(!isTextIcon(""));
    assert.ok(!isTextIcon("📁".repeat(9)));
  });

  it("says the id of an icon as words", () => {
    assert.equal(iconWords("lucide-folder-open"), "folder open");
    assert.equal(iconWords("pdf-file"), "pdf file");
  });
});
