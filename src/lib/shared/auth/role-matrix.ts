import type { ActionInfo } from "./types";

const byKey = (catalog: ActionInfo[]) => new Map(catalog.map((action) => [action.key, action]));

/** Adds the actions (and, transitively, everything they require) to the selection. */
export const grant = (selected: Set<string>, keys: string[], catalog: ActionInfo[]) => {
  const index = byKey(catalog);
  const next = new Set(selected);
  const queue = [...keys];

  for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
    if (next.has(key) || !index.has(key)) continue;
    next.add(key);
    queue.push(...(index.get(key)?.requires ?? []));
  }
  return next;
};

/** Removes the actions and, transitively, every selected action that depends on them. */
export const revoke = (selected: Set<string>, keys: string[], catalog: ActionInfo[]) => {
  const next = new Set(selected);
  const queue = [...keys];

  for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
    if (!next.delete(key)) continue;
    for (const action of catalog) {
      if (next.has(action.key) && action.requires.includes(key)) queue.push(action.key);
    }
  }
  return next;
};

export const groupByModule = (catalog: ActionInfo[]) => {
  const groups = new Map<string, ActionInfo[]>();
  for (const action of catalog) {
    const list = groups.get(action.module) ?? [];
    list.push(action);
    groups.set(action.module, list);
  }
  return [...groups.entries()];
};
