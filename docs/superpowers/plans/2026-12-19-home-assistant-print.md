# NiimBlue: Print through Home Assistant — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Print via Home Assistant" path to NiimBlue and run NiimBlue as an HA sidebar panel, so labels print through hass-niimbot from any room.

**Architecture:**
- **HA code:** HA-specific logic lives in a pure module, `src/utils/home_assistant_core.ts`, tested with `node --test`, plus a small store module, `src/stores/home_assistant.ts`.
- **Print dialog:** it renders each page as today and sends each page's PNG to `niimbot.print` as a `dlimg` data URL.
- **Panel:** a second Vite entry, `src/ha_panel.ts`, defines the `<niimblue-panel>` custom element HA embeds.
- **Loader:** a fixed loader, `ha-panel/ha-panel.js`, imports the hashed bundle named in an uncached `version.json`.

**Tech Stack:** Svelte 5 (runes), Vite, TypeScript, fabric.js, `@mmote/niimbluelib` 0.50.0, Node 24 (`node --test` with native type stripping), HA `panel_custom`.

**Spec:** `docs/superpowers/specs/2026-12-19-home-assistant-print-design.md` (branch `homelab`). Read it first.

## Global Constraints

- **Branches:**
  - Code work happens on branch `ha-print`, created from upstream `origin/dev` (MultiMote/niimblue).
  - `ha-print` must contain **no house details**: no entity ids, IPs, hostnames or `bonanno`.
  - The spec, the plan and the deploy files live only on `homelab`.
  - `homelab` = `ha-print` merged + house files.
- **Git identity and remotes:**
  - Repo-local identity: `user.name lapelotanodobla`, `user.email lapelotanodobla@users.noreply.github.com`, `commit.gpgsign false`. It is already set in `~/Developer/niimblue`.
  - Push to the fork `lapelotanodobla/niimblue` through the `github-alt` ssh alias: `git@github-alt:lapelotanodobla/niimblue.git`.
  - End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Behaviour and style:**
  - Behaviour outside HA must not change. Every HA control renders only when `$haPrinter !== undefined`.
  - Follow upstream style:
    - Prettier as configured.
    - No reformatting of untouched lines.
    - Svelte 5 runes, as in neighbouring code.
    - New strings go in `src/locale/dicts/en.json` only, under the existing key style.
    - Placeholders are `{name}`, filled with `.replace("{name}", …)`.
- **Must pass before every commit on `ha-print`:**
  - `npm run sv-check`
  - `npm run lint`
  - `npm run check-locales`
  - `npm test` (added in Task 1)
- **Pure-module rules:** `home_assistant_core.ts` and `ha-panel/ha-panel.js` must have no `$/` imports, no runtime imports, and no TS enums, namespaces or parameter properties. Node runs them directly.
- **The HA call:** `niimbot.print` service data is
  `{ payload: [{type:"dlimg", x:0, y:0, xsize:W, ysize:H, url:"data:image/png;base64,…"}], width:W, height:H, copies, density, label_type }`.
  - Target: `{ device_id }`.
  - It is always called with `returnResponse = true`, so failures arrive as rejected promises.
  - Never send `rotate`. Rotation is done in the browser.
- **`printDirection: "left"`:** rotate the canvas 90° clockwise before encoding. That matches niimbluelib `CanvasImageSource.getPixelColor`: output pixel (x, y) = source pixel (col y, row H-1-x). Output size is H×W.
- **HA side:**
  - HA host: `root@192.168.10.100`. Config is in git at `/config`; packages are in `/config/packages/`. Validate with `ha core check`.
  - Restart HA **once**, in Task 5 only. The owner approved that restart.
  - Printer device id `affe9a7d0c08e6d63385427fdce8e8d6`, model `B1_PRO`. These go on the homelab branch and in tests only as fake data; on `ha-print` use fake ids.

## Review Focus

