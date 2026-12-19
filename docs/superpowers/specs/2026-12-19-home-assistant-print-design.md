# NiimBlue: print through Home Assistant (design)

Date: 2026-12-19. Status: draft, waiting for the owner's approval.
This document lives on the `homelab` branch only. It never goes upstream.

## Why

The owner has a Niimbot B1 Pro and won't use Niimbot's app. The printer is already in Home
Assistant through [hass-niimbot](https://github.com/eigger/hass-niimbot) (5.1.0). HA reaches it
through the house's ESPHome Bluetooth proxies, so printing works from any room. The owner wants
"a quick way to print labels" without going through an AI. They also don't want us to rebuild a
label editor that already exists.

NiimBlue is that editor: open source (MIT) and actively maintained. Today it prints only over the
browser's Bluetooth or USB, so it works only next to the printer and never on an iPhone (iOS has
no Web Bluetooth). This work gives NiimBlue a second way to print: hand the finished picture to
HA, which prints it through the nearest proxy. It also makes NiimBlue open as a page in HA's
sidebar.

The owner wants this built so it can be offered to NiimBlue upstream later.

## What success looks like

- In the HA sidebar, on the Mac or in the HA iPhone app, from any room: open "Labels", make or
  load a label in NiimBlue, press Print, and the label comes out a few seconds later.
- NiimBlue outside HA behaves exactly as it does today.
- The change is small and clean enough that an upstream pull request is realistic.

## Goals

1. NiimBlue runs as an HA sidebar panel, using HA's documented `panel_custom` with
   `embed_iframe: true`.
2. Inside HA, the print dialog gets a **Print via Home Assistant** button.
   - It renders each page exactly as today (same post-processing and preview canvas).
   - Each page goes to `niimbot.print` as one full-size image.
   - Copies, density and label type come from the dialog.
3. Inside HA, the editor's quick **Print** button (print with saved settings) works with no
   Bluetooth connection, through HA.
4. Printer choice comes from the printers hass-niimbot has set up. With one printer, it is
   picked automatically.
5. Errors from HA, such as printer off, out of range or image too wide, show in the dialog's
   existing error area.

## Non-goals (v1)

- Applying the loaded roll's size automatically from HA's cloud label sensor. It's easy to add
  later.
- Sharing saved designs between devices. NiimBlue keeps designs in each browser's local storage,
  so the Mac and the iPhone each have their own. Export and import to a file still work.
- A standalone mode: NiimBlue hosted elsewhere, talking to HA with a URL and a token. The code
  stays shaped so this can be added if upstream wants it.
- Showing printer status, battery or RFID in NiimBlue's header through HA.
- Two-colour or grayscale printing through HA. The B1 Pro is single-colour, and the HA path
  sends black and white.
- Any change to hass-niimbot.
- Replacing the printer firmware.

## Anti-goals (a failure even if it works)

- A long-lived HA token stored in a web page or in a browser on the LAN.
- Any change in behaviour for people who don't run NiimBlue inside HA.
- House details (entity ids, hostnames, IPs) on the upstream branch.
- A huge pull request, or reformatting files NiimBlue's way of working doesn't require.
- Breaking HA's own web app. The panel shares HA's web address and its browser storage.

## Facts this design rests on (checked 2026-12-19)

### hass-niimbot `niimbot.print`

- **Parameters:**
  - `payload`: a list of imagespec elements.
  - `width` and `height`: 10–1600 px.
  - `rotate`: 0, 90, 180 or 270.
  - `density`: 1–20, checked against the printer model.
  - `label_type`: 1–11. If missing, it comes from the loaded roll's cloud data.
  - `copies`: 1–99.
  - `preview`.
- **Response:** optional. It returns `{"image": "data:image/png;base64,…"}`, plus print results
  when it actually prints.
- **Finished pictures are accepted.** A `dlimg` element accepts a `data:image/png;base64,…` URL.
  Verified with a preview call: a 200×100 PNG, `{"type":"dlimg","x":0,"y":0,"xsize":200,"ysize":100,"url":"data:…"}`,
  came back rendered correctly.
- **Target:** with no target and exactly one printer, it uses that printer. With several
  printers, the call must target an entity or device.
- **Width check:** it refuses an image wider than the printhead before any Bluetooth work, with
  a clear message.
