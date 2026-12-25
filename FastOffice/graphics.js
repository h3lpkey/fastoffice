"use strict";

const locale = require("./locale");
const modes = ["Original", "Light UI", "Light UI + 30 FPS"];
const key = "fastoffice.graphics.v1";
// Keep dimmers, focus rings, progress animations and transparent canvases intact.
const css = `
.fo-mode:after {pointer-events:none}
.fo-mode:focus-within {border-color:#2188ae}
.fo-mode.disabled {opacity:.6}
#fo-graphics {
  position:absolute;top:0;left:0;width:100%;height:100%;margin:0;
  -webkit-appearance:none;background:transparent;border:0;border-radius:inherit;
  padding:0 32px 0 10px;font:inherit;color:inherit;cursor:pointer
}
#fo-graphics:disabled {cursor:default}
.fo-key {margin-left:0.65em;font-size:80%;font-weight:normal}

html.fo-light #topbar,html.fo-light #topbar ul,html.fo-light #menu,html.fo-light #submenu {
  background-color:rgb(35,37,50)!important
}
html.fo-light .dialog,html.fo-light [data-custom-class=dialog] {background-color:white!important}
html.fo-light .dialog,
html.fo-light [data-custom-class=dialog],
html.fo-light .dialog .item-list .item,
html.fo-light #menu ul li,
html.fo-light notifications .notification,
html.fo-light achievement,
html.fo-light products-overlay .product,
html.fo-light .popover,
html.fo-light #overlay-toggler,
html.fo-light #help-button,
html.fo-light .left-tabs li,
html.fo-light .wrap-dd-select,
html.fo-light .dropdown {
  box-shadow:none!important
}
html.fo-light #topbar *,
html.fo-light #menu *,
html.fo-light #submenu *,
html.fo-light notifications *,
html.fo-light .dialog * {
  text-shadow:none!important;transition:none!important
}
html.fo-light #topbar .jeets.active {animation:none!important}
`;

exports.settings = function (win, doc, enabled, changed, game) {
  let mode = 0;
  try {
    const saved = Number(win.localStorage.getItem(key));
    if (Number.isInteger(saved) && modes[saved]) mode = saved;
  } catch (_) {} // Some Electron configurations block storage.
  function sync() {
    if (!doc.documentElement) return;
    doc.documentElement.classList.toggle("fo-light", enabled() && mode !== 0);
    const select = doc.getElementById("fo-graphics");
    if (select) {
      select.value = String(mode);
      select.disabled = !enabled();
      select.parentNode.classList.toggle("disabled", select.disabled);
    }
  }
  function set(value) {
    mode = value;
    try {
      win.localStorage.setItem(key, String(mode));
    } catch (_) {}
    sync();
    changed();
  }
  function mount(menu) {
    if (menu.querySelector("#fo-graphics")) return;
    const volume = menu.querySelector('[ng-model="options.masterVolume"]');
    const tab = volume && volume.closest(".tab-content");
    const sound = volume && volume.closest(".flex-row");
    if (!tab || !sound) return;
    const row = doc.createElement("div");
    row.className = "flex-row";
    const label = doc.createElement("label");
    label.className = "flex1 text-bold column-center padding";
    label.htmlFor = "fo-graphics";
    label.textContent = "Fast Office";
    const shortcut = doc.createElement("span");
    shortcut.className = "dimmed fo-key";
    shortcut.textContent = "F7";
    label.appendChild(shortcut);
    const cell = doc.createElement("div");
    cell.className = "flex1 text-right column-center padding";
    const field = doc.createElement("div");
    field.className = "wrap-dd-select fo-mode";
    const select = doc.createElement("select");
    select.id = "fo-graphics";
    const labels = locale(game).modes;
    labels.forEach((text, i) => {
      const option = doc.createElement("option");
      option.value = String(i);
      option.textContent = text;
      select.appendChild(option);
    });
    select.onchange = () => set(Number(select.value));
    field.appendChild(select);
    cell.appendChild(field);
    row.appendChild(label);
    row.appendChild(cell);
    sound.parentNode.insertBefore(row, sound);
    sync();
  }
  if (doc.head) {
    const style = doc.createElement("style");
    style.textContent = css;
    doc.head.appendChild(style);
    sync();
    // Only watch descendants while the main menu exists.
    let menu;
    const observer = new win.MutationObserver(() => mount(menu));
    function watch() {
      const current = doc.querySelector("body > menu");
      if (current === menu) return;
      observer.disconnect();
      menu = current;
      if (menu) {
        observer.observe(menu, { childList: true, subtree: true });
        mount(menu);
      }
    }
    new win.MutationObserver(watch).observe(doc.body, { childList: true });
    watch();
  }
  return {
    sync,
    cycle: () => set((mode + 1) % modes.length),
    name: () => modes[enabled() ? mode : 0],
    label: () => locale(game).modes[enabled() ? mode : 0],
    capped: () => enabled() && mode === 2,
  };
};

exports.limit = function (conductor, overlay, patch, now, capped) {
  let last, x, y, sx, sy, skipped;
  function reset() {
    last = undefined;
    skipped = 0;
  }
  reset();
  patch(conductor, "updateStages", function (original, args) {
    const stage = this.itemsStage;
    const drag = this.iso && this.iso.dragging;
    const event = args[0];
    if (
      !capped() ||
      !event ||
      event.type !== "tick" ||
      !stage ||
      !this.tickUpdateItems ||
      this.tickUpdateGrid ||
      (drag && (drag.active || drag.mousePressed)) ||
      (stage.tickOnUpdate && typeof stage.tick !== "function") ||
      (overlay && overlay.stage && overlay.stage.tickOnUpdate !== false)
    ) {
      last = undefined;
      return original.apply(this, args);
    }
    const t = now();
    if (
      last !== undefined &&
      t - last < 32 &&
      stage.x === x &&
      stage.y === y &&
      stage.scaleX === sx &&
      stage.scaleY === sy
    ) {
      // StageGL.update normally ticks sprites before painting. Preserve every tick.
      if (stage.canvas && stage.tickOnUpdate) stage.tick(event);
      skipped++;
      return;
    }
    last = t;
    x = stage.x;
    y = stage.y;
    sx = stage.scaleX;
    sy = stage.scaleY;
    return original.apply(this, args);
  });
  return { reset, skipped: () => skipped };
};
