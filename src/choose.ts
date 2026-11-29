import { type Kind, kindOfFile, normalizeExtension } from "./kinds.ts";
import { type CompiledRule, iconByRules } from "./rules.ts";

/** Everything that decides which icon an item shows */
export interface IconSources {
  /** The icons of single files and folders, by their paths */
  own: ReadonlyMap<string, string>;
  rules: readonly CompiledRule[];
  /** The icons of extensions, by the extensions in small letters */
  extensions: ReadonlyMap<string, string>;
  /** The icon of each kind of item */
  defaults: Readonly<Record<Kind, string>>;
}

/**
 * The icon that an item shows, or null for none: its own icon, or else the
 * icon of the first rule that matches it, or else the icon of its extension,
 * or else the icon of its kind. An empty icon is no icon, at whichever of
 * these it is found: what comes after it is not looked at.
 */
export function chooseIcon(sources: IconSources, path: string, folder: boolean, extension: string): string | null {
  const icon =
    sources.own.get(path) ??
    iconByRules(sources.rules, path, folder) ??
    (folder ? sources.defaults.folder : (sources.extensions.get(normalizeExtension(extension)) ?? sources.defaults[kindOfFile(extension)]));
  return icon === "" ? null : icon;
}
