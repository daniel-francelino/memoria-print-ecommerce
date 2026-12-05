import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const envPath = join(root, ".env");
if (existsSync(envPath)) process.loadEnvFile(envPath);

const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!url || !key) {
  console.error("Missing SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const devEnv = Object.fromEntries(
  readFileSync(join(root, "supabase", "stack", "dev.env"), "utf8")
    .split("\n")
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);
const container = `${devEnv.STACK_NAME}-db`;
const OUT = join(root, "supabase", "seeders", "dev", "002_prod_snapshot.sql");
const PAGE = 1000;
const TAG = "$mp_snapshot_7f3a$";

const SKIPPED = new Set([
  "profiles",
  "profile_audit",
  "roles",
  "role_audit",
  "role_actions",
  "actions",
  "notification_kinds",
  "notifications",
  "notification_preferences",
  "media_shares",
  "media_share_grants",
  "media_share_events",
  "order_portal_links",
  "order_portal_grants",
  "order_portal_events",
  "payment_gateway_events",
  "payment_sessions",
  "payment_refund_lookup_attempts",
  "payment_reconcile_checks",
  "jobs",
  "rate_limit_hits",
  "shop_tracking_codes",
  "shop_waitlist",
  "shop_funnel_events",
  "shop_carts",
  "shop_cart_items",
  "shop_checkouts",
  "pod_events",
  "pod_event_reprocess_log",
  "print_file_access_log",
]);

const PLACEHOLDER = "[anonimizado]";

const FREE_TEXT = {
  customer_audit: ["note"],
  dispute_evidence_reviews: ["note"],
  order_art_versions: ["decision_message", "decided_by_name"],
  order_attachments: ["note"],
  order_messages: ["body", "customer_name"],
  order_chat_settings: ["customer_name"],
  order_quote_responses: ["message", "customer_name"],
  order_reference_links: ["note"],
  orders: ["notes", "cancel_reason", "blocked_reason"],
  order_items: ["description", "briefing"],
  sale_items: ["description"],
  sales: ["void_reason", "zero_reason"],
  expenses: ["description", "void_reason"],
  order_status_log: ["reason"],
  cost_revisions: ["reason"],
  stock_movements: ["reason"],
  payments: ["reason"],
  receivable_adjustments: ["reason"],
  purchase_lines: ["description"],
  site_custom_requests: ["message", "internal_note", "name"],
  return_requests: ["reason", "decision_note"],
  return_request_events: ["note"],
  pod_exceptions: ["note"],
  pod_reprints: ["note"],
  purchases: ["notes"],
  purchase_receipts: ["note"],
  fairs: ["notes", "access_notes", "final_notes", "contact"],
  pos_sessions: ["close_note"],
  suppliers: ["contact_name", "notes", "address", "tax_id"],
};

const JSON_ADDRESS = {
  orders: ["delivery_address"],
  pod_orders: ["ship_to"],
  payments: ["method_detail"],
};

function pad(n) {
  return String(n + 1).padStart(4, "0");
}

function scrubJson(value) {
  if (typeof value === "string") return "Exemplo";
  if (Array.isArray(value)) return value.map(scrubJson);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubJson(v)]));
  return value;
}

function anonymizeCustomer(row, index) {
  const n = pad(index);
  return {
    ...row,
    name: `Cliente ${n}`,
    email: row.email ? `cliente.${n}@example.com` : null,
    phone: row.phone ? `+351 900 ${n.slice(0, 3)} ${n.slice(-3)}` : null,
    address_recipient: row.address_recipient ? `Cliente ${n}` : null,
    address_line1: row.address_line1 ? `Rua Exemplo ${index + 1}` : null,
    address_line2: null,
    postal_code: row.postal_code ? "0000-000" : null,
    source_ref: null,
    notes: null,
  };
}

function anonymizeSupplier(row, index) {
  const n = pad(index);
  return {
    ...row,
    email: row.email ? `fornecedor.${n}@example.com` : null,
    phone: row.phone ? `+351 910 ${n.slice(0, 3)} ${n.slice(-3)}` : null,
  };
}

function scrubRows(table, rows) {
  let result = rows;
  if (table === "customers") result = result.map(anonymizeCustomer);
  if (table === "suppliers") result = result.map(anonymizeSupplier);
  const text = FREE_TEXT[table] ?? [];
  const json = JSON_ADDRESS[table] ?? [];
  if (text.length === 0 && json.length === 0) return result;
  return result.map((row) => {
    const next = { ...row };
    for (const column of text)
      if (next[column] !== null && next[column] !== undefined) next[column] = PLACEHOLDER;
    for (const column of json)
      if (next[column] !== null && next[column] !== undefined)
        next[column] = scrubJson(next[column]);
    return next;
  });
}

