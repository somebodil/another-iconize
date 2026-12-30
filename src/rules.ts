import type { Rule, Target } from "./data.ts";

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
  return new RegExp(`^${translate(pattern)}$`, "su");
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
  regExp: RegExp;
  /** True if the pattern is tried on the whole path, false if on the name of the item */
  onPath: boolean;
  target: Target;
  icon: string;
}

/** The rules made ready, in their order. A rule whose pattern is empty or cannot be used, as `[z-a]`, matches nothing and is left out. */
export function compileRules(rules: readonly Rule[]): CompiledRule[] {
  const compiled: CompiledRule[] = [];
  for (const { pattern, target, icon } of rules) {
    // A `/` at the start stands for the top of the vault, where every path starts anyway
    const body = pattern.startsWith("/") ? pattern.slice(1) : pattern;
    if (body === "") {
      continue;
    }
    try {
      compiled.push({ regExp: patternToRegExp(body), onPath: pattern.includes("/"), target, icon });
    } catch {
      // A range the wrong way round
    }
  }
  return compiled;
}

/** The icon of the first rule that matches the item, which may be empty for no icon, or undefined if no rule matches */
export function iconByRules(rules: readonly CompiledRule[], path: string, isFolder: boolean): string | undefined {
  const name = path.slice(path.lastIndexOf("/") + 1);
  const other = isFolder ? "files" : "folders";
  return rules.find((rule) => rule.target !== other && rule.regExp.test(rule.onPath ? path : name))?.icon;
}
