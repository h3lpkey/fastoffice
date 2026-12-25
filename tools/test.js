"use strict";
const assert = require("assert").strict;
const vm = require("vm");
const install = require("../FastOffice/core");
const layout = require("../FastOffice/layout");
let drawCount = 0,
  work = 0,
  clock = 0,
  bonus = 5;
const received = [];
class Overlay {
  constructor() {
    this.enabled = true;
    this._queue = [];
    this.stage = {
      alpha: 1,
      tickOnUpdate: false,
      update() {
        drawCount++;
      },
    };
  }
  setEmployeeOverlay(id, stat, updateStage, ignoreOverlayState, direct) {
    const job = { workstationId: id, stat, updateStage, ignoreOverlayState };
    if (direct) this.runQueue(job);
    else if (!this._queue.some((x) => x.workstationId === id))
      this._queue.push(job);
  }
  runQueue(job = this._queue[0]) {
    if (!job || !job.stat || (!this.enabled && !job.ignoreOverlayState)) return;
    received.push(job.stat);
    this._queue.shift();
  }
  updateOverlayPositions() {
    drawCount++;
  }
}
const overlay = new Overlay();
const demand = { type: "Furniture", value: "chair" };
const helpers = {
  InitializeFloor(done) {
    for (let i = 0; i < 80; i++) overlay.updateOverlayPositions();
    if (done) done();
  },
  GetDemandInfo(d) {
    work++;
    return { bonus, demand: d };
  },
};
const life = {
  NumberOfEmployees: 300,
  _loadEmployeeSpeeds(d = demand) {
    helpers.GetDemandInfo(d);
    const copy = Object.assign({}, d);
    const result = helpers.GetDemandInfo(copy);
    assert.equal(result.demand, copy);
    return result.bonus;
  },
};
const game = {
  Lifecycle: life,
  overlayController: overlay,
  controls: { dragging: { active: false } },
};
const api = install(game, helpers, () => clock);
const unbind = layout(game, helpers, () => api.enabled);
helpers.InitializeFloor(() => assert.equal(drawCount, 1));
assert.equal(drawCount, 1);
assert.equal(life._loadEmployeeSpeeds(), 5);
bonus = 7;
assert.equal(life._loadEmployeeSpeeds(), 7);
assert.equal(work, 2);
life._loadEmployeeSpeeds({ type: "WorkHours" });
assert.equal(work, 4);
overlay.enabled = false;
overlay.stage.alpha = 0;
overlay.stage.update();
overlay.stage.update();
assert.equal(drawCount, 2);
overlay.setEmployeeOverlay(1, "old");
overlay.setEmployeeOverlay(1, "latest");
overlay.runQueue();
assert.equal(overlay._queue.length, 1);
overlay.setEmployeeOverlay(2, "direct", true, true, true);
overlay.enabled = true;
overlay.stage.update();
assert.equal(drawCount, 3);
overlay.runQueue();
assert.deepEqual(received, ["direct", "latest"]);
for (let n = 0; n < 20; n++) overlay.setEmployeeOverlay(n, n + 1);
overlay.runQueue();
assert.equal(overlay._queue.length, 12);
api.toggle();
overlay.runQueue();
assert.equal(overlay._queue.length, 11);
api.profile(true);
for (let i = 0; i < 700; i++) api.add("frame", i);
assert.deepEqual(api.report().frame, { n: 600, p50: 399, p95: 669, max: 699 });
api.dispose();
unbind();
assert.equal(overlay.runQueue, Overlay.prototype.runQueue);
assert.equal(
  overlay.updateOverlayPositions,
  Overlay.prototype.updateOverlayPositions
);
// Exercise CommonJS callbacks with renderer lexical globals, including reload.
const page = vm.createContext({ game, helpers });
vm.runInContext(
  "let Game=game; const Helpers=helpers, Configuration={VERSION:1,SUBVERSION:24}",
  page
);
let key, raf;
global.window = {
  eval: (src) => vm.runInContext(src, page),
  addEventListener: (_, fn) => {
    key = fn;
  },
  requestAnimationFrame: (fn) => {
    raf = fn;
    return 1;
  },
  cancelAnimationFrame() {},
  performance: { now: () => clock },
};
global.document = {
  body: { appendChild() {} },
  createElement: () => ({ style: {}, remove() {} }),
};
const mod = require("../FastOffice/start");
mod.initialize();
mod.onLoadGame();
key({ key: "F8" });
raf(100);
key({ key: "F9" });
raf(120);
mod.onLoadGame();
key({ key: "F8" });
key({ key: "F8" });
const person = { id: "a", employeeTypeName: "Supporter", task: {} };
let releases = 0;
const support = {
  ReleaseSupportTicketByEmployee() {
    releases++;
    simLife._loadEmployeeSpeeds();
  },
};
const runners = {
  Idle: {
    Supporter() {
      clock += 2;
    },
  },
};
const originalRunner = runners.Idle.Supporter;
const simLife = {
  EmployeeStats: { a: { isEmployeeAtWork: false } },
  $rootScope: {
    $digest() {
      clock += 25;
    },
  },
  _loadEmployeeSpeeds() {},
  _produceAll() {
    runners.Idle.Supporter();
    support.ReleaseSupportTicketByEmployee(person);
    this.$rootScope.$digest();
  },
};
const testApi = install({ Lifecycle: simLife }, support, () => clock, {
  runners,
});
testApi.profile(true);
simLife._produceAll();
const report = testApi.simulation.report();
assert.equal(report.counts.emptyRelease, 1);
assert.equal(report.counts.release_loadEmployeeSpeeds, 1);
assert.equal(report.counts.slowDigestInProduction, 1);
assert.equal(report.timings["Idle.Supporter"].totalMs, 2);
testApi.toggle();
assert.equal(Object.keys(testApi.simulation.report().counts).length, 0);
simLife._produceAll();
assert.equal(releases, 2);
testApi.dispose();
assert.equal(runners.Idle.Supporter, originalRunner);
// Floor failures must not leave a patched draw or index function behind.
const scene = {
  config: { step: 1 },
  itemsInArea() {
    return [];
  },
  _setIndex() {},
  draw() {
    throw Error("draw failure");
  },
};
const nativeDraw = scene.draw,
  nativeIndex = scene._setIndex;
