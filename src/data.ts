/**
 * What the settings file holds, and the changes that the plugin makes to it.
 *
 * The file is kept as it was read: a change takes what the file holds now,
 * changes only what it is about, and leaves the rest as it found it. That
 * keeps what another device wrote in the meantime, and what a later version
 * of the plugin wrote that this one does not know.
 *
 * An icon is the id of an icon that Obsidian has, as `lucide-folder`, or a
 * few characters, as an emoji. An empty icon is no icon.
 */
import { iconOfKind, isKind, KINDS, type Kind, normalizeExtension } from "./kinds.ts";

/** The JSON object in the settings file */
export type Data = Record<string, unknown>;

/** Which items a rule gives its icon to */
export type Target = "folders" | "files" | "all";

export const TARGETS: readonly Target[] = ["folders", "files", "all"];

export interface Rule {
  /** What the path or the name of an item has to look like. See `rules.ts`. */
  pattern: string;
  target: Target;
  icon: string;
}

/** A rule that can be used, and where it is among the rules of the file */
export interface PlacedRule {
  rule: Rule;
  index: number;
}

export function isRecord(value: unknown): value is Data {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The same object with its keys in order, so that every device writes the same file for the same contents */
function sorted(record: Data): Data {
  const out: Data = {};
  for (const key of Object.keys(record).sort()) {
    out[key] = record[key];
  }
  return out;
}

/** A copy of an object of the file, or an empty one */
function rawRecord(data: Data, key: string): Data {
  const value = data[key];
  return isRecord(value) ? { ...value } : {};
}

/** The icons that single files and folders have, by their paths */
export function iconsOf(data: Data): Map<string, string> {
  const icons = new Map<string, string>();
  if (isRecord(data.icons)) {
    for (const [path, icon] of Object.entries(data.icons)) {
      if (typeof icon === "string") {
        icons.set(path, icon);
      }
    }
  }
  return icons;
}

export function setIcons(data: Data, paths: readonly string[], icon: string): Data {
  const icons = rawRecord(data, "icons");
  for (const path of paths) {
    icons[path] = icon;
  }
  return { ...data, icons: sorted(icons) };
}

export function removeIcons(data: Data, paths: readonly string[]): Data {
  const icons = rawRecord(data, "icons");
  const there = paths.filter((path) => Object.hasOwn(icons, path));
  if (there.length === 0) {
    return data;
  }
  for (const path of there) {
    delete icons[path];
  }
  return { ...data, icons: sorted(icons) };
}

/** True if the path is the one given, or a path inside it */
function isWithin(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

/**
 * Moves the icons of an item that was renamed or moved, and the icons of
 * what is inside it, to their new paths.
 */
export function moveIcons(data: Data, from: string, to: string): Data {
  if (!isRecord(data.icons) || from === to) {
    return data;
  }
  const icons: Data = {};
  let moved = false;
  for (const [path, icon] of Object.entries(data.icons)) {
    if (isWithin(path, from)) {
      icons[to + path.slice(from.length)] = icon;
      moved = true;
    }
  }
  if (!moved) {
    return data;
  }
  for (const [path, icon] of Object.entries(data.icons)) {
    // An icon that was at the new path already gives way to the one that moved there
    if (!isWithin(path, from) && !Object.hasOwn(icons, path)) {
      icons[path] = icon;
    }
  }
  return { ...data, icons: sorted(icons) };
}

/** The icon of each kind of item: the one it was given in the file, or else the one it comes with */
export function defaultsOf(data: Data): Record<Kind, string> {
  const defaults = Object.fromEntries(KINDS.map((kind) => [kind.id, kind.icon])) as Record<Kind, string>;
  for (const [kind, icon] of changedDefaults(data)) {
    defaults[kind] = icon;
  }
  return defaults;
}

/** The kinds that were given another icon than the one they come with, and their icons */
export function changedDefaults(data: Data): Map<Kind, string> {
  const changed = new Map<Kind, string>();
  if (isRecord(data.defaults)) {
    for (const [kind, icon] of Object.entries(data.defaults)) {
      if (isKind(kind) && typeof icon === "string") {
        changed.set(kind, icon);
      }
    }
  }
  return changed;
}

/** Gives a kind of item an icon. The icon it comes with is not written, so that it is as if it had never been changed. */
export function setDefault(data: Data, kind: Kind, icon: string): Data {
  if (icon === iconOfKind(kind)) {
    return resetDefault(data, kind);
  }
  return { ...data, defaults: sorted({ ...rawRecord(data, "defaults"), [kind]: icon }) };
}

/** Gives a kind of item back the icon it comes with */
export function resetDefault(data: Data, kind: Kind): Data {
  const defaults = rawRecord(data, "defaults");
  if (!Object.hasOwn(defaults, kind)) {
    return data;
  }
  delete defaults[kind];
  return { ...data, defaults: sorted(defaults) };
}

/** The icons of extensions, by the extensions in small letters */
export function extensionsOf(data: Data): Map<string, string> {
  const extensions = new Map<string, string>();
  if (isRecord(data.extensions)) {
    for (const [extension, icon] of Object.entries(data.extensions)) {
      const key = normalizeExtension(extension);
      if (key !== "" && typeof icon === "string" && !extensions.has(key)) {
        extensions.set(key, icon);
      }
    }
  }
  return extensions;
}

/** Takes the extensions out of an object of the file, also where they are written in another way, as `.PNG`. True if one was there. */
function deleteExtensions(record: Data, extensions: readonly string[]): boolean {
  let deleted = false;
  for (const key of Object.keys(record)) {
    if (extensions.includes(normalizeExtension(key))) {
      delete record[key];
      deleted = true;
    }
  }
  return deleted;
}

export function setExtensions(data: Data, extensions: readonly string[], icon: string): Data {
  const keys = extensions.map(normalizeExtension).filter((extension) => extension !== "");
  if (keys.length === 0) {
    return data;
  }
  const record = rawRecord(data, "extensions");
  deleteExtensions(record, keys);
  for (const key of keys) {
    record[key] = icon;
  }
  return { ...data, extensions: sorted(record) };
}

export function removeExtensions(data: Data, extensions: readonly string[]): Data {
  const record = rawRecord(data, "extensions");
  if (!deleteExtensions(record, extensions.map(normalizeExtension))) {
    return data;
  }
  return { ...data, extensions: sorted(record) };
}

function isRule(value: unknown): value is Rule {
  return isRecord(value) && typeof value.pattern === "string" && typeof value.icon === "string" && TARGETS.includes(value.target as Target);
}

/** The rules that can be used, in their order. A rule the plugin cannot use is passed over, and stays in the file. */
export function rulesOf(data: Data): PlacedRule[] {
  if (!Array.isArray(data.rules)) {
    return [];
  }
  const placed: PlacedRule[] = [];
  data.rules.forEach((rule: unknown, index) => {
    if (isRule(rule)) {
      placed.push({ rule: { pattern: rule.pattern, target: rule.target, icon: rule.icon }, index });
    }
  });
  return placed;
}

/** The rules as they are in the file, with the ones the plugin cannot use */
function rawRules(data: Data): unknown[] {
  return Array.isArray(data.rules) ? [...(data.rules as unknown[])] : [];
}

function sameRule(value: unknown, rule: Rule): boolean {
  return isRule(value) && value.pattern === rule.pattern && value.target === rule.target && value.icon === rule.icon;
}

export function addRule(data: Data, rule: Rule): Data {
  return { ...data, rules: [...rawRules(data), { ...rule }] };
}

/**
 * The changes to a rule name the rule as it was seen, and where. If the file
 * holds something else there now (another device changed the rules in the
 * meantime), they change nothing and give null.
 */
export function changeRule(data: Data, at: PlacedRule, rule: Rule): Data | null {
  const rules = rawRules(data);
  if (!sameRule(rules[at.index], at.rule)) {
    return null;
  }
  // What a later version of the plugin added to the rule stays
  rules[at.index] = { ...(rules[at.index] as Data), pattern: rule.pattern, target: rule.target, icon: rule.icon };
  return { ...data, rules };
}

export function removeRule(data: Data, at: PlacedRule): Data | null {
  const rules = rawRules(data);
  if (!sameRule(rules[at.index], at.rule)) {
    return null;
  }
  rules.splice(at.index, 1);
  return { ...data, rules };
}

/**
 * Moves a rule to another place among the rules that can be used: `to`
 * counts among those, and is where the rule ends up.
 */
export function placeRule(data: Data, at: PlacedRule, to: number): Data | null {
  const rules = rawRules(data);
  if (!sameRule(rules[at.index], at.rule)) {
    return null;
  }
  const placed = rulesOf(data);
  const from = placed.findIndex((p) => p.index === at.index);
  const target = placed[to];
  if (target === undefined || to === from) {
    return data;
  }
  const [rule] = rules.splice(at.index, 1);
  // The rule goes after the one in its new place when it moves down, and before it when it moves up
  const targetIndex = target.index > at.index ? target.index - 1 : target.index;
  rules.splice(to > from ? targetIndex + 1 : targetIndex, 0, rule);
  return { ...data, rules };
}

/** Swaps a rule with the usable rule before it (by -1) or after it (by 1) */
export function moveRule(data: Data, at: PlacedRule, by: -1 | 1): Data | null {
  const from = rulesOf(data).findIndex((p) => p.index === at.index);
  return placeRule(data, at, from + by);
}