1. **Label DPI differs from printer DPI** (new labels default to 203; the B1 Pro is 300). Expect a visible warning in the print dialog, never a silent wrong-size print. *Task 3, warning test in its checklist; Task 5 E2E check.*
2. **HA rejects the job** (printer off or out of range, image wider than the printhead, density out of range). Expect HA's own message in the dialog's red error box, the dialog back to idle, and no stuck "printing" state. *Task 1: `printImageViaHa` rejects with HA's message; Task 3 E2E.*
3. **Several pages or copies** (CSV batch). Expect one service call per page with `copies = quantity`, and the remaining pages stop after the first error. *Task 3.*
4. **Cache.** After a redeploy, browsers and the iPhone app holding a 31-day-cached `ha-panel.js` must still load the new bundle. *Task 4: loader test plus a fetch of `version.json` with `no-store`.*
5. **Outside HA** (normal build or hosted site). Expect no HA button, no HA errors in the console, and no new localStorage keys. *Task 4 verification.*

---

### Task 1: Fork, branch, baseline, and the pure HA module

**Files:**
- Create: `src/utils/home_assistant_core.ts`
- Create: `tests/home_assistant_core.test.mjs`
- Modify: `package.json` (add `"test": "node --test tests/"` to scripts)

**Interfaces:**
- Produces (exact):

```ts
export interface HassEntityEntry { entity_id: string; platform?: string; device_id?: string | null }
export interface HassDeviceEntry { id: string; name?: string | null; name_by_user?: string | null; model?: string | null }
export interface HassLike {
  entities?: Record<string, HassEntityEntry>;
  devices?: Record<string, HassDeviceEntry>;
  themes?: { darkMode?: boolean };
  callService(domain: string, service: string, serviceData?: Record<string, unknown>,
    target?: Record<string, unknown>, notifyOnError?: boolean, returnResponse?: boolean): Promise<unknown>;
}
export interface HaPrinter { deviceId: string; name: string; model?: string }
export interface HaPrintImage { dataUrl: string; width: number; height: number }
export interface HaPrintOptions { copies: number; density: number; labelType: number }
export function listNiimbotPrinters(hass: HassLike): HaPrinter[];
export function buildPrintServiceData(image: HaPrintImage, opts: HaPrintOptions): Record<string, unknown>;
export function printImageViaHa(hass: HassLike, printer: HaPrinter, image: HaPrintImage, opts: HaPrintOptions): Promise<void>;
export function haErrorMessage(err: unknown): string;
```

- [ ] **Step 1: Set up the fork and branch.**
  - Run `gh repo fork MultiMote/niimblue --clone=false` as lapelotanodobla. Check with `gh auth status`; switch with `gh auth switch -u lapelotanodobla` if needed.
  - `git remote add fork git@github-alt:lapelotanodobla/niimblue.git`
  - `git checkout -b ha-print origin/dev`
  - `npm ci`
- [ ] **Step 2: Record the baseline.** Run `npm run sv-check; npm run lint; npm run check-locales; npm run build`. Write down any failures that already exist. Later tasks must not add to them.
- [ ] **Step 3: Write the failing tests** in `tests/home_assistant_core.test.mjs`. Use `node:test` and `node:assert/strict`, and import from `../src/utils/home_assistant_core.ts`.
  - `listNiimbotPrinters`:
    - Entities: `sensor.a` (platform niimbot, device `d1`), `sensor.b` (niimbot, `d1`), `light.x` (hue, `d2`), `sensor.c` (niimbot, `device_id: null`).
    - Devices: `d1` `{name:"Niimbot 1A511B", name_by_user:null, model:"B1_PRO"}`.
    - Expect `[{deviceId:"d1", name:"Niimbot 1A511B", model:"B1_PRO"}]`.
  - `name_by_user` beats `name`.
  - Two printers come back sorted by name.
  - `{}` (no entities, no devices) gives `[]`.
  - `buildPrintServiceData({dataUrl:"data:image/png;base64,AA==", width:354, height:283}, {copies:2, density:3, labelType:1})` deep-equals:
    `{payload:[{type:"dlimg",x:0,y:0,xsize:354,ysize:283,url:"data:image/png;base64,AA=="}], width:354, height:283, copies:2, density:3, label_type:1}`, and has no `rotate` key.
  - `printImageViaHa` with a fake hass that records its arguments: one call `("niimbot","print", <buildPrintServiceData result>, {device_id:"d1"}, false, true)`.
  - `printImageViaHa` with `callService` rejecting `{code:"service_validation_error", message:"Image width 600px exceeds the 576px printhead"}` rejects with an `Error` whose `message` is exactly that text.
  - `haErrorMessage`:
    - `new Error("x")` gives `"x"`;
    - `{message:"y"}` gives `"y"`;
    - `"z"` gives `"z"`;
    - `42` gives `"Unknown error from Home Assistant"`.
