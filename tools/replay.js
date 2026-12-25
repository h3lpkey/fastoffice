"use strict";
// Run selected routines from the user's installed 1.24 bundle in isolation.
// No Steam, Electron, file writes, private save contents or game code in reports.
const fs = require("fs"),
  vm = require("vm"),
  assert = require("assert").strict;
const { performance } = require("perf_hooks");
const install = require("../FastOffice/core");
const [bundle, save] = process.argv.slice(2);
if (!save)
  throw Error(
    "Usage: node tools/replay.js path/to/dest/game.min.js path/to/save.json"
  );
const src = fs.readFileSync(bundle, "utf8");
assert.equal(
  require("crypto").createHash("sha256").update(src).digest("hex"),
  "61cbba3cf2e34b195ea567f24dde07347c9b1a6231950aa5feb0089524edbe03",
  "Unsupported bundle"
);
function part(from, until) {
  const start = src.indexOf(from),
    end = src.indexOf(until, start);
  assert(start >= 0 && end > start);
  return src.slice(start, end);
}
const code = [
  part("function PushAsStack", "function CalculateEmploymentDuration"),
  "const PlaySound=()=>{},Sounds={produce:0}",
  part("class OverlayController", "let _webGlTest"),
  part("var getComparisonString", "function CalculateVolume"),
  part("function GetManagerWorkstation", "function ToggleLoader"),
  part("const Helpers", "function PausableTimer"),
  "const " + part("ItemNames={", ",RackDeviceNames={"),
  part("var ComponentNames=", "let MarketingPackageNames="),
  part("let EmployeeRunners", "EmployeeRunners.Completed["),
  part(
    "EmployeeRunners.Completed[Enums.EmployeeTypeNames.Marketer]",
    ',angular.module("finance"'
  ),
  "const Database={items,benefits:Benefits}; const Game={controls:{dragging:{active:false}}};",
  "const root={settings:JSON.parse(json)}; root.settings.date=new Date(root.settings.date);",
  'const isodomHelpers={updateWorkstation:(...args)=>envShim(...args)}; let envShim; const GetRootScope=()=>root; let iso=null; const dragAndDrop=null, BuildingNames={Skyscraper:"Skyscraper"}, Language={}, EnglishLanguage={};',
  "(" +
    part(
      "function(){function e(e,t){return e.set(t[0],t[1]),e}",
      "}.call(this),function(e,t)"
    ) +
    "}).call(this)",
  "Game.Lifecycle=new Lifecycle(); ({env:{scene:()=>iso,updateDesk:()=>{},components:Components,levels:Enums.EmployeeLevels,runners:EmployeeRunners,manager:GetManagerBonus,penalty:GetMoodPenalty},items,Game,Helpers,root,OverlayController,setup:(x,cb)=>{iso=x;envShim=cb}})",
].join(";\n");
const create = () =>
  vm.runInNewContext(
    code,
    {
      json: fs.readFileSync(save, "utf8"),
      IsoDom: {
        ORIENTATION_NE: "NE",
        ORIENTATION_SE: "SE",
        ORIENTATION_SW: "SW",
        ORIENTATION_NW: "NW",
      },
    },
    { timeout: 3000 }
  );
