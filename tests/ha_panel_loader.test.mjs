import assert from "node:assert/strict";
import test from "node:test";
import { bundleFromVersion } from "../ha-panel/ha-panel.js";

const baseUrl = "http://example.test/local/niimblue/";
const entry = "assets/ha.abc.js";

test("resolves the panel entry and stylesheets under the loader directory", () => {
  assert.deepEqual(bundleFromVersion({ js: entry, css: ["assets/style.x.css"] }, baseUrl), {
    js: `${baseUrl}${entry}`,
    css: [`${baseUrl}assets/style.x.css`],
  });
});

test("rejects versions without a string entry and an array of stylesheets", () => {
  assert.throws(() => bundleFromVersion({ css: [] }, baseUrl));
  assert.throws(() => bundleFromVersion({ js: 7, css: [] }, baseUrl));
  assert.throws(() => bundleFromVersion({ js: entry, css: "assets/style.x.css" }, baseUrl));
  assert.throws(() => bundleFromVersion({ js: entry, css: [7] }, baseUrl));
});

test("rejects absolute paths and paths with traversal in the entry and stylesheets", () => {
  const invalidPaths = ["https://example.test/x.js", "/abs.js", "../x.js", "assets/%2e%2e/x.js", "..\n/x.js"];

  for (const path of invalidPaths) {
    assert.throws(() => bundleFromVersion({ js: path, css: [] }, baseUrl));
    assert.throws(() => bundleFromVersion({ js: entry, css: [path] }, baseUrl));
  }
});