- **Timing:** the call returns when printing finishes, about 4.5 s for a small label here.
- **No rate limit on the action itself.** The 30 s limit and 3-copy cap apply only to the AI
  tool in `llm_api.py`.
- **Orientation:** image width runs across the printhead. On the B1 Pro, a 30×24 mm block
  rendered as 354×283 px printed the right way round.

### NiimBlue (MultiMote/niimblue)

- Built with Svelte 5, Vite and fabric.js.
- `CONTRIBUTING.md` says to:
  - base pull requests on the `dev` branch;
  - keep pull requests small and focused, with no "format all files" changes;
  - add a `CHANGELOG.md` entry for changes users can see;
  - run `npm run sv-check` and `npm run lint`;
  - avoid mobile-only UI.

  It also says **"AI generated code is not appreciated"**: code must be reviewed and meet their
  standards.
- `src/components/dialogs/PrintPreview.svelte` (dev) already has a second way out,
  `onPrintOnSystemPrinter`. For each page it calls `generatePreviewData(page)` and takes
  `previewCanvas.toDataURL("image/png")`. The HA path copies that pattern.
- **Bluetooth printing** calls `ImageEncoder.encodeCanvas(previewCanvas, pageColor, labelProps.printDirection)`.
  That rotates the image when `printDirection` is `"left"`. HA needs the same orientation.
- **The trim step:** dev's `trimToPrinthead` uses `$printerInfo.printheadWidth`. That value is
  empty when no Bluetooth printer is connected.
- **Density default:** `density` defaults to `$printerMeta?.densityDefault ?? 3`, and
  `$printerMeta` is empty without Bluetooth.
- **Existing buttons:**
  - The dialog's Bluetooth Print button is disabled while disconnected.
  - The editor's quick Print button (`LabelDesigner.svelte`) is also disabled while disconnected.
  - The Preview button always works.
- **Translations:** missing keys fall back to English (`src/utils/i18n.ts`), so new strings
  need only `en`.
- **App start-up:** `src/index.ts` calls `configureFabric()`, then `initI18n()`, then mounts
  `App` on `#app`. `index.html` sets `data-bs-theme="dark"` and preloads fonts for the canvas.
- **Pixel size depends on DPI:** a label's pixel size comes from its own `dpmm`
  (`LabelPropsUtils.sizeToPx`). New labels and most presets default to 203 dpi (`dpmm` 8). The
  real DPI normally comes from the Bluetooth connection (`getDpi(printerInfo, printerMeta)`).
  `niimbot.print` takes pixels and doesn't scale. So without the right DPI, a label for the
  300 dpi B1 Pro prints at about two-thirds size, with no error.
- **niimbluelib knows the B1 Pro:** its model table (`printer_models.ts`) has an entry for
  `B1_PRO`: 300 dpi, `printDirection: "top"`, density 1–5 with default 3, paper types WithGaps,
  Black and Transparent.
- **Browser storage:** NiimBlue stores settings under plain keys: `config`, `connection_type`,
  `csv_params`, `user_icons`, `user_fonts`, `saved_label*`, `saved_canvas_*`. It deletes only
  its own keys, by name or prefix. It has no service worker.

### HA custom panels (`ha-panel-custom.ts`)

- With `embed_iframe: true`, HA writes an iframe at HA's own address.
- That iframe loads HA's custom-panel loader, which imports `module_url` and creates the element
  named `name`.
- HA sets `hass` on the element, and also `narrow`, `route` and `panel`. It sets a fresh `hass`
  on every state change.
- `hass.callService(domain, service, data, target, notifyOnError, returnResponse)` is available.
- Because the iframe shares HA's address, the panel acts as the logged-in HA user. No token
  needed.

### The house

- HA config is a git repo at `/config` on 192.168.10.100 (`ssh root@192.168.10.100`). It uses
  `packages/`.
- Files in `/config/www/` are served at `/local/` without login. The built JS has no secrets,
  so that's fine.
- **`/local/` files are cached for 31 days.** Checked: `Cache-Control: public, max-age=2678400`
  with an ETag. A file at a fixed address can stay stale in browsers and the iPhone app for a
  month.
