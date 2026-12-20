import { copyFile, readFile, writeFile } from "node:fs/promises";

const dist = new URL("../dist-ha/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL(".vite/manifest.json", dist), "utf8"));
const entry = "src/ha_panel.ts";
const seen = new Set();
const css = new Set();

function collectCss(key) {
  if (seen.has(key)) {
    return;
  }
  seen.add(key);

  const chunk = manifest[key];
  if (!chunk) {
    throw new Error(`Missing Vite manifest entry: ${key}`);
  }

  for (const dependency of chunk.imports ?? []) {
    collectCss(dependency);
  }
  for (const stylesheet of chunk.css ?? []) {
    css.add(stylesheet);
  }
}

collectCss(entry);
const version = { js: manifest[entry].file, css: [...css] };

await copyFile(new URL("../ha-panel/ha-panel.js", import.meta.url), new URL("ha-panel.js", dist));
await writeFile(new URL("version.json", dist), JSON.stringify(version, null, 2) + "\n");