- [ ] **Step 4: Run the tests.** `npm test`. Expected: FAIL (module missing).
- [ ] **Step 5: Implement** `src/utils/home_assistant_core.ts` with the interfaces above.
- [ ] **Step 6: Run the tests again.** `npm test`. Expected: PASS. Also run sv-check and lint; expected: no new failures.
- [ ] **Step 7: Commit** on `ha-print`: `feat: Home Assistant print helpers (hass-niimbot)`. Push with `git push -u fork ha-print`.

### Task 2: HA stores and printer model data

**Files:**
- Create: `src/stores/home_assistant.ts`

**Interfaces:**
- Consumes: Task 1 (`HassLike`, `HaPrinter`, `listNiimbotPrinters`).
- Produces:

```ts
export const hass: Writable<HassLike | undefined>;            // set only by the HA panel
export const haPrinters: Readable<HaPrinter[]>;               // [] when hass undefined
export const haSelectedPrinterId: Writable<string | undefined>; // persisted in localStorage "ha_printer_id"
export const haPrinter: Readable<HaPrinter | undefined>;      // selected if present in haPrinters, else first, else undefined
export function startHaPrinterMetaSync(): void;               // called only by ha_panel.ts
```

- [ ] **Step 1: Implement the stores.**
  - Use `svelte/store`.
  - Persist `haSelectedPrinterId` with plain `localStorage` get and set under `"ha_printer_id"`. Do not use the zod-persisted helper; it's a plain string.
- [ ] **Step 2: Implement `startHaPrinterMetaSync()`.**
  - Subscribe to `haPrinter` and `connectionState`.
  - When `connectionState !== "connected"`, set `printerMeta` to:
    - `getPrinterMetaByModel(p.model as PrinterModel)` when `p?.model` is present;
    - otherwise `undefined`.
  - Never touch `printerMeta` while Bluetooth is connected.
  - Guard so a second call does nothing.
- [ ] **Step 3: Check.** `npm run sv-check && npm run lint`. Expected: no new failures. Nothing imports this module yet, so behaviour is unchanged.
- [ ] **Step 4: Commit.** `feat: Home Assistant printer stores`.

### Task 3: Print dialog and quick-print through HA

**Files:**
- Modify: `src/components/dialogs/PrintPreview.svelte`
  - script: add `onPrintViaHa`;
  - the `printNow` block near line 453;
  - the warnings area near line 508;
  - the footer buttons near lines 925–945.
- Modify: `src/components/LabelDesigner.svelte` (quick Print `disabled` near line 630)
- Modify: `src/utils/canvas_utils.ts` (add `static rotated90Clockwise(src: HTMLCanvasElement): HTMLCanvasElement`)
- Modify: `src/locale/dicts/en.json`

**Interfaces:**
- Consumes: Task 1 (`printImageViaHa`, `haErrorMessage`); Task 2 (`hass`, `haPrinter`, `haPrinters`, `haSelectedPrinterId`).
- Existing: `LabelPropsUtils.getDpi(printerInfo, printerMeta)` and `DPI_DPMM` from `$/defaults`.