const floorHelpers = {
  InitializeFloor() {
    scene.draw();
  },
};
const floorApi = install({ Lifecycle: {} }, floorHelpers, () => clock, {
  scene: () => scene,
});
assert.throws(() => floorHelpers.InitializeFloor(), /draw failure/);
assert.equal(scene.draw, nativeDraw);
assert.equal(scene._setIndex, nativeIndex);
floorApi.dispose();
console.log("Fast Office tests passed");

const trace = require("../FastOffice/trace")(() => clock);
trace.frame(0);
trace.span("update", clock, clock + 7);
trace.span("update", clock + 8, clock + 15);
clock += 72;
trace.frame(3);
const first = trace.report().slowFrames[0];
assert.equal(first.gapMs, 72);
assert.equal(first.operations.update.totalMs, 14);
assert.equal(first.operations.update.calls, 2);
trace.gap();
clock += 5000;
trace.frame(0);
assert.equal(trace.report().counts.slowFrames, 1);
for (let i = 0; i < 45; i++) {
  clock += 60 + i;
  trace.frame(0);
}
assert.equal(trace.report().slowFrames.length, 30);
assert.equal(trace.report().slowFrames[0].gapMs, 104);
trace.reset();
assert.equal(trace.report().slowFrames.length, 0);

const view = new Overlay();
view.clearQueue = function () {
  this._queue = [];
};
const state = {
  Lifecycle: {},
  overlayController: view,
  controls: { dragging: { active: false } },
};
const ui = install(state, {}, () => clock);
ui.profile(true);
for (let n = 0; n < 100; n++) view.setEmployeeOverlay(n, 1);
for (let n = 99; n >= 0; n--) view.setEmployeeOverlay(n, n + 2, true);
assert.equal(ui.trace.counts.merged, 100);
assert.equal(view._queue.length, 100);
view.setEmployeeOverlay(7, "urgent", true, true, true);
assert.equal(view._queue.length, 99);
assert.equal(view._queue[7].workstationId, 8);
const start = received.length;
while (view._queue.length) view.runQueue();
assert.deepEqual(
  received.slice(start),
  Array.from({ length: 100 }, (_, i) => i + 2).filter((i) => i !== 9)
);
view.setEmployeeOverlay(7, "stale");
view.clearQueue();
view.setEmployeeOverlay(7, "fresh");
assert.equal(view._queue[0].stat, "fresh");
ui.toggle();
view.runQueue();
ui.toggle();
view.setEmployeeOverlay(7, "after");
assert.equal(view._queue[0].stat, "after");
ui.dispose();

let draws = 0;
const paint = () => {
  draws++;
};
const layer = { tickOnUpdate: false, update: paint };
const controller = {
  stage: layer,
  updateOverlayPositions() {
    layer.update();
  },
};
const testFloor = {
  InitializeFloor(cb) {
    for (let n = 0; n < 125; n++) {
      layer.update();
      controller.updateOverlayPositions();
    }
    if (cb) cb();
  },
};
const off = layout({ overlayController: controller }, testFloor, () => true);
testFloor.InitializeFloor(() => {
  assert.equal(draws, 1);
  assert.equal(layer.update, paint);
});
assert.equal(draws, 1);
layer.tickOnUpdate = true;
testFloor.InitializeFloor();
assert.equal(draws, 127);
layer.tickOnUpdate = false;
assert.throws(
  () =>
    testFloor.InitializeFloor(() => {
      throw Error("callback");
    }),
  /callback/
);
assert.equal(layer.update, paint);
off();
console.log("Graphics tests passed");
