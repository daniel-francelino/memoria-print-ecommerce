import { isServiceRoleSource } from "./service-role-source.js";

const staticText = (node) => {
  if (!node) return undefined;
  if (node.type === "Literal") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0].value.cooked;
  }
  return undefined;
};

const MESSAGE =
  "The service role client may only be imported by lib/site/shop, lib/erp/payments/gateway, lib/erp/pod, lib/shared/jobs and routes/api.";

/** `import()` and `require()` of the service role client outside the allowed folders. */
export default {
  meta: { type: "problem", schema: [] },
  create(context) {
    const check = (node, source) => {
      if (isServiceRoleSource(staticText(source))) context.report({ node, message: MESSAGE });
    };
    return {
      ImportExpression: (node) => check(node, node.source),
      CallExpression: (node) => {
        const callee = node.callee;
        if (callee.type === "Identifier" && callee.name === "require") {
          check(node, node.arguments[0]);
        }
      },
    };
  },
};
