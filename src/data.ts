/**
 * What the settings file holds, and the changes that the plugin makes to it.
 *
 * The file is kept as it was read: a change takes what the file holds now,
 * changes only what it is about, and leaves the rest as it found it. That
 * keeps what another device wrote in the meantime, and what a later version
 * of the plugin wrote that this one does not know.
 */

/** The JSON object in the settings file */
export type Data = Record<string, unknown>;

/** Which items a rule gives its icon to */
export type Target = "folders" | "files" | "all";

export const TARGETS: readonly Target[] = ["folders", "files", "all"];

export interface Rule {
  /** What the path or the name of an item has to look like. See `rules.ts`. */
  pattern: string;
  target: Target;
  /** The id of an icon that Obsidian has, as `lucide-folder`, or a few characters, as an emoji */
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

/** The icons that single files and folders have, by their paths */
export function iconsOf(data: Data): Map<string, string> {
  const icons = new Map<string, string>();
  if (isRecord(data.icons)) {
    for (const [path, icon] of Object.entries(data.icons)) {
      if (typeof icon === "string" && icon !== "") {
        icons.set(path, icon);
      }
    }
  }
  return icons;
}

function isRule(value: unknown): value is Rule {
  return (
    isRecord(value) &&
    typeof value.pattern === "string" &&
    typeof value.icon === "string" &&
    value.icon !== "" &&
    TARGETS.includes(value.target as Target)
  );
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

/** The same icons with their paths in order, so that every device writes the same file for the same icons */
function withIcons(data: Data, icons: Data): Data {
  const sorted: Data = {};
  for (const path of Object.keys(icons).sort()) {
    sorted[path] = icons[path];
  }
  return { ...data, icons: sorted };
}

function rawIcons(data: Data): Data {
  return isRecord(data.icons) ? { ...data.icons } : {};
}

export function setIcons(data: Data, paths: readonly string[], icon: string): Data {
  const icons = rawIcons(data);
  for (const path of paths) {
    icons[path] = icon;
  }
  return withIcons(data, icons);
}

export function removeIcons(data: Data, paths: readonly string[]): Data {
  const icons = rawIcons(data);
  for (const path of paths) {
    delete icons[path];
  }
  return withIcons(data, icons);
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
  return withIcons(data, icons);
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
