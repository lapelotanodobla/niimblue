import { getPrinterMetaByModel, type PrinterModel } from "@mmote/niimbluelib";
import { derived, get, writable, type Readable } from "svelte/store";
import { connectionState, printerMeta } from "$/stores/app";
import { listNiimbotPrinters, samePrinters, type HaPrinter, type HassLike } from "$/utils/home_assistant_core";

const HA_PRINTER_ID_KEY = "ha_printer_id";
let persistedPrinterId: string | undefined;

try {
  persistedPrinterId = localStorage.getItem(HA_PRINTER_ID_KEY) ?? undefined;
} catch {
  // The selection can still be held in memory when storage is unavailable.
}

export const haSelectedPrinterId = writable(persistedPrinterId);
haSelectedPrinterId.subscribe((deviceId) => {
  if (deviceId === persistedPrinterId) {
    return;
  }
  try {
    if (deviceId === undefined) {
      localStorage.removeItem(HA_PRINTER_ID_KEY);
    } else {
      localStorage.setItem(HA_PRINTER_ID_KEY, deviceId);
    }
    persistedPrinterId = deviceId;
  } catch {
    // Keep the new selection in the store even if it could not be saved.
  }
});

export const hass = writable<HassLike | undefined>();
let previousEntities: HassLike["entities"];
let previousDevices: HassLike["devices"];
let printers: HaPrinter[] = [];

export const haPrinters = derived(
  hass,
  ($hass, set) => {
    if ($hass?.entities === previousEntities && $hass?.devices === previousDevices) {
      return;
    }
    previousEntities = $hass?.entities;
    previousDevices = $hass?.devices;
    const nextPrinters = $hass ? listNiimbotPrinters($hass) : [];
    if (!samePrinters(printers, nextPrinters)) {
      printers = nextPrinters;
      set(printers);
    }
  },
  printers,
);

let selection: HaPrinter[] = [];
export const haPrinter: Readable<HaPrinter | undefined> = derived(
  [haPrinters, haSelectedPrinterId],
  ([$haPrinters, $haSelectedPrinterId], set) => {
    const nextPrinter = $haPrinters.find((printer) => printer.deviceId === $haSelectedPrinterId) ?? $haPrinters.at(0);
    const nextSelection = nextPrinter ? [nextPrinter] : [];
    if (!samePrinters(selection, nextSelection)) {
      selection = nextSelection;
      set(nextPrinter);
    }
  },
);

let metaSyncStarted = false;

export function startHaPrinterMetaSync(): void {
  if (metaSyncStarted) {
    return;
  }
  metaSyncStarted = true;

  const syncPrinterMeta = () => {
    if (get(connectionState) !== "disconnected") {
      return;
    }

    const model = get(haPrinter)?.model;
    const nextMeta = model ? getPrinterMetaByModel(model as PrinterModel) : undefined;
    if (get(printerMeta)?.model !== nextMeta?.model) {
      printerMeta.set(nextMeta);
    }
  };

  haPrinter.subscribe(syncPrinterMeta);
  connectionState.subscribe(() => {
    // The disconnect handler clears Bluetooth metadata after setting the connection state.
    queueMicrotask(syncPrinterMeta);
  });
}