function devQuery(sql) {
  const result = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "supabase_admin",
      "-d",
      "postgres",
      "-At",
      "-F",
      "|",
      "-X",
      "-q",
    ],
    {
      input: sql,
      encoding: "utf8",
      maxBuffer: 1 << 26,
    },
  );
  if (result.status !== 0) {
    console.error(
      `Could not read the schema from the dev stack (${container}). Run: npm run stack:dev:up`,
    );
    process.exit(1);
  }
  return result.stdout.split("\n").filter(Boolean);
}

const tables = devQuery(
  "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not like '\\_%' order by 1",
).filter((name) => !SKIPPED.has(name));

const primaryKeys = Object.fromEntries(
  devQuery(
    `select tc.table_name, string_agg(k.column_name, ',' order by k.ordinal_position)
       from information_schema.table_constraints tc
       join information_schema.key_column_usage k on k.constraint_name = tc.constraint_name and k.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.constraint_type = 'PRIMARY KEY'
      group by tc.table_name`,
  ).map((line) => line.split("|")),
);

const generatedColumns = {};
for (const line of devQuery(
  "select table_name, column_name from information_schema.columns where table_schema = 'public' and is_generated = 'ALWAYS'",
)) {
  const [table, column] = line.split("|");
  (generatedColumns[table] ??= new Set()).add(column);
}

async function fetchPage(table, from) {
  const order = primaryKeys[table] ? `&order=${primaryKeys[table]}` : "";
  return fetch(`${url}/rest/v1/${table}?select=*${order}`, {
    method: "GET",
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      range: `${from}-${from + PAGE - 1}`,
      "range-unit": "items",
    },
  });
}

async function pull(table) {
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const response = await fetchPage(table, from);
    if (!response.ok) return { error: `HTTP ${response.status}` };
    const page = await response.json();
    rows.push(...page);
    if (page.length < PAGE) return { rows };
  }
}

const PRELUDE = `set session_replication_role = replica;

create function pg_temp.mp_load(t text, data jsonb) returns void language plpgsql as $f$
declare
  cols text;
begin
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = t and c.is_generated = 'NEVER' and (data -> 0) ? c.column_name;
  execute format(
    'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)',
    t, cols, cols, t
  ) using data;
end $f$;
`;

const POSTLUDE = `
do $f$
declare
  r record;
begin
  for r in
    select c.table_name as t, c.column_name as col
      from information_schema.columns c
      join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
     where c.table_schema = 'public' and x.table_type = 'BASE TABLE' and c.is_identity = 'YES'
  loop
    execute format(
      'select setval(pg_get_serial_sequence(%L, %L), greatest(coalesce((select max(%I) from public.%I), 0), 1))',
      'public.' || r.t, r.col, r.col, r.t
    );
  end loop;
end $f$;

set session_replication_role = origin;
`;

writeFileSync(OUT, PRELUDE);
const loaded = [];
const summary = [];
for (const table of tables) {
  const result = await pull(table);
  if (result.error) {
    summary.push(`${table}: skipped (${result.error})`);
    continue;
  }
  loaded.push(table);
  if (result.rows.length === 0) {
    summary.push(`${table}: 0 rows`);
    continue;
  }
  const rows = scrubRows(table, result.rows).map((row) =>
    Object.fromEntries(
      Object.entries(row).filter(([column]) => !generatedColumns[table]?.has(column)),
    ),
  );
  appendFileSync(
    OUT,
    `select pg_temp.mp_load('${table}', ${TAG}${JSON.stringify(rows)}${TAG}::jsonb);\n`,
  );
  summary.push(`${table}: ${rows.length} rows`);
}

const truncate = `truncate ${loaded.map((table) => `public.${table}`).join(", ")} restart identity cascade;\n`;
const body = readFileSync(OUT, "utf8");
const marker = "$f$;\n";
const cut = body.indexOf(marker) + marker.length;
writeFileSync(OUT, `${body.slice(0, cut)}\n${truncate}${body.slice(cut)}${POSTLUDE}`);

console.log(summary.join("\n"));
console.log(`\nSkipped on purpose: ${[...SKIPPED].join(", ")}`);
console.log(`Written: ${OUT}`);