- [ ] **Step 1: Add the `en.json` keys**, exact text:
  - `"preview.print.ha": "Print via Home Assistant"`
  - `"preview.ha.printer": "Printer"`
  - `"preview.ha.unknown_model": "Unknown printer model in Home Assistant; label size and density limits may be wrong"`
  - `"preview.dpi_mismatch": "Label is {label} DPI but the printer is {printer} DPI, so it will print at the wrong size. Change it in the label settings."`
- [ ] **Step 2: Add `CanvasUtils.rotated90Clockwise`.**
  - It returns a new canvas H×W.
  - Draw with `translate(H, 0)`, then `rotate(Math.PI / 2)`, then `drawImage(src, 0, 0)`.
- [ ] **Step 3: Add `onPrintViaHa`** in PrintPreview.
  - Set `printState = "printing"` and `error = ""`.
  - For each page:
    - `await generatePreviewData(page)`;
    - `canvas = labelProps.printDirection === "left" ? CanvasUtils.rotated90Clockwise(previewCanvas) : previewCanvas`;
    - set `printProgress = { progressType: "print", percents: Math.floor((page / pagesTotal) * 100) }`;
    - `await printImageViaHa($hass!, $haPrinter!, { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height }, { copies: params.quantity, density: params.density, labelType: params.labelType })`.
  - On error: `error = haErrorMessage(e)`, then stop the loop.
  - Finally: `printState = "idle"`. If `printNow && !error`, call `modalRef.hide()`.
  - Do not touch `$printerClient` in this function.
- [ ] **Step 4: Update the `printNow` block.**
  - Keep the existing Bluetooth branch first.
  - Add `else if (printNow && $haPrinter && $disconnected && printState === "idle") onPrintViaHa();`.
- [ ] **Step 5: Add the footer and warnings.** All of this is inside `{#if $haPrinter}`, except the DPI warning.
  - In the footer, before the system-printer button:
    - a `select.form-select` bound to `$haSelectedPrinterId`, shown only when `$haPrinters.length > 1`, labelled `preview.ha.printer`;
    - a `btn btn-primary` with `MdIcon icon="print"` and `preview.print.ha`, `disabled={printState !== "idle"}`, `onclick={onPrintViaHa}`.
  - In the warnings area, `text-warning` rows for:
    - `$haPrinter && !$printerMeta`: show `preview.ha.unknown_model`.
    - **DPI mismatch, for every connection type:** when `$printerMeta || $printerInfo?.resolutionClass !== undefined || $printerInfo?.capabilities?.printheadDpi !== undefined` and `labelProps.dpmm !== DPI_DPMM[LabelPropsUtils.getDpi($printerInfo, $printerMeta)]`.
      - Show `preview.dpi_mismatch` with `{label}` = `Math.round(labelProps.dpmm * 25.4)` and `{printer}` = the getDpi value.
- [ ] **Step 6: Enable quick Print with HA.** In LabelDesigner, set the quick Print button to `disabled={$connectionState !== "connected" && !$haPrinter}`.
- [ ] **Step 7: Check.** `npm run sv-check && npm run lint && npm run check-locales && npm test`. Expected: no new failures.
- [ ] **Step 8: Check outside HA.**
  - `npm run dev`, open the app, open Preview.
  - Expected: no HA button, no select, no new console errors.
  - With no printer connected, the DPI warning does not show.
- [ ] **Step 9: Commit.** `feat: print via Home Assistant from the print dialog`.

### Task 4: HA panel entry, opt-in build and cache-proof loader

**Files:**
- Create: `src/app_start.ts`
  - It holds the current contents of `src/index.ts` as `export const startApp = (target: HTMLElement) => …`: style imports, `configureFabric()`, then `initI18n()`, then `mount(App, { target })`.
