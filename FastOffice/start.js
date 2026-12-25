"use strict";
const install = require("./core");
const layout = require("./layout");
let env, game, helpers, api, panel, frame, last, next, unbind;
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
    const rows = [
      "Fast Office 0.4.0   F9 " + (api.enabled ? "ON" : "OFF") + "   F8 hide",
      "ms (backlog = desks)   p50    p95    max",
    ];
    for (const key of Object.keys(report)) {
      const row = report[key];
      rows.push(
        key.padEnd(20) +
          [row.p50, row.p95, row.max]
            .map((x) => x.toFixed(1).padStart(7))
            .join("")
      );
    }
    rows.push("Shift+F8  save local report");
    panel.textContent = rows.join("\n");
    api.trace.span("profilerPanel", panelStart, window.performance.now());
  }
  frame = window.requestAnimationFrame(draw);
}
function show() {
  api.profile(true);
  panel = document.createElement("pre");
  panel.style.cssText =
    "position:fixed;top:8px;right:8px;z-index:2147483647;background:#091926ed;color:#92ffdc;padding:12px;font:13px/1.4 monospace;pointer-events:none";
  document.body.appendChild(panel);
  last = next = 0;
  frame = window.requestAnimationFrame(draw);
}
function keydown(event) {
  if (!api || event.repeat) return;
  if (event.key === "F9") {
    api.toggle();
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
              version: "0.4.0",
              enabled: api.enabled,
              metrics: api.report(),
              simulation: api.simulation.report(),
              graphics: api.trace.report(),
            },
            null,
            2
          ),
          { flag: "wx" }
        );
        window.alert("Saved " + file);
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
    api = install(game, helpers, () => window.performance.now(), env);
  },
};
