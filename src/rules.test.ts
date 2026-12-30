import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Rule } from "./data.ts";
import { compileRules, iconByRules, patternToRegExp } from "./rules.ts";

const matches = (pattern: string, text: string): boolean => patternToRegExp(pattern).test(text);

describe("patterns", () => {
  it("takes * for any characters but a slash", () => {
    assert.ok(matches("*", "Projects"));
    assert.ok(matches("*", ""));
    assert.ok(matches("*.md", "note.md"));
    assert.ok(!matches("*.md", "note.mdx"));
    assert.ok(matches("Projects/*", "Projects/a"));
    assert.ok(!matches("Projects/*", "Projects/a/b"));
    assert.ok(!matches("Projects/*", "Projects"));
  });

  it("takes ** for any characters, and **/ also for no folder", () => {
    assert.ok(matches("Projects/**", "Projects/a/b"));
    assert.ok(!matches("Projects/**", "Projects"));
    assert.ok(matches("**/data", "data"));
    assert.ok(matches("**/data", "a/b/data"));
    assert.ok(!matches("**/data", "a/metadata"));
    assert.ok(matches("a/**/b", "a/b"));
    assert.ok(matches("a/**/b", "a/x/y/b"));
    // A name can hold the end of a line on a Mac and on Linux
    assert.ok(matches("a/**", "a/x\ny"));
  });

  it("takes ? for one character, [] for one of a set, and {} for one of some words", () => {
    assert.ok(matches("?.md", "a.md"));
    assert.ok(!matches("?.md", "ab.md"));
    assert.ok(!matches("a?b", "a/b"));
    assert.ok(matches("[ab]*", "banana"));
    assert.ok(!matches("[ab]*", "cherry"));
    assert.ok(matches("[!ab]*", "cherry"));
    assert.ok(!matches("[!ab]x", "/x"));
    assert.ok(matches("20[0-9][0-9]", "2026"));
    assert.ok(matches("*.{png,jpg}", "a.jpg"));
    assert.ok(!matches("*.{png,jpg}", "a.gif"));
  });

  it("takes every other character for itself", () => {
    assert.ok(matches("notes (old)", "notes (old)"));
    assert.ok(matches("a+b.c$", "a+b.c$"));
    assert.ok(!matches("a.c", "abc"));
    assert.ok(matches("[unclosed", "[unclosed"));
    assert.ok(matches("{unclosed", "{unclosed"));
    assert.ok(matches("메모/*", "메모/2026"));
    assert.ok(matches("?", "📁"));
    assert.ok(matches("C-3PO", "C-3PO"));
  });
});

describe("rules", () => {
  const rule = (pattern: string, target: Rule["target"], icon: string): Rule => ({ pattern, target, icon });

  it("gives the icon of the first rule that matches, and keeps folders and files apart", () => {
    const rules = compileRules([rule("Daily", "folders", "calendar"), rule("*", "folders", "folder"), rule("*.pdf", "files", "pdf")]);
    assert.equal(iconByRules(rules, "Daily", true), "calendar");
    assert.equal(iconByRules(rules, "Notes/Daily", true), "calendar");
    assert.equal(iconByRules(rules, "Daily", false), undefined);
    assert.equal(iconByRules(rules, "Notes", true), "folder");
    assert.equal(iconByRules(rules, "Notes/a.pdf", false), "pdf");
    assert.equal(iconByRules(rules, "Notes/a.md", false), undefined);
  });

  it("tries a pattern with a slash on the whole path, and one without on the name", () => {
    const rules = compileRules([rule("Notes/*", "all", "path"), rule("x", "all", "name")]);
    assert.equal(iconByRules(rules, "Notes/a", true), "path");
    assert.equal(iconByRules(rules, "Other/Notes/a", true), undefined);
    assert.equal(iconByRules(rules, "Other/x", false), "name");
  });

  it("takes a slash at the start for the top of the vault", () => {
    const rules = compileRules([rule("/Notes", "folders", "top")]);
    assert.equal(iconByRules(rules, "Notes", true), "top");
    assert.equal(iconByRules(rules, "a/Notes", true), undefined);
  });

  it("gives the empty icon of a rule that matches, which is no icon", () => {
    const rules = compileRules([rule("Archive", "folders", ""), rule("*", "folders", "folder")]);
    assert.equal(iconByRules(rules, "Archive", true), "");
    assert.equal(iconByRules(rules, "Notes", true), "folder");
  });

  it("passes over a pattern that is empty or cannot be used", () => {
    const rules = compileRules([rule("", "all", "empty"), rule("/", "all", "top"), rule("[z-a]", "all", "wrong"), rule("*", "all", "any")]);
    assert.deepEqual(
      rules.map((r) => r.icon),
      ["any"],
    );
    assert.equal(iconByRules(rules, "z", false), "any");
  });
});