const { env, Game, Helpers, root, OverlayController, setup } = create();
const life = Game.Lifecycle;
const desks = root.settings.office.workstations.filter((w) => w.employee);
const demands = [].concat(...desks.map((w) => w.employee.demands));
console.log({
  staff: desks.length,
  furniture: demands.filter((d) => d.type === "Furniture").length,
});
life._loadEmployeeStats();
function speeds() {
  life._loadEmployeeSpeeds();
}
function stats() {
  life._loadEmployeeStats();
}
function capture() {
  life._employeeSpeeds = {};
  speeds();
  stats();
  return JSON.stringify([life._employeeSpeeds, life.EmployeeStats]);
}
const expected = capture();
const selectTask = require("../FastOffice/simulation").selectTask;
const catalog = {
  byName: new Map(env.components.map((c) => [c.name, c])),
  levels: Object.keys(env.levels),
};
for (const plan of root.settings.productionPlans) {
  const manager = { planId: plan.id };
  for (const desk of desks) {
    const actual = selectTask(root.settings, catalog, manager, desk.employee);
    const vanilla = Helpers.GetNextComponentInProduction(
      manager,
      desk.employee
    );
    assert(
      JSON.stringify(actual) === JSON.stringify(vanilla),
      "Production choice mismatch"
    );
  }
}
const overlay = (Game.overlayController = Object.create(
  OverlayController.prototype
));
let lookups = 0;
Object.assign(overlay, {
  enabled: false,
  _queue: [],
  stage: {
    getChildByName() {
      lookups++;
      return {};
    },
  },
});
const floor = root.settings.office.grid.filter(
  (x) => x.floor === root.settings.selectedFloor && x.workstationId
);
function hidden() {
  lookups = 0;
  overlay.clearQueue();
  for (const x of floor) overlay.setEmployeeOverlay(x.workstationId, {});
  for (let i = 0; i < 200; i++) overlay.runQueue();
  return lookups;
}
const vanilla = hidden();
const api = install(Game, Helpers, () => performance.now(), env);
console.log({
  desksOnFloor: floor.length,
  hiddenLookupsPer200Callbacks: [vanilla, hidden()],
});
assert.equal(capture() === expected, true, "Employee outputs changed");
// Compare visible desk callbacks and status flags after live mood changes.
function visible(mode) {
  const { env, Game, Helpers, root, setup } = create();
  const log = [];
  const life = Game.Lifecycle;
  const workers = root.settings.office.workstations.filter((d) => d.employee);
  const scene = {
    items: workers.map((d) => ({ workstationId: d.id })),
    itemsInArea() {
      return this.items.map((item) => ({ item }));
    },
  };
  env.updateDesk = (item, row) =>
    log.push(["sprite", item.workstationId, row.isWorking]);
  setup(scene, env.updateDesk);
  Game.overlayController = {
    stage: {
      update() {
        log.push("draw");
      },
    },
    setEmployeeOverlay(id, row) {
      log.push(["label", id, row.label, row.progress]);
    },
  };
  life._loadEmployeeStats();
  life._loadEmployeeSpeeds();
  const api = install(Game, Helpers, () => performance.now(), env);
  if (!mode) api.toggle();
  for (const desk of workers) desk.employee.mood = 20;
  life._loadEmployeeStats();
  life._loadEmployeeStats();
  const result = JSON.stringify([
    log,
    life.EmployeeStats,
    life._employeeSpeeds,
    root.enableNextDayButton,
    life.AnyEmployeesAtWork,
    life.AnyEmployeesWorking,
  ]);
  api.dispose();
  return result;
}
assert(visible(false) === visible(true), "Visible desk mismatch");
// The baseline runs in its own context with no mod hooks installed.
function compare(sample, warmup, runs) {
  const times = [[], []];
  for (let i = 0; i < warmup + runs; i++) {
    for (let j = 0; j < 2; j++) {
      const mode = (i + j) % 2;
      const elapsed = sample(mode);
      if (i >= warmup) times[mode].push(elapsed);
    }
  }
  return times.map((a) => {
    a.sort((x, y) => x - y);
    return {
      n: a.length,
      median: a[runs / 2 - 1].toFixed(3),
      p95: a[Math.ceil(runs * 0.95) - 1].toFixed(3),
    };
  });
}
if (!process.env.FAST_CHECK) {
  const pair = [create(), create()];
  const mod = install(
    pair[1].Game,
    pair[1].Helpers,
    () => performance.now(),
    pair[1].env
  );
  const lives = pair.map((x) => x.Game.Lifecycle);
  for (const l of lives) {
    l._loadEmployeeStats();
    l._loadEmployeeSpeeds();
  }
  for (const name of ["_loadEmployeeSpeeds", "_loadEmployeeStats"]) {
    console.log(
      name,
      "without / with",
      compare(
        (mode) => {
          const start = performance.now();
          lives[mode][name]();
          return performance.now() - start;
        },
        40,
        200
      )
    );
  }
  const snapshot = (l) => JSON.stringify([l.EmployeeStats, l._employeeSpeeds]);
  assert(snapshot(lives[0]) === snapshot(lives[1]), "Benchmark mismatch");
  mod.dispose();
}
api.dispose();

// Isolate off-shift production, including the synchronous workstation listener.
function production(mode, mixed = false) {
  const { env, Game, Helpers, root } = create();
  const l = Game.Lifecycle;
  if (mixed) {
    root.activeBuilding = { type: "Office" };
    // Keep existing jobs running without triggering audio or notification APIs.
    for (const w of root.settings.office.workstations) {
      const p = w.employee;
      if (
        !p ||
        ![
          "Developer",
          "LeadDeveloper",
          "SysAdmin",
          "Designer",
          "Manager",
          "HrManager",
        ].includes(p.employeeTypeName)
      )
        continue;
      l._employeeSchedules[p.id] = {
        daysOff: [],
        trainingDays: [],
        start: { toDate: () => new Date(0) },
        end: { toDate: () => new Date(9e12) },
      };
      if (p.task) p.task.totalMinutes = 1e9;
    }
  }
  l._loadEmployeeStats();
  l._loadEmployeeSpeeds();
  const events = [];
  root.$broadcast = () => {
    l._loadEmployeeStats();
    l._loadEmployeeSpeeds();
  };

  const observeRelease = () => {
    events.push(
      require("crypto")
        .createHash("sha256")
        .update(
          JSON.stringify([
            l._employeeSpeeds,
            Object.values(l.EmployeeStats).map((r) => [
              r.employeeState,
              r.label,
              r.progress,
              r.mood,
              r.isWorking,
              r.isEmployeeAtWork,
            ]),
          ])
        )
        .digest("hex")
    );
  };
  const mod = install(Game, Helpers, () => performance.now(), env);
  if (!mode) mod.toggle();

  const releaseTicket = Helpers.ReleaseSupportTicketByEmployee;
  Helpers.ReleaseSupportTicketByEmployee = (...args) => {
    releaseTicket(...args);
    observeRelease();
  };
  mod.profile(true);
  for (let i = 0; i < 3; i++) {
    l._produceAll();
    l._loadEmployeeStats();
  }
  const result = JSON.stringify([
    events,
    root.settings,
    l.EmployeeStats,
    l._employeeSpeeds,
  ]);
  const counts = mod.simulation.report().counts;
  mod.dispose();
  return { result, counts };
}
const base = production(0),
  normal = production(1);
