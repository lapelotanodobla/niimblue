import { startApp } from "$/app_start";
import { hass, startHaPrinterMetaSync } from "$/stores/home_assistant";
import type { HassLike } from "$/utils/home_assistant_core";

class NiimbluePanel extends HTMLElement {
  private started = false;

  set hass(value: HassLike) {
    hass.set(value);
    document.documentElement.setAttribute("data-bs-theme", value.themes?.darkMode ? "dark" : "light");

    if (!this.started) {
      this.started = true;
      startHaPrinterMetaSync();
      startApp(this);
    }
  }

  connectedCallback(): void {
    // HA creates the element when the loader's <script> fires "load", which does not wait for the
    // loader's top-level await, so HA may set `hass` before this class is defined. That value is
    // then an own property hiding the setter: move it through the setter on upgrade.
    if (Object.prototype.hasOwnProperty.call(this, "hass")) {
      const value = (this as unknown as { hass: HassLike }).hass;
      delete (this as unknown as { hass?: HassLike }).hass;
      this.hass = value;
    }
    this.style.display = "block";
    this.style.minHeight = "100vh";
  }
}

if (!customElements.get("niimblue-panel")) {
  customElements.define("niimblue-panel", NiimbluePanel);
}
