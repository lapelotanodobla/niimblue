function resolveAsset(path, baseUrl) {
  if (
    typeof path !== "string" ||
    path.split("/").some((part) => !part || /[^\w.-]/.test(part) || part === "." || part === "..")
  ) {
    throw new Error("Invalid NiimBlue panel asset path");
  }
  return new URL(path, baseUrl).href;
}

/**
 * @param {unknown} json
 * @param {string} baseUrl
 * @returns {{ js: string, css: string[] }}
 */
export function bundleFromVersion(json, baseUrl) {
  if (!json || typeof json !== "object" || !("js" in json) || !("css" in json) || !Array.isArray(json.css)) {
    throw new Error("Invalid NiimBlue panel version");
  }

  return {
    js: resolveAsset(json.js, baseUrl),
    css: json.css.map((path) => resolveAsset(path, baseUrl)),
  };
}

if (typeof document !== "undefined") {
  const base = new URL(".", import.meta.url).href;
  const res = await fetch(base + "version.json", { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Unable to load the NiimBlue panel version (HTTP ${res.status})`);
  }

  const { js, css } = bundleFromVersion(await res.json(), base);
  for (const href of css) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.append(link);
  }
  await import(js);
}
