// Checks that what lives twice (in the SQL and in the TypeScript) still says the same thing
// (docs/auditorias/auditoria-enums-constantes.md): permission keys, error codes, notification kinds and, when the
// local database is running, the CHECK lists of the status columns. Run it with
// `npm run check:consistency`; it also runs before every push.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = "supabase/migrations";
const problems = [];
const notes = [];

const migrations = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => readFileSync(join(MIGRATIONS, name), "utf8"));
const sql = migrations.join("\n");

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : /\.(ts|tsx)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );
const sourceFiles = walk("src/lib");
const sourceText = new Map(sourceFiles.map((file) => [file, readFileSync(file, "utf8")]));

const constantValues = (name) => {
  for (const text of sourceText.values()) {
    const match = text.match(new RegExp(`export const ${name} = \\{([\\s\\S]*?)\\} as const`));
    if (match) return [...match[1].matchAll(/:\s*"([^"]+)"/g)].map((item) => item[1]);
  }
  return null;
};

const constantValue = (name) => {
  for (const text of sourceText.values()) {
    const match = text.match(new RegExp(`export const ${name} = (\\d+);`));
    if (match) return match[1];
  }
  return null;
};

const difference = (left, right) => [...left].filter((item) => !right.has(item)).sort();
const report = (title, items) => {
  if (items.length > 0) problems.push(`${title}: ${items.join(", ")}`);
};

const actionsSource = readFileSync("src/lib/shared/auth/actions.ts", "utf8");
const tsActions = new Set(
  [...actionsSource.matchAll(/"([a-z_]+\.[a-z_]+)"/g)].map((item) => item[1]),
);

const sqlActions = new Set();
for (const migration of migrations) {
  for (const insert of migration.matchAll(
    /insert into public\.actions[^;]*?values([\s\S]*?)(?:on conflict|;)/g,
  )) {
    for (const row of insert[1].matchAll(/\(\s*'([a-z_]+\.[a-z_]+)'\s*,/g)) sqlActions.add(row[1]);
  }
}
const usedInSql = new Set(
  [...sql.matchAll(/has_action\(\s*'([a-z_]+\.[a-z_]+)'\s*\)/g)].map((item) => item[1]),
);
for (const kind of sql.matchAll(
  /\(\s*'[a-z_]+\.[a-z_]+'\s*,\s*'[^']*'\s*,\s*'([a-z_]+\.[a-z_]+)'/g,
)) {
  usedInSql.add(kind[1]);
}

report(
  "Permissions in the SQL (has_action) that the TypeScript does not list",
  difference(usedInSql, tsActions),
);
report(
  "Permissions in the TypeScript that no migration inserts into actions",
  difference(tsActions, sqlActions),
);
report(
  "Permissions inserted by the SQL that the TypeScript does not list",
  difference(sqlActions, tsActions),
);

const raised = new Set([...sql.matchAll(/raise exception '([a-z_0-9]+)'/g)].map((item) => item[1]));
const errorsSource = readFileSync("src/lib/shared/auth/errors.ts", "utf8");
const messagesBody = errorsSource.slice(errorsSource.indexOf("const messages"));
const messageKeys = new Set(
  [...messagesBody.matchAll(/^ {2}"?([a-z_0-9 ]+)"?:/gm)].map((item) => item[1]),
);
report(
  "Error codes raised by the SQL without a message in errors.ts",
  difference(raised, messageKeys),
);
const orphan = difference(messageKeys, raised).filter(
  (key) => !/(_uniq|_check|_key|_fkey|_pkey)$/.test(key) && !key.includes(" "),
);
if (orphan.length > 0)
  notes.push(`Messages that no SQL raises (TypeScript only?): ${orphan.join(", ")}`);

const notificationsSource = readFileSync("src/lib/shared/notifications/types.ts", "utf8");
const tsKinds = new Set(
  [
    ...(
      notificationsSource.match(/export const NotificationKind = \{([\s\S]*?)\} as const/)?.[1] ??
      ""
    ).matchAll(/:\s*"([^"]+)"/g),
  ].map((item) => item[1]),
);
const sqlKinds = new Set();
for (const migration of migrations) {
  for (const insert of migration.matchAll(
    /insert into public\.notification_kinds[^;]*?values([\s\S]*?)(?:on conflict|;)/g,
  )) {
    for (const row of insert[1].matchAll(/\(\s*'([a-z_]+\.[a-z_]+)'\s*,/g)) sqlKinds.add(row[1]);
  }
}
report(
  "Notification kinds in the SQL missing from NotificationKind",
  difference(sqlKinds, tsKinds),
);
report(
  "Notification kinds in NotificationKind that no migration inserts",
  difference(tsKinds, sqlKinds),
);
const kindActions = new Set();
for (const migration of migrations) {
  for (const insert of migration.matchAll(
    /insert into public\.notification_kinds[^;]*?values([\s\S]*?)(?:on conflict|;)/g,
  )) {
    for (const row of insert[1].matchAll(
      /\(\s*'[a-z_]+\.[a-z_]+'\s*,\s*'[^']*'\s*,\s*'([a-z_]+\.[a-z_]+)'/g,
    )) {
      kindActions.add(row[1]);
    }
  }
}
report(
  "Notification kinds that require a permission that does not exist",
  difference(kindActions, tsActions),
);

const serviceSource = readFileSync("src/lib/shared/supabase/service.server.ts", "utf8");
const serviceRpcNames = [
  ...(serviceSource.match(/export const ServiceRpc = \{([\s\S]*?)\} as const/)?.[1] ?? "").matchAll(
    /:\s*"([^"]+)"/g,
  ),
].map((item) => item[1]);
if (serviceRpcNames.length === 0)
  problems.push("ServiceRpc allowlist not found in service.server.ts");
