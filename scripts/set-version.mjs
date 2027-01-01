import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Bump this token on each release, then run `npm run set-version`. */
export const TOKEN = "fr4";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function withToken(url, token) {
  const bare = url.replace(/\?v=[^"'&\s]*/g, "");
  return `${bare}?v=${token}`;
}

export function rewriteIndex(html, token = TOKEN) {
  return html.replace(
    /\b((?:href|src)=["'])([^"']+\.(?:css|js|svg))(?:\?v=[^"']*)?(["'])/g,
    (_, start, url, end) => `${start}${withToken(url, token)}${end}`,
  );
}

export function rewriteModule(source, token = TOKEN) {
  return source.replace(
    /(\bfrom\s+["'])(\.[^"']+\.js)(?:\?v=[^"']*)?(["'])/g,
    (_, start, url, end) => `${start}${withToken(url, token)}${end}`,
  );
}

export function setVersion(token = TOKEN) {
  const indexPath = path.join(root, "index.html");
  fs.writeFileSync(indexPath, rewriteIndex(fs.readFileSync(indexPath, "utf8"), token));

  const jsDir = path.join(root, "js");
  for (const name of fs.readdirSync(jsDir)) {
    if (!name.endsWith(".js")) continue;
    const filePath = path.join(jsDir, name);
    fs.writeFileSync(filePath, rewriteModule(fs.readFileSync(filePath, "utf8"), token));
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  setVersion(TOKEN);
  console.log(`Set asset version to ${TOKEN}`);
}
