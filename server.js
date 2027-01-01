import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 3000;
const privateDir = path.resolve(process.env.WAGER_DATA_DIR || path.join(os.homedir(), ".wager-planner"));
const accountFile = path.join(privateDir, "account.json");
const dataFile = path.join(privateDir, "planner.json");
const sessions = new Map();
const lifetime = 12 * 60 * 60 * 1000;
const validPin = (value) => typeof value === "string" && /^[0-9]{6}$/.test(value);

function writePrivate(file, value) {
  const tmp = file + "." + randomBytes(8).toString("hex");
  try {
    fs.writeFileSync(tmp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function hashPin(pin, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(pin, salt, 64).toString("hex") };
}

fs.mkdirSync(privateDir, { recursive: true, mode: 0o700 });
if (!fs.existsSync(accountFile)) {
  const pin = process.env.WAGER_PIN ?? String(randomInt(1000000)).padStart(6, "0");
  if (!validPin(pin)) throw new Error("WAGER_PIN must be six digits.");
  writePrivate(accountFile, { ...hashPin(pin), failures: 0, until: 0 });
  if (!process.env.WAGER_PIN) {
    const keyFile = path.join(privateDir, "initial-code.txt");
    fs.writeFileSync(keyFile, pin + "\n", { mode: 0o600 });
    console.log("Your private starter passcode is in", keyFile);
  }
}
const account = JSON.parse(fs.readFileSync(accountFile, "utf8"));
let current = fs.existsSync(dataFile)
  ? JSON.parse(fs.readFileSync(dataFile, "utf8"))
  : { revision: 0, data: null };

function respond(res, status, body = { ok: status === 200 }) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

// This is the single-process Node server. The shared-hosting ZIP implements
// the same JSON contract in api.php, with a lock for parallel PHP workers.
async function api(req, res) {
  if (req.method !== "POST" || req.headers["x-planner"] !== "1" ||
      req.headers["content-type"]?.split(";")[0] !== "application/json") return respond(res, 403);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8388608) return respond(res, 413);
    chunks.push(chunk);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return respond(res, 400);
  }
  if (!body || typeof body !== "object") return respond(res, 400);
  const { action, pin, next, data, writeId, revision } = body;
  const token = req.headers.cookie?.match(/(?:^|;\s*)wager_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const attr = "Path=/; HttpOnly; SameSite=Strict" + (process.env.WAGER_SECURE === "1" ? "; Secure" : "");
  for (const [id, expiry] of sessions) {
    if (expiry <= Date.now()) sessions.delete(id);
  }
  if (action === "logout") {
    sessions.delete(token);
    res.setHeader("Set-Cookie", `wager_session=; Max-Age=0; ${attr}`);
    return respond(res, 200);
  }
  if (action !== "login" && !sessions.has(token)) return respond(res, 401);
  if (action === "login" || action === "change") {
    if (account.until > Date.now()) return respond(res, 429, { wait: Math.ceil((account.until - Date.now()) / 1000) });
    if (!validPin(pin) || (action === "change" && !validPin(next))) return respond(res, 400);
    if (!timingSafeEqual(Buffer.from(hashPin(pin, account.salt).hash, "hex"), Buffer.from(account.hash, "hex"))) {
      if (++account.failures >= 5) {
        account.failures = 0;
        account.until = Date.now() + 60000;
      }
      writePrivate(accountFile, account);
      return respond(res, account.until > Date.now() ? 429 : 401, { wait: 60 });
    }
    const updated = { ...(action === "change" ? hashPin(next) : account), failures: 0, until: 0 };
    writePrivate(accountFile, updated);
    Object.assign(account, updated);
    if (action === "change") {
      sessions.clear();
      fs.rmSync(path.join(privateDir, "initial-code.txt"), { force: true });
    }
    sessions.delete(token);
    const fresh = randomBytes(32).toString("hex");
    sessions.set(fresh, Date.now() + lifetime);
    res.setHeader("Set-Cookie", `wager_session=${fresh}; ${attr}`);
    if (action === "change") return respond(res, 200);
  }
  if (action === "open" || action === "login") return respond(res, 200, current);
  if (action !== "save" || data?.version !== 3 || !data.days || Array.isArray(data.days) ||
      typeof data.days !== "object" || typeof data.selectedDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(data.selectedDate) ||
      typeof writeId !== "string" || !/^[a-f0-9]{32}$/.test(writeId)) return respond(res, 400);
  if (writeId === current.writeId) return respond(res, 200, { revision: current.revision });
  if (revision !== current.revision) return respond(res, 409);
  const saved = { revision: revision + 1, data, writeId };
  writePrivate(dataFile, saved);
  current = saved;
  return respond(res, 200, { revision: saved.revision });
}

const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  const url = req.url.split("?")[0];
  if (url === "/api.php") return api(req, res).catch(() => respond(res, 500, { error: "storage" }));
  const file = url === "/" ? "/index.html" : url;
  if (!["GET", "HEAD"].includes(req.method) || !/^\/(index\.html|favicon\.svg|css\/styles\.css|js\/[a-zA-Z]+\.js)$/.test(file)) {
    return respond(res, 404);
  }
  fs.readFile(path.join(root, file), (error, data) => {
    if (error) return respond(res, 404);
    res.writeHead(200, {
      "Content-Type": types[path.extname(file)] + "; charset=utf-8",
      "Cache-Control": "no-cache",
    });
    res.end(req.method === "HEAD" ? undefined : data);
  });
});

server.listen(port, process.env.HOST || "127.0.0.1", () => {
  console.log(`Wager planner running at http://127.0.0.1:${port}`);
});