const functionStatements = (verb, name) =>
  [
    ...sql.matchAll(
      new RegExp(
        String.raw`${verb}\s+on\s+function\s+public\.${name}\s*\([^)]*\)\s+(?:from|to)\s+([^;]+);`,
        "gi",
      ),
    ),
  ].map((item) => item[1].split(",").map((role) => role.trim().toLowerCase()));
for (const name of serviceRpcNames) {
  const created = new RegExp(
    String.raw`create\s+(?:or\s+replace\s+)?function\s+public\.${name}\s*\(`,
    "i",
  ).test(sql);
  if (!created) {
    notes.push(`ServiceRpc ${name} has no migration yet (expected until its batch).`);
    continue;
  }
  const revokes = functionStatements(String.raw`revoke\s+(?:all|execute)`, name).flat();
  const grants = functionStatements(String.raw`grant\s+execute`, name).flat();
  const missingRevokes = ["public", "anon", "authenticated"].filter(
    (role) => !revokes.includes(role),
  );
  if (missingRevokes.length > 0)
    problems.push(
      `ServiceRpc ${name}: no revoke from ${missingRevokes.join(", ")} in the migrations`,
    );
  if (!grants.includes("service_role"))
    problems.push(`ServiceRpc ${name}: no grant execute to service_role in the migrations`);
  const widened = grants.filter((role) => ["public", "anon", "authenticated"].includes(role));
  if (widened.length > 0)
    problems.push(`ServiceRpc ${name}: granted to ${[...new Set(widened)].join(", ")}`);
}

const CHECKED_COLUMNS = [
  ["orders", "status", "OrderStatus"],
  ["orders", "channel", "Channel"],
  ["orders", "priority", "Priority"],
  ["orders", "delivery_method", "DeliveryMethod"],
  ["orders", "payment_terms", "PaymentTerms"],
  ["order_items", "stage", "Stage"],
  ["order_tasks", "status", "TaskStatus"],
  ["products", "status", "ProductStatus"],
  ["products", "offer", "Offer"],
  ["product_variants", "supply", "Supply"],
  ["order_items", "supply", "Supply"],
  ["collections", "status", "CollectionStatus"],
  ["fairs", "status", "FairStatus"],
  ["fairs", "kind", "FairKind"],
  ["shop_render_daily", "kind", "RenderKind"],
  ["shop_render_daily", "actor", "RenderActor"],
  ["shop_render_daily", "source_class", "RenderSource"],
  ["shop_render_daily", "utm_source", "UtmSource"],
  ["shop_render_daily", "utm_medium", "UtmMedium"],
  ["shop_render_item_daily", "kind", "RenderItemKind"],
  ["shop_render_item_daily", "actor", "RenderActor"],
  ["shop_render_city_daily", "actor", "RenderActor"],
  ["shop_analytics_daily", "event", "AnalyticsCounterEvent"],
  ["shop_client_event_daily", "event", "ClientEvent"],
  ["shop_client_event_daily", "origin", "ClientEventOrigin"],
  ["shop_checkouts", "state", "CheckoutState"],
  ["pod_store_products", "state", "PodStoreState"],
  ["pod_store_products", "op", "PodStoreOp"],
  ["pod_store_variants", "connection_status", "PodStoreVariantConnection"],
  ["pod_store_events", "action", "PodStoreEventAction"],
  ["pod_store_events", "outcome", "PodStoreOutcome"],
];