- **HA's device record for the printer** says manufacturer `Niimbot`, model `B1_PRO` (the same
  name niimbluelib uses), firmware 2.12.
- `panel_custom` changes need an HA restart. The known restart side effect (Aquaria plug) was
  fixed on 2026-11-16.

## Approaches considered

Ways to get "a quick way to print labels":

1. **An HA page built from helpers.** A text box, style presets and a script that builds the
   imagespec. Small, but it rebuilds a simple editor.
2. **A custom HA card with live preview.** A few hours, and still a rebuild.
3. **A NiimBlue-like editor from scratch.** Days of work.
4. **Reuse NiimBlue and give it a way to print through HA.** Chosen by the owner, to avoid
   reinventing the wheel.

Within option 4, how NiimBlue talks to HA:

- **Packet level** (a new niimbluelib client that tunnels printer packets through HA).
  Rejected: HA can't pass raw printer packets through, and it would mean changing hass-niimbot.
- **Image level (chosen):** send the finished picture to `niimbot.print`, which already exists
  and was verified.

How it's hosted:

- **`panel_custom` + `embed_iframe` (chosen):** HA's documented way. It hands over the logged-in
  session, so no token.
- **A "Webpage" dashboard iframe** that reaches into HA's internal `home-assistant` element.
  Rejected: undocumented and likely to break.
- **A separate web host with a long-lived token.** Rejected: it's an anti-goal, and it also
  needs CORS and HTTPS work.

## Design

### Upstream-clean branch `ha-print` (based on upstream `dev`)

Everything here is generic and contains no house details.

1. **`src/utils/home_assistant.ts`** (new). The only file that knows about HA.
   - A Svelte store holding the HA connection. It is empty when not running inside HA.
   - `listPrinters()` reads `hass.entities` where `platform === "niimbot"` and groups them by
     `device_id`. The name comes from `hass.devices[id]` (`name_by_user ?? name`).
   - `printImage({ dataUrl, width, height, copies, density, labelType, rotate, target })` calls
     `niimbot.print` with:
     `payload: [{type: "dlimg", x: 0, y: 0, xsize: width, ysize: height, url: dataUrl}]`.
   - It waits for the reply and throws HA's error message on failure.
   - It talks to HA only through a minimal `callService`-shaped interface. A token-based
     connection could plug in later without touching the UI.
   - **Printer model (my call):** when a printer is selected in HA mode, take its HA device
     `model` (for example `B1_PRO`), look it up in niimbluelib's model table, and set
     `printerMeta` from it.
     - This gives the right DPI, print direction and density range and default.
     - NiimBlue's existing label-size checks and warnings then work just as they do over
       Bluetooth.
     - If the model is unknown, keep today's defaults and show a warning that sizes may be
       wrong.
     - Reason: without the DPI, labels print at the wrong size with no error. A hand-set DPI is
       easy to forget, and rescaling images blurs them.
     - **Correction found while planning:** NiimBlue sets DPI per label (`labelProps.dpmm`), not
       from the printer. Knowing the model doesn't change a 203 dpi label by itself.
       - So the print dialog also gets a warning whenever the label's DPI differs from the
         printer's: "Label is {label} DPI but the printer is {printer} DPI, so it will print
         at the wrong size. Change it in the label settings."
       - This is generic, so it helps Bluetooth users too. Labels are never silently rescaled.
2. **`PrintPreview.svelte`** (small edits).
   - When HA is available, show **Print via Home Assistant** next to "Print on system printer".
   - With more than one printer, show a printer picker.
   - For each page: `generatePreviewData(page)`, then `previewCanvas.toDataURL`, then
     `printImage`.
     - Copies come from `params.quantity`, density from `params.density`, label type from
       `params.labelType`.
     - The rotation must match what `encodeCanvas` does for `labelProps.printDirection`.
   - Progress and errors use the existing `printState`, `printProgress` and `error`.
   - The `printNow` (quick print) path uses HA when HA is available and Bluetooth isn't
     connected.
3. **`LabelDesigner.svelte`**: the quick Print button is enabled when Bluetooth is connected
   **or** HA is available.