assert(base.result === normal.result, "Default production mismatch");
console.log("production", normal.counts);
if (normal.counts.emptyRelease) {
  const mixed = production(1, true);
  assert(
    mixed.result === production(0, true).result,
    "Mixed shift event mismatch"
  );
  console.log("active rows reused", mixed.counts.activeRows);
}

// Real floor builder, positioning and zoom. Mock display objects and canvas.
// Model the synchronous placement notification raised for every seated worker.
root.activeBuilding = { type: "Office", name: "Replay", size: { width: 5000 } };
const stage = overlay.stage;
let placements = 0;
Object.assign(stage, {
  alpha: 1,
  tickOnUpdate: false,
  children: [],
  update() {
    placements++;
  },
  removeAllChildren() {
    this.children = [];
  },
  getChildByName(name) {
    return this.children.find((c) => c.name === name) || null;
  },
});
overlay.enabled = true;
const scene = (overlay.isoDom = {
  cellMap: new Map(),
  conductor: { itemsStage: { children: [], scale: 1, x: 0, y: 0 } },
  draw() {},
  addItem(name, x, y, opts) {
    this.items.push({ ...opts, meta: { displayObject: { x, y } } });
    if (!opts.workstationId) return;
    stage.children.push({ name: opts.workstationId + "-emptydesk" });
    if (!opts.employeeId) return;
    stage.children.push({
      name: opts.workstationId,
      bitmapCache: { width: 320, height: 100 },
    });
    stage.update(); // Immediate overlay update on seating an employee.
    overlay.updateOverlayPositions();
  },
});
setup(scene);
Game.changeAnimationSpeed = () => {};
function build() {
  placements = 0;
  const start = performance.now();
  Helpers.InitializeFloor();
  const ms = performance.now() - start;
  return {
    placements,
    ms: ms.toFixed(2),
    snapshot: JSON.stringify(stage.children),
  };
}
const before = build();
const release = require("../FastOffice/layout")(
  Game,
  Helpers,
  () => live.enabled
);
const live = install(Game, Helpers, () => performance.now(), env);
live.profile(true);
const after = build();
assert.equal(after.placements, 1);
assert.equal(live.trace.report().floors.length, 1);
assert.equal(live.trace.report().floors[0].operations.overlayDraw.calls, 1);
assert.equal(live.trace.report().floors[0].operations.floorDraw.calls, 1);
live.toggle();
const disabled = build();
assert.equal(disabled.placements, before.placements);
assert.equal(disabled.snapshot, before.snapshot);
assert(after.snapshot === before.snapshot, "Floor layout mismatch");
console.log(
  "overlay draws",
  before.placements,
  after.placements,
  "mock floor ms",
  before.ms,
  after.ms
);
live.dispose();
release();

// Real grid and depth traversal, without loading any sprites or Steam APIs.
const Grid = vm.runInNewContext(
  part("var RenderPaths=[];class IsoDomCell", "class IsoDomEaselJsConductor") +
    ";IsoDom"
);
const { drawFloor } = require("../FastOffice/office");
const definitions = create().items;
const grid = root.settings.office.grid;
for (const level of new Set(grid.map((item) => item.floor))) {
  const entries = grid.filter(
    (x) => x.floor === level && definitions[x.itemName]
  );
  if (!entries.length) continue;
  const columns = Math.max(
    ...entries.map((x) => x.x + Math.max(...definitions[x.itemName].size))
  );
  const rows = Math.max(
    ...entries.map((x) => x.y + Math.max(...definitions[x.itemName].size))
  );
  const model = new Grid(
    { setIsoDom() {} },
    { items: definitions, rows, columns }
  );
  for (const entry of entries)
    model.addItem(
      entry.itemName,
      entry.x,
      entry.y,
      { orientation: entry.orientation, workstationId: entry.workstationId },
      true
    );
  function depths(fast) {
    for (const cell of model.cellMap.values()) cell.z = null;
    const start = performance.now();
    if (fast) drawFloor(model, model.draw, []);
    else model.draw();
    return {
      ms: performance.now() - start,
      z: model.items.map((x) => x.cell.z),
    };
  }
  const reference = depths(false),
    optimized = depths(true);
  assert.deepEqual(optimized.z, reference.z, "Depth mismatch");
  assert(!Object.prototype.hasOwnProperty.call(model, "_setIndex"));
  console.log(
    "grid",
    entries.length,
    "items, depth ms without / with",
    process.env.FAST_CHECK
      ? [reference.ms, optimized.ms]
      : compare((mode) => depths(mode).ms, 4, 20)
  );
}

