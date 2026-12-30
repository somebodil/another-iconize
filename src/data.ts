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
import { BUILT_IN_ICONS, isKind, type Kind, normalizeExtension } from "./kinds.ts";

/** The JSON object in the settings file */
export type Data = Record<string, unknown>;

/** Which items a rule gives its icon to */
export type Target = "folders" | "files" | "all";

const TARGETS: readonly Target[] = ["folders", "files", "all"];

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
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** An object that gives each of the keys the same icon */
function withIcon(keys: readonly string[], icon: string): Data {
  return Object.fromEntries(keys.map((key) => [key, icon]));
}

/** A copy of an object of the file, or an empty one */
function rawRecord(data: Data, key: string): Data {
  const value = data[key];
  return isRecord(value) ? { ...value } : {};
}

/** The keys of an object of the file that have a text, and their texts */
function textsOf(data: Data, key: string): [string, string][] {
  const value = data[key];
  return isRecord(value) ? Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string") : [];
}

/** The icons that single files and folders have, by their paths */
export function iconsOf(data: Data): Map<string, string> {
  return new Map(textsOf(data, "icons"));
}

export function setIcons(data: Data, paths: readonly string[], icon: string): Data {
  return { ...data, icons: sorted({ ...rawRecord(data, "icons"), ...withIcon(paths, icon) }) };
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
  // Obsidian tells of every item in a renamed folder, and most have no icon of their own
  if (!isRecord(data.icons) || from === to || !Object.keys(data.icons).some((path) => isWithin(path, from))) {
    return data;
  }
  const icons = Object.entries(data.icons);
  const kept = icons.filter(([path]) => !isWithin(path, from));
  const moved = icons.filter(([path]) => isWithin(path, from)).map(([path, icon]) => [to + path.slice(from.length), icon] as const);
  // An icon that was at a new path already gives way to the one that moved there
  return { ...data, icons: sorted(Object.fromEntries([...kept, ...moved])) };
}

/** The icon of each kind of item: the one it was given in the file, or else the one it comes with */
export function defaultsOf(data: Data): Record<Kind, string> {
  return { ...BUILT_IN_ICONS, ...Object.fromEntries(changedDefaults(data)) };
}

/** The kinds that were given another icon than the one they come with, and their icons */
export function changedDefaults(data: Data): Map<Kind, string> {
  return new Map(textsOf(data, "defaults").filter((entry): entry is [Kind, string] => isKind(entry[0])));
}

/** Gives a kind of item an icon. The icon it comes with is not written, so that it is as if it had never been changed. */
export function setDefault(data: Data, kind: Kind, icon: string): Data {
  if (icon === BUILT_IN_ICONS[kind]) {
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

/** The icons of extensions, by the extensions as they are kept */
export function extensionsOf(data: Data): Map<string, string> {
  const extensions = new Map<string, string>();
  for (const [extension, icon] of textsOf(data, "extensions")) {
    const key = normalizeExtension(extension);
    if (key !== "" && !extensions.has(key)) {
      extensions.set(key, icon);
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

/** Gives extensions, as they are kept, an icon */
export function setExtensions(data: Data, extensions: readonly string[], icon: string): Data {
  const record = rawRecord(data, "extensions");
  deleteExtensions(record, extensions);
  return { ...data, extensions: sorted({ ...record, ...withIcon(extensions, icon) }) };
}

/** Takes the icons of extensions, as they are kept, away */
export function removeExtensions(data: Data, extensions: readonly string[]): Data {
  const record = rawRecord(data, "extensions");
  if (!deleteExtensions(record, extensions)) {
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
