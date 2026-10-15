import { arrayMove } from "@dnd-kit/sortable";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Attribute } from "@/lib/erp/catalog/types";
import { ActiveStatus } from "@/lib/erp/catalog/types";

export type DraftOption = {
  key: string;
  id: string | null;
  name: string;
  shortCode: string;
  swatch: string;
  status: ActiveStatus;
};

export type DraftAttribute = {
  key: string;
  id: string | null;
  name: string;
  required: boolean;
  status: ActiveStatus;
  options: DraftOption[];
};

export type AttributeValues = Pick<DraftAttribute, "name" | "required">;
export type OptionValues = Pick<DraftOption, "name" | "shortCode" | "swatch">;

export const MAX_ATTRIBUTES = 6;

let counter = 0;
const newKey = () => `new-${++counter}`;

const toDraft = (attributes: Attribute[]): DraftAttribute[] =>
  attributes.map((attribute) => ({
    key: attribute.id,
    id: attribute.id,
    name: attribute.name,
    required: attribute.required,
    status: attribute.status,
    options: attribute.options.map((option) => ({
      key: option.id,
      id: option.id,
      name: option.name,
      shortCode: option.shortCode ?? "",
      swatch: option.swatch ?? "",
      status: option.status,
    })),
  }));

/** What gets compared and sent: no UI keys, trimmed text, in display order. */
const toPayload = (attributes: DraftAttribute[]) =>
  attributes.map((attribute) => ({
    id: attribute.id,
    name: attribute.name.trim(),
    required: attribute.required,
    status: attribute.status,
    options: attribute.options.map((option) => ({
      id: option.id,
      name: option.name.trim(),
      shortCode: option.shortCode.trim(),
      swatch: option.swatch.trim(),
      status: option.status,
    })),
  }));

const move = <T extends { key: string }>(items: T[], activeKey: string, overKey: string) => {
  const from = items.findIndex((item) => item.key === activeKey);
  const to = items.findIndex((item) => item.key === overKey);
  return from < 0 || to < 0 || from === to ? items : arrayMove(items, from, to);
};

/**
 * Local draft of the attributes and options of a category. Nothing is persisted here: the
 * category form sends `payload` on save, and `dirty` tells whether there is anything to send.
 */
export function useCategoryAttributes(initial: Attribute[]) {
  const [attributes, setAttributes] = useState<DraftAttribute[]>(() => toDraft(initial));

  // Re-sync with the server data after a save (or any reload that changes it).
  const signature = JSON.stringify(initial);
  useEffect(() => {
    setAttributes(toDraft(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const savedPayload = useMemo(
    () => JSON.stringify(toPayload(toDraft(initial))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature],
  );
  const payload = useMemo(() => toPayload(attributes), [attributes]);
  const dirty = JSON.stringify(payload) !== savedPayload;

  const patchAttribute = (key: string, patch: (item: DraftAttribute) => DraftAttribute) =>
    setAttributes((current) => current.map((item) => (item.key === key ? patch(item) : item)));

  return {
    attributes,
    payload,
    dirty,
    canAddAttribute: attributes.length < MAX_ATTRIBUTES,

    addAttribute: useCallback((values: AttributeValues) => {
      setAttributes((current) =>
        current.length >= MAX_ATTRIBUTES
          ? current
          : [
              ...current,
              { key: newKey(), id: null, status: ActiveStatus.Active, options: [], ...values },
            ],
      );
    }, []),
    updateAttribute: (key: string, values: Partial<AttributeValues & { status: ActiveStatus }>) =>
      patchAttribute(key, (item) => ({ ...item, ...values })),
    removeAttribute: (key: string) =>
      setAttributes((current) => current.filter((item) => item.key !== key)),
    moveAttribute: (activeKey: string, overKey: string) =>
      setAttributes((current) => move(current, activeKey, overKey)),

    addOption: (attributeKey: string, values: OptionValues) =>
      patchAttribute(attributeKey, (item) => ({
        ...item,
        options: [
          ...item.options,
          { key: newKey(), id: null, status: ActiveStatus.Active, ...values },
        ],
      })),
    updateOption: (
      attributeKey: string,
      key: string,
      values: Partial<OptionValues & { status: ActiveStatus }>,
    ) =>
      patchAttribute(attributeKey, (item) => ({
        ...item,
        options: item.options.map((option) =>
          option.key === key ? { ...option, ...values } : option,
        ),
      })),
    removeOption: (attributeKey: string, key: string) =>
      patchAttribute(attributeKey, (item) => ({
        ...item,
        options: item.options.filter((option) => option.key !== key),
      })),
    moveOption: (attributeKey: string, activeKey: string, overKey: string) =>
      patchAttribute(attributeKey, (item) => ({
        ...item,
        options: move(item.options, activeKey, overKey),
      })),
  };
}

export type CategoryAttributesDraft = ReturnType<typeof useCategoryAttributes>;
