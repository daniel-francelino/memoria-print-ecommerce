import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const [stack, command, ...flags] = process.argv.slice(2);
const stacks = ["dev", "test"];
const commands = ["up", "down", "reset", "seed", "logs", "psql", "status", "env", "test-db"];

if (!stacks.includes(stack) || !commands.includes(command)) {
  console.error(
    `Usage: node scripts/stack/stack.mjs <${stacks.join("|")}> <${commands.join("|")}> [--force] [--keep]`,
  );
  process.exit(2);
}

const envFile = join(root, "supabase", "stack", `${stack}.env`);
const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split("\n")
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
);
const container = `${env.STACK_NAME}-db`;
const compose = [
  "compose",
  "-p",
  env.STACK_NAME,
  "-f",
  join(root, "docker-compose.yml"),
  "-f",
  join(root, `docker-compose.${stack}.yml`),
  "--env-file",
  envFile,
];
const SEED_LEDGER = "public._stack_seeds";

function run(args, options = {}) {
  return spawnSync("docker", args, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, ...options });
}

function runInherit(args) {
  const result = run(args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function psql(sql, extra = []) {
  return run(
    [
      "exec",
      "-i",
      container,
      "psql",
      "-U",
      "supabase_admin",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-X",
      "-q",
      "-At",
      ...extra,
    ],
    { input: sql },
  );
}

function isUp() {
  const result = run(["inspect", "-f", "{{.State.Running}}", container]);
  return result.status === 0 && result.stdout.trim() === "true";
}

function requireUp() {
  if (!isUp()) {
    console.error(`The ${stack} stack is not running. Run: npm run stack:${stack}:up`);
    process.exit(1);
  }
}

function seedFiles(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function seed(force, only = []) {
  requireUp();
  const dir = join(root, "supabase", "seeders", "dev");
  const ensure = psql(
    `create table if not exists ${SEED_LEDGER} (name text primary key, applied_at timestamptz not null default now())`,
  );
  if (ensure.status !== 0) fail(ensure);
  const applied = new Set(
    psql(`select name from ${SEED_LEDGER}`).stdout.split("\n").filter(Boolean),
  );
  let count = 0;
  for (const name of seedFiles(dir).filter(
    (file) => only.length === 0 || only.some((prefix) => file.startsWith(prefix)),
  )) {
    if (applied.has(name) && !force) continue;
    const body = readFileSync(join(dir, name), "utf8");
    const sql = `begin;\n${body}\ninsert into ${SEED_LEDGER} (name) values ('${name}') on conflict (name) do update set applied_at = now();\ncommit;\n`;
    const result = psql(sql);
    if (result.status !== 0) fail(result, name);
    console.log(`[seed] ${name}`);
    count += 1;
  }
  console.log(
    count === 0
      ? "[seed] nothing new (use --force to run again)"
      : `[seed] ${count} file(s) applied`,
  );
}

function fail(result, label = "") {
  console.error(`${label ? `[${label}] ` : ""}${result.stderr || result.stdout}`);
  process.exit(1);
}

function printEnv() {
  const url = `http://127.0.0.1:${env.GATEWAY_PORT}`;
  console.log(
    [
      `VITE_SUPABASE_URL=${url}`,
      `VITE_SUPABASE_PUBLISHABLE_KEY=${env.ANON_KEY}`,
      `SUPABASE_URL=${url}`,
      `SUPABASE_SERVICE_ROLE_KEY=${env.SERVICE_ROLE_KEY}`,
      "STORAGE_PROVIDER=",
    ].join("\n"),
  );
}

function testDb(keep) {
  const wasUp = isUp();
  if (!wasUp) runInherit([...compose, "up", "-d", "--wait"]);
  seed(false);
  const dir = join(root, "supabase", "tests");
  const failed = [];
  const names = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  for (const name of names) {
    const result = psql(readFileSync(join(dir, name), "utf8"));
    const ok = result.status === 0;
    console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
    if (!ok) {
      failed.push(name);
      console.log((result.stderr || result.stdout).trim().split("\n").slice(-4).join("\n"));
    }
  }
  console.log(`\n${names.length - failed.length}/${names.length} SQL test files passed`);
  if (!keep && !wasUp) run([...compose, "down", "-v"], { stdio: "inherit" });
  process.exit(failed.length === 0 ? 0 : 1);
}

const force = flags.includes("--force");

switch (command) {
  case "up":
    runInherit([...compose, "up", "-d", "--wait"]);
    if (stack === "dev") seed(force);
    printEnv();
    break;
  case "down":
    runInherit([...compose, "down", ...(stack === "test" ? ["-v"] : [])]);
    break;
  case "reset":
    runInherit([...compose, "down", "-v"]);
    break;
  case "seed":
    seed(
      force,
      flags.filter((flag) => !flag.startsWith("--")),
    );
    break;
  case "logs":
    runInherit([...compose, "logs", "-f", "--tail", "100"]);
    break;
  case "psql":
    requireUp();
    runInherit(["exec", "-it", container, "psql", "-U", "supabase_admin", "-d", "postgres"]);
    break;
  case "status":
    runInherit([...compose, "ps"]);
    break;
  case "env":
    printEnv();
    break;
  case "test-db":
    testDb(flags.includes("--keep"));
    break;
}
