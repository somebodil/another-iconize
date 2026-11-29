import type { Rule } from "./data.ts";

/**
 * A pattern in which these stand for something:
 *
 * - `*` any characters but `/`, and `**` any characters at all. `**` with
 *   a `/` after it also stands for no folder: `a/**\/b` matches `a/b`.
 * - `?` one character but `/`
 * - `[abc]` one of the characters in the brackets, and `[!abc]` one that is
 *   not. `[a-z]` is a range.
 * - `{png,jpg}` one of the words between the commas
 *
 * Every other character stands for itself. The whole path, or the whole
 * name, has to match.
 */
export function patternToRegExp(pattern: string): RegExp {
  return new RegExp(`^${translate(pattern)}$`, "u");
}

const SPECIAL = /[.*+?^${}()|[\]\\/]/g;

function escape(text: string): string {
  return text.replace(SPECIAL, "\\$&");
}

function translate(pattern: string): string {
  let out = "";
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          // `**/`: any folders, or none
          out += "(?:.*/)?";
          i += 3;
        } else {
          out += ".*";
          i += 2;
        }
      } else {
        out += "[^/]*";
        i += 1;
      }
    } else if (c === "?") {
      out += "[^/]";
      i += 1;
    } else if (c === "[") {
      const end = pattern.indexOf("]", i + 2);
      if (end < 0) {
        out += "\\[";
        i += 1;
      } else {
        let set = pattern.slice(i + 1, end);
        let negated = false;
        if (set.startsWith("!") || set.startsWith("^")) {
          negated = true;
          set = set.slice(1);
        }
        // A `-` between two characters makes a range. Everything else is taken as it is.
        const inner = set.replace(/[\\\]^[]/g, "\\$&");
        out += negated ? `[^/${inner}]` : `[${inner}]`;
        i = end + 1;
      }
    } else if (c === "{") {
      const end = pattern.indexOf("}", i + 1);
      if (end < 0) {
        out += "\\{";
        i += 1;
      } else {
        const words = pattern.slice(i + 1, end).split(",");
        out += `(?:${words.map(translate).join("|")})`;
        i = end + 1;
      }
    } else {
      out += escape(c);
      i += 1;
    }
  }
  return out;
}

/** A rule made ready to be tried on many items */
export interface CompiledRule {
  /** Null for a pattern that cannot be used, which then matches nothing */
  regExp: RegExp | null;
  /** True if the pattern is tried on the whole path, false if on the name of the item */
  onPath: boolean;
  rule: Rule;
}

export function compileRule(rule: Rule): CompiledRule {
  // A `/` at the start stands for the top of the vault, where every path starts anyway
  const pattern = rule.pattern.startsWith("/") ? rule.pattern.slice(1) : rule.pattern;
  const onPath = rule.pattern.includes("/");
  let regExp: RegExp | null = null;
  if (pattern !== "") {
    try {
      regExp = patternToRegExp(pattern);
    } catch {
      // A range the wrong way round, as `[z-a]`
    }
  }
  return { regExp, onPath, rule };
}

/** The icon of the first rule that matches the item, which may be empty for no icon, or undefined if no rule matches */
export function iconByRules(rules: readonly CompiledRule[], path: string, isFolder: boolean): string | undefined {
  const name = path.slice(path.lastIndexOf("/") + 1);
  for (const { regExp, onPath, rule } of rules) {
    if (regExp === null || (rule.target === "folders" && !isFolder) || (rule.target === "files" && isFolder)) {
      continue;
    }
    if (regExp.test(onPath ? path : name)) {
      return rule.icon;
    }
  }
  return undefined;
}