// Exercise the actual 1.24 assignment, completion, release and stock handlers
// against deterministic shifts. Use synthetic products to keep the replay
// independent of whether this save already has an active support team.
function shifts(mode) {
  const { env, Game, root, Helpers } = create(),
    l = Game.Lifecycle;
  const product = {
    id: "test",
    tickets: [],
    supportTeams: [{ id: "team", low: true, medium: true, high: false }],
    ticketResolveTimes: [],
    resolvedTickets: 0,
  };
  root.settings.products = [product];
  root.settings.progress.products.test = 10000;
  const agents = ["a", "b", "c"].map((id) => ({
    id,
    employeeTypeName: "Supporter",
    supportTeamId: "team",
    level: "Beginner",
    mood: 90,
    task: { ticketId: null, state: "Stalled" },
  }));
  let inventoryEvents = 0,
    releaseEvents = 0;
  root.$broadcast = (name) => {
    if (name === "InventoryChange") inventoryEvents++;
    else if (name === "EmployeeChange") releaseEvents++;
  };
  root.daysPlayed = 1;
  root.settings.inventory = { stats: {}, raw: 5 };
  let tick = 0;
  const snapshots = [];
  l._produceAll = () => {
    if (!tick) {
      for (const role of [
        "Designer",
        "Developer",
        "LeadDeveloper",
        "SysAdmin",
        "Marketer",
      ]) {
        const employee = {
          id: "test-" + role,
          queue: [{ component: { requirements: { raw: 1 } } }],
          employeeTypeName: role,
        };
        env.runners.Completed[role](root, employee, {
          component: { name: "sample" },
        });
      }
    }
    for (const t of product.tickets) t.ageInHours++;
    if (tick % 3 === 0)
      for (const complexity of ["Low", "High", "Medium"]) {
        product.tickets.push({
          id: tick + "-" + complexity,
          ageInHours: 0,
          employeeId: null,
          complexity,
        });
      }
    for (const [i, p] of agents.entries()) {
      const row = l.EmployeeStats[p.id];
      row.isEmployeeAtWork = (tick + i * 6) % 24 < 12;
      row.employeeState =
        tick === 9 ? "Sick" : tick === 31 ? "SentHome" : "Working";
      p.isTraining = tick === 8;
      if (!row.isEmployeeAtWork) {
        Helpers.ReleaseSupportTicketByEmployee(p);
        continue;
      }
      if (!p.task.ticketId)
        Helpers.TakeNextSupportTicket(p, tick === 0 ? "0-Low" : undefined);
      if (p.task.ticketId && !p.isTraining && row.employeeState === "Working") {
        p.task.completedMinutes += 60;
        if (p.task.completedMinutes >= p.task.totalMinutes)
          env.runners.Completed.Supporter(root, p, p.task);
      }
    }
    snapshots.push(JSON.stringify([agents, product, root.settings.inventory]));
  };
  for (const p of agents) l.EmployeeStats[p.id] = { employee: p };
  const mod = mode
    ? install(Game, Helpers, () => performance.now(), env)
    : null;
  if (mode === 2) mod.toggleSupport();
  if (mod) mod.profile(true);
  for (; tick < 72; tick++) l._produceAll();
  assert.equal(root.settings.inventory.raw, 0);
  assert(product.resolvedTickets > 0);
  if (mod) mod.dispose();
  return { snapshots, inventoryEvents, releaseEvents };
}
if (process.env.SHIFT_CHECK) {
  const original = shifts(false),
    optimized = shifts(true);
  assert(
    original.snapshots.every((v, i) => v === optimized.snapshots[i]),
    "Shift mismatch"
  );
  assert.deepEqual(shifts(2), original);
  assert.equal(original.inventoryEvents, 15);
  assert.equal(optimized.inventoryEvents, 10);
  console.log(
    "72 hourly steps matched, inventory events",
    original.inventoryEvents,
    optimized.inventoryEvents
  );
}