- Modify: `src/index.ts`. It becomes `startApp(document.getElementById("app")!)`, and its default export is unchanged.
- Create: `src/ha_panel.ts`
- Create: `ha-panel/ha-panel.js` (the hand-written loader, never bundled)
- Create: `tools/ha-panel-postbuild.mjs`
- Modify: `vite.config.ts` (a `mode === "ha"` branch only)
- Modify: `package.json`: add `"build-ha": "vite build --mode ha && node tools/ha-panel-postbuild.mjs"`
- Modify: `.gitignore` (add `dist-ha`)
- Test: `tests/ha_panel_loader.test.mjs`

**Interfaces:**
- Consumes: Task 2 (`hass`, `startHaPrinterMetaSync`).
- Produces:
  - The custom element `niimblue-panel`, with property setter `hass`.
  - The `dist-ha/` layout: `ha-panel.js`, `version.json` = `{"js":"assets/<entry>.js","css":["assets/<x>.css",…]}`, plus `assets/`.
  - From `ha-panel/ha-panel.js`: `export function bundleFromVersion(json: unknown, baseUrl: string): { js: string; css: string[] }`.

- [ ] **Step 1: Write the failing loader tests**, importing `../ha-panel/ha-panel.js`.
  - `bundleFromVersion({js:"assets/ha.abc.js", css:["assets/style.x.css"]}, "http://h/local/niimblue/")` gives `{js:"http://h/local/niimblue/assets/ha.abc.js", css:["http://h/local/niimblue/assets/style.x.css"]}`.
  - It throws for each of: a missing `js`; a non-string `js`; `js` of `"https://evil/x.js"`, `"/abs.js"` or `"../x.js"`; and a `css` entry with any of those forms.
  - Importing the module under Node must not fetch anything. Top-level loading runs only when `typeof document !== "undefined"`.
- [ ] **Step 2: Run.** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement the loader.**
  - When there is a `document`:
    - `const base = new URL(".", import.meta.url).href`;
    - `const res = await fetch(base + "version.json", { cache: "no-store" })`;
    - call `bundleFromVersion`;
    - append a `<link rel="stylesheet">` for each CSS file;
    - `await import(js)`.
  - The top-level await makes HA create the element only after the bundle has defined it.
- [ ] **Step 4: Run.** `npm test`. Expected: PASS.
- [ ] **Step 5: Create `app_start.ts` and update `index.ts`.** Then `npm run dev` and check the normal app still loads.
- [ ] **Step 6: Write `src/ha_panel.ts`.**
  - `class NiimbluePanel extends HTMLElement`.
  - Its `set hass(h)`:
    - `hass.set(h)`;
    - `document.documentElement.setAttribute("data-bs-theme", h.themes?.darkMode ? "dark" : "light")`;
    - on the first call only: `startHaPrinterMetaSync()`, then `startApp(this)`.
  - Its `connectedCallback` sets `style.display = "block"` and `style.minHeight = "100vh"`.
  - Register it with `if (!customElements.get("niimblue-panel")) customElements.define(…)`.
- [ ] **Step 7: Update `vite.config.ts`.**
  - Use the config-function form. When `mode === "ha"`, set:
    - `base: "./"`;
    - `build.outDir: "dist-ha"`;
    - `build.manifest: true`;
    - `build.rollupOptions.input: "src/ha_panel.ts"`.
  - Keep the existing `manualChunks` and `chunkFileNames`.
  - Every other mode must give exactly today's config.
- [ ] **Step 8: Write `tools/ha-panel-postbuild.mjs`.**
  - Read `dist-ha/.vite/manifest.json` and find the entry for `src/ha_panel.ts`.
  - `js` = the entry's `file`.
  - `css` = the union of `css` from the entry and, recursively, its `imports` chunks.
  - Copy `ha-panel/ha-panel.js` to `dist-ha/ha-panel.js`.
  - Write `dist-ha/version.json` last.
- [ ] **Step 9: Verify the builds.**
  - Run `npm run build-ha`. Expected:
    - `dist-ha/ha-panel.js` matches the source loader;
    - `version.json` names files that exist;
    - no `index.html` is required.
  - Run `npm run build`. Expected: `dist/` has the same file names as the Task 1 baseline (hashes may differ), and no `ha-panel.js`.
