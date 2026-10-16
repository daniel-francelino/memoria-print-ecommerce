import { readFileSync } from "node:fs";

const actionKeys = new Set(
  [...readFileSync("src/lib/shared/auth/actions.ts", "utf8").matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map(
    (item) => item[1],
  ),
);

const STATUS_WORDS = new Set([
  "draft",
  "confirmed",
  "in_progress",
  "delivering",
  "completed",
  "cancelled",
]);

const STORAGE = new Set(["localStorage", "sessionStorage"]);
const COMPARISONS = new Set(["===", "!==", "==", "!="]);

/**
 * Text that lives in more than one place becomes a constant (docs/auditorias/auditoria-enums-constantes.md):
 * permission keys (`Action`), react-query keys (`QueryKey`), order states (`OrderStatus`…) and the
 * browser storage (`readStored`/`writeStored`).
 */
export default {
  meta: { type: "suggestion", schema: [] },
  create(context) {
    const file = context.filename.split("\\").join("/");
    const isActions = file.endsWith("src/lib/shared/auth/actions.ts");
    const isStored = file.endsWith("src/lib/shared/stored.ts");
    return {
      Literal(node) {
        if (typeof node.value !== "string") return;
        if (!isActions && actionKeys.has(node.value)) {
          context.report({
            node,
            message:
              "Use the Action constant (lib/shared/auth/actions) instead of the permission text.",
          });
        }
        const parent = node.parent;
        if (
          parent.type === "BinaryExpression" &&
          COMPARISONS.has(parent.operator) &&
          STATUS_WORDS.has(node.value)
        ) {
          context.report({
            node,
            message: "Compare with the constant of the state (OrderStatus, Stage…), not with text.",
          });
        }
        if (
          parent.type === "ArrayExpression" &&
          parent.elements[0] === node &&
          parent.parent.type === "Property" &&
          parent.parent.key.name === "queryKey"
        ) {
          context.report({
            node,
            message: "Use QueryKey (lib/shared/query-keys) as the first element of a queryKey.",
          });
        }
      },
      Identifier(node) {
        if (isStored || !STORAGE.has(node.name)) return;
        context.report({
          node,
          message:
            "Use readStored/writeStored (lib/shared/stored), not the browser storage directly.",
        });
      },
    };
  },
};
