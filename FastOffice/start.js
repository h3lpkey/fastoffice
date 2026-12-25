"use strict";
const locale = require("./locale");
const install = require("./core");
const layout = require("./layout");
let graphics, env, game, helpers, api, panel, frame, last, next, unbind;
function hide() {
  if (panel) panel.remove();
  panel = null;
  if (frame != null) window.cancelAnimationFrame(frame);
  frame = null;
  if (api) api.profile(false);
}
function draw(time) {
  if (!panel) return;
  if (last && !document.hidden) api.add("frame", time - last);
  const current = game.overlayController;
  if (document.hidden) api.trace.gap();
  else api.trace.frame(current && current._queue ? current._queue.length : 0);
  last = document.hidden ? 0 : time;
  if (time >= next) {
    const panelStart = window.performance.now();
    next = time + 500;
    const overlay = game.overlayController;
    const queue = overlay && overlay._queue;
    if (queue) api.add("backlog", queue.length);
    const report = api.report();
    const t = locale(game);
    const state = (on) => (on ? t.on : t.off);
    const columns = [[t.ms], ["p50"], ["p95"], [t.max]];
    for (const key of Object.keys(report)) {
      const row = report[key];
      columns[0].push(t[key] || key);
      columns[1].push(row.p50.toFixed(1));
      columns[2].push(row.p95.toFixed(1));
      columns[3].push(row.max.toFixed(1));
    }
    const lines = [
      "Fast Office 0.8.2   F9 " + state(api.enabled) + "   F8 " + t.hide,
      ...columns.map((column) => column.join("\n")),
      "F10  " + t.support + "  " + state(api.supportEnabled),
      "F7   " +
        graphics.label() +
        "   " +
        t.skipped +
        " " +
        api.render.skipped(),
      "Shift+F8  " + t.export,
    ];
    lines.forEach((line, i) => {
      if (panel.children[i].textContent !== line)
        panel.children[i].textContent = line;
    });
    api.trace.span("profilerPanel", panelStart, window.performance.now());
  }
  frame = window.requestAnimationFrame(draw);
}
function show() {
  api.profile(true);
  panel = document.createElement("pre");
  panel.style.cssText =
    "position:fixed;top:8px;right:8px;z-index:2147483647;background:#091926ed;color:#92ffdc;padding:12px;font:13px/1.4 monospace;pointer-events:none;display:grid;grid-template-columns:1fr repeat(3,auto);grid-column-gap:12px;white-space:pre";
  for (let i = 0; i < 8; i++) {
    const cell = document.createElement("span");
    if (i === 0 || i > 4) cell.style.gridColumn = "1 / -1";
    else if (i > 1) cell.style.textAlign = "right";
    panel.appendChild(cell);
  }
  document.body.appendChild(panel);
  last = next = 0;
  frame = window.requestAnimationFrame(draw);
}
function keydown(event) {
  if (!api || event.repeat) return;
  if (event.key === "F7" && api.enabled) {
    graphics.cycle();
  } else if (event.key === "F10" && api.enabled) {
    api.toggleSupport();
    if (!panel) show();
    next = last = 0;
  } else if (event.key === "F9") {
    api.toggle();
    graphics.sync();
    if (!panel) show();
    next = last = 0;
  } else if (event.key === "F8") {
    if (event.shiftKey && panel) {
      const file = require("path").join(
        require("os").homedir(),
        "FastOffice-" + Date.now() + ".json"
      );
      try {
        require("fs").writeFileSync(
          file,
          JSON.stringify(
            {
              version: "0.8.2",
              enabled: api.enabled,
              supportEnabled: api.supportEnabled,
              metrics: api.report(),
              simulation: api.simulation.report(),
              graphics: {
                ...api.trace.report(),
                mode: graphics.name(),
                skippedPaints: api.render.skipped(),
              },
            },
            null,
            2
          ),
          { flag: "wx" }
        );
        window.alert(locale(game).saved + "\n" + file);
      } catch (err) {
        window.alert(err.message);
      } finally {
        api.trace.gap();
        last = 0;
      }
    } else if (panel) hide();
    else show();
  }
}
module.exports = {
  initialize() {
    if (unbind) return;
    // Renderer globals are top-level let/const, not properties of window.
    env = window.eval(
      '({ game: Game, isoHelpers: typeof isodomHelpers === "undefined" ? null : isodomHelpers, scene: () => typeof iso === "undefined" ? null : iso, updateDesk: typeof isodomHelpers === "undefined" ? null : (item,row) => isodomHelpers.updateWorkstation(item,row), components: typeof Components === "undefined" ? null : Components, levels: typeof Enums === "undefined" ? null : Enums.EmployeeLevels, runners: typeof EmployeeRunners === "undefined" ? null : EmployeeRunners, manager: typeof GetManagerBonus === "function" && GetManagerBonus, penalty: typeof GetMoodPenalty === "function" && GetMoodPenalty, helpers: Helpers, version: Configuration.VERSION + "." + Configuration.SUBVERSION })'
    );
    if (env.version !== "1.24")
      return console.warn("Fast Office: unsupported game version", env.version);
    game = env.game;
    helpers = env.helpers;
    graphics = require("./graphics").settings(
      window,
      document,
      () => !api || api.enabled,
      () => {
        if (api) api.reset();
        next = last = 0;
      },
      game
    );
    env.capped = graphics.capped;
    unbind = layout(game, helpers, () => !api || api.enabled);
    if (document.addEventListener)
      document.addEventListener("visibilitychange", () => {
        last = 0;
        if (api) api.trace.gap();
      });
    window.addEventListener("keydown", keydown);
  },
  onLoadGame() {
    if (!game || !game.Lifecycle) return;
    hide();
    if (api) api.dispose();
    env.itemsStage = window.eval(
      "typeof iso !== 'undefined' && iso && iso.conductor && iso.conductor.itemsStage"
    );
    env.heap = window.performance.memory
      ? () => window.performance.memory.usedJSHeapSize
      : null;
    api = install(game, helpers, () => window.performance.now(), env);
    graphics.sync();
  },
};