const unpaidTs = new Set(
  [
    ...(sourceText.get(join("src/lib/erp/orders", "types.ts")) ?? "").matchAll(
      /UNPAID_ORDER_STATUSES[^=]*=\s*\[([\s\S]*?)\]/g,
    ),
  ].flatMap((match) => [...match[1].matchAll(/OrderStatus\.(\w+)/g)].map((item) => item[1])),
);
const unpaidTsValues = new Set(
  [...unpaidTs].map((key) => {
    const text = sourceText.get(join("src/lib/erp/orders", "types.ts")) ?? "";
    return text.match(new RegExp(`\\b${key}: "([^"]+)"`))?.[1] ?? key;
  }),
);
const unpaidSql = new Set(
  [
    ...sql.matchAll(/function public\.order_status_unpaid[\s\S]*?select p_status in \(([^)]*)\)/g),
  ].flatMap((match) => [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1])),
);
if (unpaidTsValues.size === 0 || unpaidSql.size === 0)
  problems.push("order_status_unpaid / UNPAID_ORDER_STATUSES not found");
else {
  report(
    "order_status_unpaid in the SQL but not in UNPAID_ORDER_STATUSES",
    difference(unpaidSql, unpaidTsValues),
  );
  report("UNPAID_ORDER_STATUSES not in order_status_unpaid", difference(unpaidTsValues, unpaidSql));
  report(
    "UNPAID_ORDER_STATUSES not in OrderStatus",
    difference(unpaidTsValues, new Set(constantValues("OrderStatus") ?? [])),
  );
}

const countryBuckets = constantValues("RenderCountryBucket");
if (!countryBuckets) problems.push("Constant RenderCountryBucket not found");
else
  for (const bucket of countryBuckets) {
    const accepted = /^[A-Z]{2}$/.test(bucket) || sql.includes(`country_code = '${bucket}'`);
    if (!accepted)
      problems.push(`RenderCountryBucket ${bucket}: not accepted by the country CHECK`);
  }

const cityBuckets = constantValues("RenderCityBucket");
if (!cityBuckets) problems.push("Constant RenderCityBucket not found");
else
  for (const bucket of cityBuckets)
    if (!sql.includes(`'${bucket}'`))
      problems.push(`RenderCityBucket ${bucket}: not used by the city SQL`);

const cityCap = constantValue("CITY_CAP_PER_COUNTRY_DAY");
if (!cityCap) problems.push("Constant CITY_CAP_PER_COUNTRY_DAY not found");
else if (!new RegExp(`k not like '~%'\\) < ${cityCap}\\b`).test(sql))
  problems.push(`CITY_CAP_PER_COUNTRY_DAY ${cityCap}: not the cap used by shop_city_count`);

const databaseContainer = () => {
  try {
    const names = execFileSync("docker", ["ps", "--format", "{{.Names}}"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).split("\n");
    return names.find((name) => name.startsWith("supabase_db_"));
  } catch {
    return undefined;
  }
};

const container = databaseContainer();
if (!container) {
  notes.push("CHECK lists not compared: the local database is not running (npx supabase start).");
} else {
  for (const [table, column, constant] of CHECKED_COLUMNS) {
    const values = constantValues(constant);
    if (!values) {
      problems.push(`Constant ${constant} not found for ${table}.${column}`);
      continue;
    }
    const definitions = execFileSync(
      "docker",
      [
        "exec",
        container,
        "psql",
        "-U",
        "postgres",
        "-At",
        "-c",
        `select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.${table}'::regclass and contype = 'c'`,
      ],
      { encoding: "utf8" },
    ).split("\n");
    const definition = definitions
      .filter((line) => line.includes(`(${column} = ANY`) || line.includes(`${column} = ANY`))
      .sort((left, right) => right.length - left.length)[0];
    if (!definition) {
      notes.push(`No CHECK list found on ${table}.${column}`);
      continue;
    }
    const sqlValues = new Set([...definition.matchAll(/'([^']+)'::text/g)].map((item) => item[1]));
    const missingInTs = difference(sqlValues, new Set(values));
    const missingInSql = difference(new Set(values), sqlValues);
    report(`${table}.${column}: in the CHECK but not in ${constant}`, missingInTs);
    report(`${table}.${column}: in ${constant} but not in the CHECK`, missingInSql);
  }
}

for (const note of notes) console.log(`note: ${note}`);
if (problems.length > 0) {
  console.error("\nInconsistencies between the SQL and the TypeScript:");
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}
console.log(
  "Consistent: permissions, error codes, notification kinds, ServiceRpc grants and CHECK lists.",
);
