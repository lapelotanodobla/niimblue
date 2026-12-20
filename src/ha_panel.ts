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
    this.style.display = "block";
    this.style.minHeight = "100vh";
  }
}

if (!customElements.get("niimblue-panel")) {
  customElements.define("niimblue-panel", NiimbluePanel);
}
