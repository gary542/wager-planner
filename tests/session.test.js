import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { restoreState } from "../js/storage.js";
import { snapshotTemplate } from "../js/templates.js";

const pin = "002145";
const replacement = "058237";
const host = "127.0.0.1";

async function fixture(t, php) {
  const dir = mkdtempSync(join(tmpdir(), "wager-test-"));
  const probe = createServer().listen(0, host);
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const base = `http://${host}:${port}`;
  let server;
  async function stop() {
    if (server && server.exitCode == null && !server.signalCode) {
      const closed = once(server, "close");
      server.kill();
      await closed;
    }
  }
  t.after(async () => {
    await stop();
    rmSync(dir, { recursive: true, force: true });
  });
  async function restart() {
    await stop();
    server = spawn(php || process.execPath, php ? ["-S", host + ":" + port] : ["server.js"], {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, HOST: host, PORT: port, WAGER_DATA_DIR: dir, WAGER_PIN: pin },
      stdio: "ignore",
    });
    for (let i = 0; i < 100; i++) {
      if (server.exitCode != null) break;
      const res = await fetch(base, { headers: { Connection: "close" } }).catch(() => null);
      if (res?.ok) {
        await res.text();
        return;
      }
      await delay(25);
    }
    throw new Error("Server failed to start");
  }

  await restart();
  async function request(action, expected, fields = {}, cookie = "") {
    const res = await fetch(base + "/api.php", {
      method: "POST",
      headers: { "X-Planner": "1", "Content-Type": "application/json", Cookie: cookie, Connection: "close" },
      body: JSON.stringify({ action, ...fields }),
    });
    assert.equal(res.status, expected, action);
    const body = await res.json();
    if (res.status !== 200) assert.equal(body.data, undefined);
    const header = res.headers.get("set-cookie");
    if (action === "login" && expected === 200) {
      assert.match(header, /HttpOnly/i);
      assert.match(header, /SameSite=Strict/i);
    }
    return { ...body, cookie: header?.split(";")[0] };
  }
  return { request, restart };
}

for (const php of [null, ...(process.env.TEST_PHP ? [process.env.TEST_PHP] : [])]) {
  const name = php ? "PHP" : "Node";
  test(name + " protects the planner and resumes a saved snapshot after logout and restart", async (t) => {
    const { request, restart } = await fixture(t, php);
    await request("open", 401);
    await request("save", 401);
    await request("login", 400, { pin: "12345" });
    await request("login", 400, { pin: "12345a" });
    await request("login", 401, { pin: "111111" });
    const signed = await request("login", 200, { pin });
    assert.equal(signed.data, null);
    const data = restoreState(null);
    const day = data.days[data.selectedDate];
    data.days[data.selectedDate] = snapshotTemplate(day, day.activeTemplateId);
    data.position = { scrollY: 533, overlay: { open: true, mutedIds: [] }, form: { home: "Draft" } };
    const save = { data, writeId: "a".repeat(32), revision: 0 };
    await request("save", 400, { ...save, data: {} }, signed.cookie);
    assert.equal((await request("save", 200, save, signed.cookie)).revision, 1);
    // A retried save that lost its response must not create a second revision.
    assert.equal((await request("save", 200, save, signed.cookie)).revision, 1);
    await request("save", 409, { ...save, writeId: "b".repeat(32) }, signed.cookie);
    assert.deepEqual((await request("open", 200, {}, signed.cookie)).data, data);
    await request("logout", 200, {}, signed.cookie);
    await request("open", 401, {}, signed.cookie);
    await restart();
    const fresh = await request("login", 200, { pin });
    assert.deepEqual(fresh.data, data);
    assert.equal(fresh.revision, 1);
    const another = await request("login", 200, { pin });
    await request("change", 401, { pin: "111111", next: replacement }, fresh.cookie);
    const changed = await request("change", 200, { pin, next: replacement }, fresh.cookie);
    await request("open", 401, {}, another.cookie);
    await request("open", 401, {}, fresh.cookie);
    await request("open", 200, {}, changed.cookie);
    await request("login", 401, { pin });
    await restart();
    assert.deepEqual((await request("login", 200, { pin: replacement })).data, data);
  });

  test(name + " temporarily pauses login after five incorrect passcodes", async (t) => {
    const { request } = await fixture(t, php);
    for (let i = 0; i < 4; i++) await request("login", 401, { pin: "123456" });
    const paused = await request("login", 429, { pin: "123456" });
    assert.ok(paused.wait > 0);
    await request("login", 429, { pin });
  });
}
