import { richDocSchema, type RichDoc, type RichNode } from "@/lib/shared/content/richtext";
import type { JsonValue, Language } from "@/lib/shared/content/types";

const DOC_MAX = 100_000;
const docSchema = richDocSchema(DOC_MAX);

export type BlockText = Record<Language, string>;
export type BlockDocs = Record<Language, JsonValue>;

export const blockText = (value: BlockText | null | undefined, language: Language): string =>
  value?.[language]?.trim() || value?.pt?.trim() || "";

export const blockDoc = (
  docs: BlockDocs | null | undefined,
  language: Language,
): RichDoc | null => {
  if (!docs) return null;
  const parsed = docSchema.safeParse(docs[language] ?? docs.pt);
  return parsed.success ? parsed.data : null;
};

const rememberPicture = (node: RichNode, into: Map<string, string>): void => {
  if (node.type !== "image" && node.type !== "imageText") return;
  const versionId = node.attrs?.["versionId"];
  const src = node.attrs?.["src"];
  if (typeof versionId === "string" && typeof src === "string") into.set(versionId, src);
};

const collectPictures = (nodes: RichNode[], into: Map<string, string>): void => {
  for (const node of nodes) {
    rememberPicture(node, into);
    if (node.content) collectPictures(node.content, into);
  }
};

export const pictureLookup = (doc: RichDoc | null) => {
  const pictures = new Map<string, string>();
  if (doc) collectPictures(doc.content, pictures);
  return (image: { versionId: string } | null | undefined): string | null =>
    image ? (pictures.get(image.versionId) ?? null) : null;
};
