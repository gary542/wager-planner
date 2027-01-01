import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOKEN } from "../scripts/set-version.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function tokenOf(url) {
  const match = url.match(/\?v=([^"'&\s]+)$/);
  return match ? match[1] : null;
}

describe("cache-busting version token", () => {
  it("puts the current token on every index.html asset and every js import", () => {
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    const assets = [...html.matchAll(/\b(?:href|src)=["']([^"']+\.(?:css|js|svg)(?:\?[^"']*)?)["']/g)].map(
      (match) => match[1],
    );
    assert.ok(assets.length >= 3, "index.html should reference the stylesheet, script, and icon");
    for (const asset of assets) {
      assert.equal(tokenOf(asset), TOKEN, `${asset} should use ?v=${TOKEN}`);
    }

    const jsDir = path.join(root, "js");
    for (const name of fs.readdirSync(jsDir)) {
      if (!name.endsWith(".js")) continue;
      const source = fs.readFileSync(path.join(jsDir, name), "utf8");
      const imports = [...source.matchAll(/\bfrom\s+["'](\.[^"']+)["']/g)].map((match) => match[1]);
      for (const specifier of imports) {
        assert.equal(
          tokenOf(specifier),
          TOKEN,
          `${name} import ${specifier} should use ?v=${TOKEN}`,
        );
      }
    }
  });
});
