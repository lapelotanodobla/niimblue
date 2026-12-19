export interface HassEntityEntry {
  entity_id: string;
  platform?: string;
  device_id?: string | null;
}

export interface HassDeviceEntry {
  id: string;
  name?: string | null;
  name_by_user?: string | null;
  model?: string | null;
}

export interface HassLike {
  entities?: Record<string, HassEntityEntry>;
  devices?: Record<string, HassDeviceEntry>;
  themes?: { darkMode?: boolean };
  callService(
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
    target?: Record<string, unknown>,
    notifyOnError?: boolean,
    returnResponse?: boolean,
  ): Promise<unknown>;
}

export interface HaPrinter {
  deviceId: string;
  name: string;
  model?: string;
}

export interface HaPrintImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface HaPrintOptions {
  copies: number;
  density: number;
  labelType: number;
}

export function listNiimbotPrinters(hass: HassLike): HaPrinter[] {
  const printers = new Map<string, HaPrinter>();

  for (const entity of Object.values(hass.entities ?? {})) {
    const deviceId = entity.device_id;
    if (entity.platform !== "niimbot" || !deviceId || printers.has(deviceId)) {
      continue;
    }

    const device = hass.devices?.[deviceId];
    const printer: HaPrinter = { deviceId, name: device?.name_by_user ?? device?.name ?? deviceId };
    if (device?.model != null) {
      printer.model = device.model;
    }
    printers.set(deviceId, printer);
  }

  return [...printers.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function samePrinters(a: HaPrinter[], b: HaPrinter[]): boolean {
  return (
    a.length === b.length &&
    a.every((printer, index) => {
      const other = b[index];
      return printer.deviceId === other.deviceId && printer.name === other.name && printer.model === other.model;
    })
  );
}

export function buildPrintServiceData(image: HaPrintImage, opts: HaPrintOptions): Record<string, unknown> {
  const { dataUrl, width, height } = image;

  return {
    payload: [{ type: "dlimg", x: 0, y: 0, xsize: width, ysize: height, url: dataUrl }],
    width,
    height,
    copies: opts.copies,
    density: opts.density,
    label_type: opts.labelType,
  };
}

export async function printImageViaHa(
  hass: HassLike,
  printer: HaPrinter,
  image: HaPrintImage,
  opts: HaPrintOptions,
): Promise<void> {
  try {
    await hass.callService(
      "niimbot",
      "print",
      buildPrintServiceData(image, opts),
      { device_id: printer.deviceId },
      false,
      true,
    );
  } catch (error) {
    throw new Error(haErrorMessage(error));
  }
}

export function haErrorMessage(err: unknown): string {
  if (typeof err === "string") {
    return err;
  }
  if (typeof err === "object" && err !== null && "message" in err && typeof err.message === "string") {
    return err.message;
  }
  return "Unknown error from Home Assistant";
}
