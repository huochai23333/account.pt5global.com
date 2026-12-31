// Standalone DB tests. Reads schema (never rows) from the local Global container.
// Test inputs, mutations and new migrations only reach a fresh, isolated container.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const source = "supabase_db_pt5-dropshipping";
const token = randomUUID();
const label = "pt5.credit-test=" + token;
const tests = import.meta.dirname;
const requestedPath = process.argv
  .find((arg) => arg.startsWith("--migration="))
  ?.slice("--migration=".length);
const migrationPath = requestedPath
  ? resolve(requestedPath)
  : resolve(
      tests,
      "../../../../PT5-dropshipping-supabase/supabase/migrations/20261230113000_pt5_credit_facility.sql",
    );
const migration = readFileSync(migrationPath, "utf8").replace(/^\uFEFF/, "");
const publication = readFileSync(
  join(dirname(migrationPath), "20261230120254_publish_pt5_credit_agreement.sql"),
  "utf8",
).replace(/^\uFEFF/, "");
const registration = readFileSync(
  join(dirname(migrationPath), "20261231051528_restrict_credit_to_registered_customers.sql"),
  "utf8",
).replace(/^\uFEFF/, "");
const directory = readFileSync(
  join(dirname(migrationPath), "20261231062720_show_only_registered_credit_customers.sql"),
  "utf8",
).replace(/^\uFEFF/, "");
const priority = readFileSync(
  join(dirname(migrationPath), "20261231071037_prioritize_credit_directory_reviews.sql"),
  "utf8",
).replace(/^\uFEFF/, "");
const data = "/var/lib/postgresql/data";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sqlFile = (name) =>
  readFileSync(join(tests, name), "utf8").replace(/^\uFEFF/, "");
const shell = (args, input) => {
  const p = spawnSync("docker", args, {
    input,
    encoding: "utf8",
    timeout: 90000,
    maxBuffer: 50 * 1024 * 1024,
    windowsHide: true,
  });
  if (p.status !== 0) {
    throw new Error(
      [p.error?.message, p.stdout?.slice(-1500), p.stderr?.slice(-3500)]
        .filter(Boolean)
        .join("\n"),
    );
  }
  return p.stdout;
};
const inspect = (container) => JSON.parse(shell(["inspect", container]))[0];
const clientArgs = (container) => [
  "exec",
  "-i",
  "-e",
  "PGPASSWORD=postgres",
  container,
  "psql",
  "-XqAt",
  "-v",
  "ON_ERROR_STOP=1",
  "-h",
  "127.0.0.1",
  "-U",
  "supabase_admin",
  "-d",
  "postgres",
];
const psql = (container, input) => shell(clientArgs(container), input).trim();
function verify(id) {
  const state = inspect(id);
  assert.equal(state.Id, id);
  assert.equal(state.Config.Labels["pt5.credit-test"], token);
  assert.equal(state.HostConfig.NetworkMode, "none");
  assert.equal(Object.keys(state.HostConfig.PortBindings ?? {}).length, 0);
  assert.ok(Object.hasOwn(state.HostConfig.Tmpfs ?? {}, data));
  assert.equal(
    state.Mounts.some((mount) => mount.Type === "bind"),
    false,
  );
}

// Hold an actual RPC uncommitted. Only release it after the second PostgreSQL
// backend is confirmed blocked by that exact transaction.
async function checkRace(id, setup, first, second) {
  const running = [];
  function start(label, sql) {
    const client = spawn("docker", clientArgs(id), {
      windowsHide: true,
      timeout: 30000,
    });
    const session = { client, log: "", done: null, status: undefined };
    running.push(session);
    session.done = new Promise((resolve) => {
      for (const stream of [client.stdout, client.stderr])
        stream.on("data", (chunk) => {
          session.log += chunk;
        });
      client.on("error", (err) => {
        session.log += err.message;
      });
      client.once("close", (status) => {
        session.status = status;
        resolve();
      });
    });
    client.stdin.write(
      setup +
        "\nset local lock_timeout='20s'; set local application_name='credit_" +
        label +
        "';\n" +
        sql +
        "\n\\echo ready\n",
    );
    return session;
  }
  async function wait(session, predicate) {
    for (let n = 0; n < 65; n++) {
      assert.equal(session.status, undefined, session.log);
      if (predicate()) return;
      await delay(100);
    }
    throw new Error("Two-session synchronization timed out. " + session.log);
  }
  try {
    const holder = start("holder", first);
    await wait(holder, () => holder.log.includes("ready"));
    const other = start("other", second);
    await wait(
      other,
      () =>
        psql(
          id,
          `
      select exists(select from pg_stat_activity a join pg_stat_activity b
        on b.pid=any(pg_blocking_pids(a.pid))
        where a.application_name='credit_other' and b.application_name='credit_holder'
        and a.wait_event_type='Lock');`,
        ) === "t",
    );
    holder.client.stdin.end("commit;\n");
    other.client.stdin.end("commit;\n");
    for (const session of running) {
      await session.done;
      assert.equal(session.status, 0, session.log);
      assert.match(session.log, /ready/);
    }
  } finally {
    for (const session of running) session.client.stdin.end();
    await Promise.all(running.map((session) => session.done));
  }
}

