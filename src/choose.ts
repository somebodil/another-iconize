import { type Data, defaultsOf, extensionsOf, iconsOf, rulesOf } from "./data.ts";
import { type Kind, kindOfExtension, normalizeExtension } from "./kinds.ts";
import { type CompiledRule, compileRules, iconByRules } from "./rules.ts";

/** Everything that decides which icon an item shows */
export interface IconSources {
  /** The icons of single files and folders, by their paths */
  own: ReadonlyMap<string, string>;
  rules: readonly CompiledRule[];
  /** The icons of extensions, by the extensions as they are kept */
  extensions: ReadonlyMap<string, string>;
  /** The icon of each kind of item */
  defaults: Readonly<Record<Kind, string>>;
}

/** What decides the icons, as the settings file has it */
export function sourcesOf(data: Data): IconSources {
  return {
    own: iconsOf(data),
    rules: compileRules(rulesOf(data).map((placed) => placed.rule)),
    extensions: extensionsOf(data),
    defaults: defaultsOf(data),
  };
}

/** The icon of a file by its extension: the icon of the extension, or else the icon of its kind */
function iconOfExtension(sources: IconSources, extension: string): string {
  const key = normalizeExtension(extension);
  return sources.extensions.get(key) ?? sources.defaults[kindOfExtension(key)];
}

/**
 * The icon that an item shows, or null for none: its own icon, or else the
 * icon of the first rule that matches it, or else the icon of its extension,
 * or else the icon of its kind. An empty icon is no icon, at whichever of
 * these it is found: what comes after it is not looked at.
 */
export function chooseIcon(sources: IconSources, path: string, folder: boolean, extension: string): string | null {
  const icon =
    sources.own.get(path) ?? iconByRules(sources.rules, path, folder) ?? (folder ? sources.defaults.folder : iconOfExtension(sources, extension));
  return icon === "" ? null : icon;
}
