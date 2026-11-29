/**
 * The kinds of items, which have an icon without being given one, and the
 * extensions of each kind of file, as Obsidian opens them.
 */

export type Kind = "folder" | "note" | "canvas" | "base" | "pdf" | "image" | "audio" | "video" | "other";

export interface KindInfo {
  id: Kind;
  /** What the settings call it */
  name: string;
  /** The extensions of its files, in small letters. Folders and other files have none. */
  extensions: readonly string[];
  /** The icon it comes with */
  icon: string;
}

export const KINDS: readonly KindInfo[] = [
  { id: "folder", name: "Folders", extensions: [], icon: "lucide-folder" },
  { id: "note", name: "Notes", extensions: ["md"], icon: "lucide-file-text" },
  { id: "canvas", name: "Canvases", extensions: ["canvas"], icon: "lucide-layout-dashboard" },
  { id: "base", name: "Bases", extensions: ["base"], icon: "lucide-table" },
  { id: "pdf", name: "PDFs", extensions: ["pdf"], icon: "lucide-book-open" },
  { id: "image", name: "Images", extensions: ["avif", "bmp", "gif", "jpeg", "jpg", "png", "svg", "webp"], icon: "lucide-image" },
  { id: "audio", name: "Audio", extensions: ["3gp", "flac", "m4a", "mp3", "oga", "ogg", "opus", "wav"], icon: "lucide-file-audio" },
  { id: "video", name: "Videos", extensions: ["mkv", "mov", "mp4", "ogv", "webm"], icon: "lucide-file-video" },
  { id: "other", name: "Other files", extensions: [], icon: "lucide-file" },
];

/** The icon that each kind comes with */
export const BUILT_IN_ICONS = Object.fromEntries(KINDS.map((kind) => [kind.id, kind.icon])) as Readonly<Record<Kind, string>>;

const KIND_OF_EXTENSION = new Map<string, Kind>(KINDS.flatMap((kind) => kind.extensions.map((extension) => [extension, kind.id] as const)));

export function isKind(value: string): value is Kind {
  return Object.hasOwn(BUILT_IN_ICONS, value);
}

/** An extension as it is kept: in small letters, without a dot */
export function normalizeExtension(text: string): string {
  return text.trim().replace(/^\.+/, "").toLowerCase();
}

/** The kind of a file, by its extension as it is kept */
export function kindOfExtension(extension: string): Kind {
  return KIND_OF_EXTENSION.get(extension) ?? "other";
}

/** The extensions in a text as `ts, .js tsx`, each once */
export function extensionsIn(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map(normalizeExtension).filter((extension) => extension !== ""))];
}
