/** Names for the entries of a downloaded `.zip` (see docs/partilha-multimedia.md). */

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

/** One path segment that is safe on every system: no separators, no `..`, no control characters. */
export const safeSegment = (raw: string, fallback = "ficheiro") => {
  const clean = raw
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, "_")
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  return (clean || fallback).slice(0, 200);
};

/** The name a file is downloaded with: the original name, or its title plus the right extension. */
export const downloadNameOf = (file: {
  originalName: string | null;
  title: string;
  mime: string;
}) => {
  const extension = EXTENSIONS[file.mime];
  const base = file.originalName ?? (extension ? `${file.title}.${extension}` : file.title);
  return safeSegment(base);
};

/**
 * Keeps entry paths unique: a repeated path gets ` (2)`, ` (3)`… before the extension. Call it once
 * per entry, in order, on the same `used` set.
 */
export const uniquePath = (used: Set<string>, path: string) => {
  let candidate = path;
  if (used.has(candidate.toLowerCase())) {
    const slash = path.lastIndexOf("/");
    const dir = slash >= 0 ? path.slice(0, slash + 1) : "";
    const name = slash >= 0 ? path.slice(slash + 1) : path;
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : "";
    for (let n = 2; used.has(candidate.toLowerCase()); n += 1) {
      candidate = `${dir}${stem} (${n})${extension}`;
    }
  }
  used.add(candidate.toLowerCase());
  return candidate;
};

/** `<label>-AAAA-MM-DD.zip` */
export const zipNameOf = (label: string, now = new Date()) =>
  `${safeSegment(label, "multimedia")}-${now.toISOString().slice(0, 10)}.zip`;