4. **`src/ha_panel.ts`** (new): a second build entry that defines the custom element
   `niimblue-panel`.
   - The first time `hass` is set, it:
     - puts `hass` in the store;
     - sets `data-bs-theme` on the iframe document from `hass.themes.darkMode`;
     - makes sure the app's CSS and fonts are loaded;
     - runs the same start-up as `index.ts` (`configureFabric`, `initI18n`, mount `App`)
       into the element.
   - Each later `hass` updates the store.
5. **Build (my call):** a separate opt-in build, `npm run build-ha`, outputs to its own folder.
   `npm run build`, its output, the release zip and the Docker image all stay unchanged.
   Upstream can decide later whether to ship the panel build in releases.
   - **Loader:** `ha-panel.js` is a tiny loader that never changes. It fetches `version.json`
     with `cache: "no-store"`, then imports the hashed main bundle named there.
   - **Why the loader:** `module_url` stays fixed, so HA needs a restart only the first time it
     is set up. New deploys show up on the next page load, despite `/local/`'s 31-day cache.
6. **Strings:** English keys only. A `CHANGELOG.md` entry. A README section, "Running inside Home
   Assistant": requires hass-niimbot, gives a `panel_custom` example, and says where to put the
   build.
7. **Commits:** split so they can become separate pull requests:
   - (a) the HA print path and buttons;
   - (b) the panel entry and build;
   - (c) the docs.

### House-only branch `homelab` (never upstreamed)

- `homelab` = `ha-print` + this document + `deploy-ha.sh`.
- `deploy-ha.sh`:
  - runs `npm ci` and `npm run build-ha`;
  - copies the result to `root@192.168.10.100:/config/www/niimblue/`, writing `version.json`
    last so no page ever points at a half-copied bundle;
  - never touches HA's config or restarts HA.
- `/config/packages/labels.yaml`:

  ```yaml
  panel_custom:
    - name: niimblue-panel
      url_path: labels
      sidebar_title: Labels
      sidebar_icon: mdi:label-outline
      module_url: /local/niimblue/ha-panel.js
      embed_iframe: true
  ```

  - It is checked with `ha core check` and committed in `/config`'s git.
  - HA needs one restart, the first time only. Later deploys need only a page reload.
- **Repos:**
  - Local repo: `~/Developer/niimblue`. It commits as `lapelotanodobla`, unsigned.
  - GitHub fork: `lapelotanodobla/niimblue`, carrying `ha-print` and `homelab`. Forks of public
    repos are public. This branch has nothing private.
- **Updates:** rebase `ha-print` on upstream `dev`, merge it into `homelab`, run `deploy-ha.sh`.

## How we know it works

1. `npm run sv-check` and `npm run lint` pass on `ha-print`.
2. The normal build, opened outside HA, shows no HA button and still prints over Web Bluetooth
   (Mac Chrome next to the printer).
3. Inside HA, a `preview: true` call of a NiimBlue label matches the editor (size and which way
   up) before any real print. This needs a small debug switch or a temporary code path; it is
   the builder's call and not shipped.
4. One real print on the loaded roll (15×8 mm labels, 2×3 per 30×24 mm block, so 354×283 px):
   check orientation and edges. This uses one block. Make the test label as a **new 203 dpi
   label** in NiimBlue first. The DPI warning must show. Switch the label to 300 dpi, then print.
5. Works from the Mac browser and the HA iPhone app, in light and dark mode.
6. Error path: with the printer off, a readable error appears and nothing hangs.
7. HA's own UI still works after using the panel. Check that its browser-storage keys don't clash
   with NiimBlue's.

## Contributing upstream later (the owner's call when)

- Open an issue or discussion upstream first, asking whether they'd take it.
- Say plainly that it was AI-assisted. The owner reviews the code before any pull request.
- Offer (a) and (b) as separate pull requests against `dev`.

## Left to the builder

- The exact `rotate` value for `printDirection: "left"`. Copy what `encodeCanvas` does, then
  confirm with the preview in check 3. The B1 Pro is `"top"`, so it needs no rotation. The
  `"left"` case can't be tested here, so say so in the pull request.
- How the panel entry loads CSS and fonts (`index.html` currently preloads them).
- What `trimToPrinthead` does in HA mode. The model table gives no printhead width, so trimming
  may be skipped and HA left to reject a too-wide image.
- Whether the Bluetooth connect controls stay visible in HA mode. Keep the change minimal.
- Exact Vite config shape for the second entry.