- [ ] **Step 10: Run all checks.** `npm run sv-check && npm run lint && npm run check-locales && npm test`.
- [ ] **Step 11: Commit and push.** `feat: run NiimBlue as a Home Assistant panel (opt-in build-ha)`, then push to `fork ha-print`.

### Task 5: Docs (upstream), then deploy and end-to-end check (homelab)

**Files:**
- Modify (on `ha-print`):
  - `README.md`: a new section, "Running inside Home Assistant". It covers:
    - requires hass-niimbot;
    - `npm run build-ha`;
    - copy `dist-ha/*` to `<config>/www/niimblue/`;
    - a `panel_custom` YAML example with `module_url: /local/niimblue/ha-panel.js`, `embed_iframe: true`, `name: niimblue-panel`;
    - the DPI note.
  - `CHANGELOG.md`: one line under a new top heading, `# Unreleased`.
- Create (on `homelab` only):
  - `deploy-ha.sh`
  - `ha/labels.yaml`, a copy of what goes in `/config/packages/labels.yaml`

- [ ] **Step 1: Write the README and CHANGELOG** on `ha-print`. Commit `docs: Home Assistant panel`. Push.
- [ ] **Step 2: Merge into homelab.** `git checkout homelab && git merge --no-ff ha-print`.
- [ ] **Step 3: Write `deploy-ha.sh`.** It must:
  - run `set -euo pipefail`, `npm ci`, `npm run build-ha`;
  - `rsync -a --delete --exclude version.json dist-ha/ root@192.168.10.100:/config/www/niimblue/`;
  - then `scp dist-ha/version.json …`, so `version.json` is written last;
  - print the deployed `version.json`.
  - It never touches HA config.
- [ ] **Step 4: Write and install `ha/labels.yaml`.** It's the spec's YAML, with `module_url: /local/niimblue/ha-panel.js`. Then:
  - copy it to `/config/packages/labels.yaml`;
  - `ha core check` (expected: valid);
  - `git -C /config add packages/labels.yaml && git -C /config commit -m "Labels panel (NiimBlue)"`.
- [ ] **Step 5: Deploy and restart.** Run `./deploy-ha.sh`, then restart HA **once** (`ha core restart`). Wait until `ha core info` reports running.
- [ ] **Step 6: Run the spec's checks 3–7.**
  - **Check 3, no paper.** In the Labels panel, make a label, open the print dialog, and confirm the printer shows and no unknown-model warning appears. In the browser console, call `niimbot.print` with `preview: true` using the same service data, then compare `image.niimbot_1a511b_last_label_made` with the editor.
  - **Check 4, one real print.** Make a new label, 30×24 mm at 203 dpi; the DPI warning must show. Switch it to 300 dpi, giving 354×283 px, with an arrow and text. Print once via HA. Read `sensor.niimbot_1a511b_labels_remaining`: expected 1 lower, `error_count` unchanged. Ask the owner how the label came out.
  - **Check 5, devices.** The HA iPhone app opens Labels. The Mac browser works in light and dark HA themes.
  - **Check 6, error path.** Turn the printer off and press Print. Expected: HA's error shows in the red box, and the dialog returns to idle.
  - **Check 7, HA still fine.** HA's UI works after using the panel. Compare `Object.keys(localStorage)` with the spec's NiimBlue key list; nothing of HA's may be overwritten.
  - **Cache check.** Redeploy with a trivial change. A normal reload picks it up, with no restart.
- [ ] **Step 7: Commit and push** `homelab`: `chore: house deploy for the HA panel`, then `git push fork homelab`.

---

## Execution notes

- After the real print in Task 5, update memory note `niimbot-b1-pro.md` with: the panel URL `/labels`, the deploy command, and the branches.
- Upstream contribution is **not** part of this plan. The owner decides later; see the spec.
