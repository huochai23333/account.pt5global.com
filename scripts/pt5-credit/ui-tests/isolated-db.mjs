import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { resolve } from "node:path";

const roles = {
  administrator: 1,
  manager: 2,
  other: 3,
  salesman: 4,
  finance: 5,
  client: 6,
  client7: 7,
};
const actor = (role) => {
  assert(Object.hasOwn(roles, role));
  return "6a000000-0000-4000-8000-00000000000" + roles[role];
};
function run(cmd, args, input) {
  const res = spawnSync(cmd, args, {
    input,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    timeout: 120000,
    windowsHide: true,
  });
  if (res.status !== 0)
    throw new Error(
      [res.error?.message, res.stderr, res.stdout.slice(-250)]
        .filter(Boolean)
        .join("\n"),
    );
  return res.stdout.trim();
}
function text(value) {
  if (value == null) return "null";
  return (
    "convert_from(decode('" +
    Buffer.from(String(value)).toString("hex") +
    "','hex'),'UTF8')"
  );
}
const rpc = {
  credit_directory: (p) =>
    "public.credit_directory(" +
    text(p.p_search ?? "") +
    "," +
    text(p.p_applied ?? false) +
    "::boolean," +
    text(p.p_offset ?? 0) +
    "::int," +
    text(p.p_limit ?? 20) +
    "::int)",
  credit_customers: (p) =>
    "public.credit_customers(" +
    text(p.p_search ?? "") +
    "," +
    text(p.p_limit ?? 50) +
    "::int)",
  credit_snapshot: (p) =>
    "public.credit_snapshot(" + text(p.p_customer) + "::uuid)",
  credit_orders: (p) =>
    "public.credit_orders(" +
    text(p.p_kind) +
    ",array[" +
    p.p_ids.map(text).join(",") +
    "]::uuid[])",
  credit_action: (p) =>
    "public.credit_action(" +
    text(p.p_customer) +
    "::uuid," +
    text(p.p_action) +
    "," +
    text(JSON.stringify(p.p_data)) +
    "::jsonb)",
  credit_documents: (p) =>
    "public.credit_documents(" +
    text(p.p_id) +
    "::uuid," +
    text(p.p_event) +
    ")",
};
export function isolated() {
  const runner = resolve(import.meta.dirname, "../tests/run-credit-db.mjs");
  const result = run(process.execPath, [runner, "--skip-tests", "--keep"]);
  const id = result.match(/Isolated DB retained .*: ([a-z0-9]{64})$/)?.[1];
  assert.match(id, /^[a-f0-9]{64}$/);
  function verify() {
    const state = JSON.parse(run("docker", ["inspect", id]))[0];
    assert.equal(state.Id, id);
    assert.match(state.Config.Labels["pt5.credit-test"], /^[a-f0-9-]{36}$/);
    assert.equal(state.HostConfig.NetworkMode, "none");
    assert(state.HostConfig.AutoRemove);
    assert(Object.hasOwn(state.HostConfig.Tmpfs, "/var/lib/postgresql/data"));
    assert(!state.Mounts.some((m) => m.Type === "bind"));
  }
  verify();
  const sql = (query) =>
    run(
      "docker",
      [
        "exec",
        "-i",
        "-e",
        "PGPASSWORD=postgres",
        id,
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
      ],
      query,
    );
  const asActor = (role, query) => {
    const uid = actor(role);
    const actual =
      role === "other" ? "manager" : role === "client7" ? "client" : role;
    const claims = JSON.stringify({
      sub: uid,
      role: "authenticated",
      app_metadata: { role: actual, status: "active" },
      email: "credit" + roles[role] + "@example.invalid",
    });
    return sql(
      "begin; set local role authenticated; set local request.jwt.claim.role = 'authenticated'; set local request.jwt.claims = '" +
        claims +
        "'; set local request.jwt.claim.sub = '" +
        uid +
        "';\n" +
        query +
        ";\ncommit;",
    );
  };
  // Real storage policies see object metadata only. No documents are persisted
  // on disk, linked to a bucket outside the clone, or sent over the network.
  const blobs = new Map();
  const log = [];
  function dispatch(role, { method, params: p }) {
    const entry = { role, method, action: p.p_action };
    log.push(entry);
    try {
      let data;
      if (method === "getUser")
        data = { user: { id: actor(role), email: role + "@example.invalid" } };
      else if (Object.hasOwn(rpc, method)) {
        data = JSON.parse(asActor(role, "select " + rpc[method](p)));
      } else {
        assert.equal(p.bucket, "credit-evidence");
        const key = text(p.path);
        if (method === "upload") {
          assert.equal(Buffer.from(p.data, "base64").length, p.size);
          const meta = text(JSON.stringify({ size: p.size, mimetype: p.type }));
          asActor(
            role,
            "insert into storage.objects(bucket_id,name,owner,owner_id,metadata) values ('credit-evidence'," +
              key +
              ",auth.uid(),auth.uid()::text," +
              meta +
              "::jsonb)",
          );
          blobs.set(p.path, p);
          data = { path: p.path };
        } else if (method === "download") {
          assert.equal(
            asActor(
              role,
              "select count(*) from storage.objects where bucket_id='credit-evidence' and name=" +
                key,
            ),
            "1",
          );
          data = blobs.get(p.path);
          assert(data);
        } else if (method === "remove") {
          for (const path of p.paths) {
            asActor(
              role,
              "delete from storage.objects where bucket_id='credit-evidence' and name=" +
                text(path),
            );
            blobs.delete(path);
          }
          data = [];
        } else throw new Error("Unknown method " + method);
      }
      return { data, error: null };
    } catch (e) {
      entry.failure = e.message.split("\n")[0].slice(0, 160);
      console.error("Transport failed:", entry);
      return { data: null, error: { message: entry.failure } };
    }
  }
  console.log(
    result
      .split("\n")
      .filter((line) => !line.startsWith("Isolated DB retained"))
      .join("\n"),
  );
  return {
    dispatch,
    log,
    inspect: (query) => sql("begin read only;\n" + query + ";\ncommit;"),
    close() {
      blobs.clear();
      verify();
      run("docker", ["stop", "--time", "5", id]);
      assert.equal(run("docker", ["ps", "-aq", "--filter", "id=" + id]), "");
      console.log("Verified disposable DB removal.");
    },
  };
}
