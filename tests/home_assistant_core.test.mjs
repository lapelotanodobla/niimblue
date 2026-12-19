import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPrintServiceData,
  haErrorMessage,
  listNiimbotPrinters,
  printImageViaHa,
  samePrinters,
} from "../src/utils/home_assistant_core.ts";

test("lists one printer per Niimbot device", () => {
  const hass = {
    entities: {
      "sensor.a": { entity_id: "sensor.a", platform: "niimbot", device_id: "d1" },
      "sensor.b": { entity_id: "sensor.b", platform: "niimbot", device_id: "d1" },
      "light.x": { entity_id: "light.x", platform: "hue", device_id: "d2" },
      "sensor.c": { entity_id: "sensor.c", platform: "niimbot", device_id: null },
    },
    devices: {
      d1: { id: "d1", name: "Niimbot Alpha", name_by_user: null, model: "B1_PRO" },
    },
  };

  assert.deepEqual(listNiimbotPrinters(hass), [{ deviceId: "d1", name: "Niimbot Alpha", model: "B1_PRO" }]);
});

test("prefers user-assigned names and sorts printers by their display names", () => {
  const hass = {
    entities: {
      "sensor.a": { entity_id: "sensor.a", platform: "niimbot", device_id: "d1" },
      "sensor.b": { entity_id: "sensor.b", platform: "niimbot", device_id: "d2" },
    },
    devices: {
      d1: { id: "d1", name: "Alpha", name_by_user: "Zebra" },
      d2: { id: "d2", name: "Beta" },
    },
  };

  assert.deepEqual(listNiimbotPrinters(hass), [
    { deviceId: "d2", name: "Beta" },
    { deviceId: "d1", name: "Zebra" },
  ]);
});

test("uses the device ID when the device has no name or is missing from the registry", () => {
  const hass = {
    entities: {
      "sensor.a": { entity_id: "sensor.a", platform: "niimbot", device_id: "d1" },
      "sensor.b": { entity_id: "sensor.b", platform: "niimbot", device_id: "d2" },
    },
    devices: {
      d1: { id: "d1", name: null, model: null },
    },
  };

  assert.deepEqual(listNiimbotPrinters(hass), [
    { deviceId: "d1", name: "d1" },
    { deviceId: "d2", name: "d2" },
  ]);
});

test("returns no printers without an entity registry", () => {
  assert.deepEqual(listNiimbotPrinters({}), []);
});

const printers = [
  { deviceId: "d1", name: "Alpha", model: "B1_PRO" },
  { deviceId: "d2", name: "Beta" },
];

test("compares printer lists by value", () => {
  assert.equal(samePrinters([], []), true);
  assert.equal(
    samePrinters(
      printers,
      printers.map((printer) => ({ ...printer })),
    ),
    true,
  );
});

test("detects a changed printer device ID, name or model", () => {
  const [first, second] = printers;
  assert.equal(samePrinters(printers, [{ ...first, deviceId: "d3" }, second]), false);
  assert.equal(samePrinters(printers, [{ ...first, name: "Renamed" }, second]), false);
  assert.equal(samePrinters(printers, [{ ...first, model: undefined }, second]), false);
});

test("detects a changed printer order or list length", () => {
  const [first, second] = printers;
  assert.equal(samePrinters(printers, [second, first]), false);
  assert.equal(samePrinters(printers, [first]), false);
});

const image = { dataUrl: "data:image/png;base64,AA==", width: 354, height: 283 };
const options = { copies: 2, density: 3, labelType: 1 };
const printer = { deviceId: "d1", name: "Niimbot Alpha" };

test("builds the full-size image service data without rotation", () => {
  const data = buildPrintServiceData(image, options);

  assert.deepEqual(data, {
    payload: [{ type: "dlimg", x: 0, y: 0, xsize: 354, ysize: 283, url: image.dataUrl }],
    width: 354,
    height: 283,
    copies: 2,
    density: 3,
    label_type: 1,
  });
  assert.equal("rotate" in data, false);
});

test("targets the selected device and requests a service response", async () => {
  const calls = [];
  const hass = {
    async callService(...args) {
      calls.push(args);
    },
  };

  await printImageViaHa(hass, printer, image, options);

  assert.deepEqual(calls, [
    ["niimbot", "print", buildPrintServiceData(image, options), { device_id: "d1" }, false, true],
  ]);
});

test("rejects with the message returned by Home Assistant", async () => {
  const message = "Image width 600px exceeds the 576px printhead";
  const hass = {
    callService() {
      return Promise.reject({ code: "service_validation_error", message });
    },
  };

  await assert.rejects(printImageViaHa(hass, printer, image, options), { name: "Error", message });
});

test("extracts a readable Home Assistant error message", () => {
  assert.equal(haErrorMessage(new Error("x")), "x");
  assert.equal(haErrorMessage({ message: "y" }), "y");
  assert.equal(haErrorMessage("z"), "z");
  assert.equal(haErrorMessage(42), "Unknown error from Home Assistant");
});