const global = inspect(source);
assert.equal(
  global.Config.Labels["com.supabase.cli.project"],
  "pt5-dropshipping",
);
let schema = shell([
  "exec",
  "-e",
  "PGPASSWORD=postgres",
  global.Id,
  "pg_dump",
  "-h",
  "127.0.0.1",
  "-U",
  "supabase_admin",
  "-d",
  "postgres",
  "--schema-only",
]);
const roleQuery = "select json_agg(rolname) from pg_roles;";
const roles = JSON.parse(psql(global.Id, roleQuery));
const marker = "GRANT ALL ON FUNCTION graphql_public.graphql(";
if (
  schema.includes(marker) &&
  !schema.includes("CREATE FUNCTION graphql_public.graphql(")
) {
  const definition = psql(
    global.Id,
    "select pg_get_functiondef('graphql_public.graphql(text,text,jsonb,jsonb)'::regprocedure);",
  );
  schema = schema.replace(marker, () => definition + ";\n" + marker);
}
const target = shell([
  "run",
  "--detach",
  "--rm",
  "--pull=never",
  "--network",
  "none",
  "--label",
  label,
  "--env",
  "POSTGRES_PASSWORD=postgres",
  "--env",
  "POSTGRES_DB=postgres",
  "--env",
  "PGDATA=" + data,
  "--tmpfs",
  data,
  global.Image,
]).trim();
assert.match(target, /^[a-f0-9]{64}$/);
let keep = false;
try {
  verify(target);
  for (let n = 0; n < 70; n++) {
    try {
      if (psql(target, "select 1;") === "1") break;
    } catch (err) {
      if (n === 69) throw err;
    }
    await delay(600);
  }
  psql(
    target,
    "alter system set cron.launch_active_jobs = off;select pg_reload_conf();",
  );
  await delay(500);
  assert.equal(psql(target, "show cron.launch_active_jobs;"), "off");
  const existing = JSON.parse(psql(target, roleQuery));
  const createRoles = roles
    .filter((r) => !existing.includes(r))
    .map((r) => 'create role "' + r.replaceAll('"', '""') + '" nologin;')
    .join("\n");
  // Remove bootstrap schemas only inside our newly created disposable container.
  verify(target);
  const prepare = `
    do $$ declare r record; begin
      for r in select pubname from pg_publication loop execute format('drop publication %I',r.pubname); end loop;
      for r in select extname from pg_extension where extname<>'plpgsql' loop execute format('drop extension %I cascade',r.extname); end loop;
      for r in select nspname from pg_namespace where nspname !~ '^pg_' and nspname<>'information_schema' loop execute format('drop schema %I cascade',r.nspname); end loop;
    end $$;
    create schema public authorization postgres;
  `;
  psql(target, createRoles + "\n" + prepare + "\n" + schema);
  assert.equal(
    psql(
      target,
      "select (select count(*) from auth.users), (select count(*) from public.wholesale_orders), (select count(*) from cron.job where active), (select count(*) from net.http_request_queue);",
    ),
    "0|0|0|0",
  );
  console.log("Isolated schema-only Global clone ready.");
  psql(target, sqlFile("fixtures.sql"));
  console.log("Synthetic test accounts, teams and orders loaded.");
  console.log("Migration", migrationPath);
  psql(target, "set role postgres;\n" + migration);
  // Verify both stages of the release with synthetic documents only.
  verify(target);
  const setupDraft = sqlFile("setup.sql").replace("{{AGREEMENT_BASE64}}", "");
  psql(target, setupDraft + `
    do $$ begin
      assert not (pg_temp.snap(6)->>'agreement_ready')::boolean;
      perform pg_temp.act(6,'apply','{}'::jsonb,'credit_agreement_pending');
      perform pg_temp.jwt(6);
      assert not credit_private.file_access(pg_temp.ref('a',6)||'/'||gen_random_uuid()||'/signature.png','upload');
      assert not exists(select from credit_private.applications);
    end $$;
    rollback;
  `);
  console.log("PASS draft agreement blocks applications and private uploads");
  verify(target);
  psql(target, "set role postgres;\n" + publication);
  psql(target, setupDraft + `
    do $$ begin
      assert (pg_temp.snap(6)->>'agreement_ready')::boolean;
    end $$;
    rollback;
  `);
  console.log("PASS confirmed agreement is available after publication");
  verify(target);
  psql(target, "set role postgres;\n" + registration);
  console.log("Applied registered-customer credit restriction.");
  verify(target);
  psql(target, "set role postgres;\n" + directory);
  console.log("Applied registered-only credit directory.");
  verify(target);
  psql(target, "set role postgres;\n" + priority);
  console.log("Applied credit directory priority.");
  if (!process.argv.includes("--skip-tests")) {
    const { creditAgreement } =
      await import("../../../lib/credit-agreement.ts");
    const contract = Buffer.from(creditAgreement).toString("base64");
    const setup = sqlFile("setup.sql").replace(
      "{{AGREEMENT_BASE64}}",
      contract,
    );
    const suite = readdirSync(tests)
      .filter((name) => name.endsWith(".test.sql"))
      .sort();
    assert.ok(suite.length);
    for (const name of suite) {
      console.log(
        name,
        psql(target, setup + "\n" + sqlFile(name) + "\nrollback;"),
      );
    }
    const races = sqlFile("concurrency.sql").split(/^-- @session.*$/m);
    const initialize = races.shift();
    assert.equal(races.length, 8);
    psql(target, setup + "\n" + initialize + "\ncommit;");
    while (races.length)
      await checkRace(target, setup, races.shift(), races.shift());
    assert.equal(
      psql(
        target,
        `
        select (select count(*) from credit_private.draws where status='approved'),
          (select count(*) from credit_private.invoices),
          (select sum(paid_principal) from credit_private.invoices),
          (select count(*) from credit_private.repayments),
          (select count(*) from credit_private.receipts);`,
      ),
      "1|1|55.00|1|3",
    );
    console.log(
      "PASS concurrent reservations, competing approvals, duplicate repayment and registration removal",
    );
  }
  keep = process.argv.includes("--keep");
  if (keep)
    console.log(
      "Isolated DB retained (docker stop after local review):",
      target,
    );
} finally {
  if (!keep) {
    verify(target);
    shell(["stop", "--time", "5", target]);
  }
}
