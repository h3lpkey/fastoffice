"use strict";

// Patches are scoped to instances. A later load may replace the lifecycle.
const office = require("./office");
const simulation = require("./simulation");
module.exports = function install(Game, Helpers, now, env = {}) {
  const life = Game.Lifecycle,
    overlay = Game.overlayController;
  const trace = require("./trace")(now, env.heap);
  const undo = [],
    samples = Object.create(null);
  let enabled = true,
    profiling = false,
    memo = null;
  function add(key, value) {
    if (!profiling) return;
    const list = samples[key] || (samples[key] = []);
    if (list.length >= 600) list.shift();
    list.push(value);
  }
  function patch(obj, key, handler) {
    if (!obj || typeof obj[key] !== "function") return;
    const own = Object.prototype.hasOwnProperty.call(obj, key);
    const original = obj[key];
    function wrapper(...args) {
      return handler.call(this, original, args);
    }
    obj[key] = wrapper;
    undo.push(() => {
      if (obj[key] !== wrapper) return;
      if (own) obj[key] = original;
      else delete obj[key];
    });
  }
  function measure(obj, key, label, detail = false) {
    patch(obj, key, function (fn, args) {
      if (!profiling) return fn.apply(this, args);
      const start = now();
      try {
        return fn.apply(this, args);
      } finally {
        const end = now();
        trace.span(label, start, end);
        if (!detail) add(label, end - start);
      }
    });
  }

  // One synchronous production pass may broadcast many employee changes.
  // Speed, work status, tasks and manager bonuses are always calculated live.
  let pass = null;
  patch(life, "_produceAll", function (fn, args) {
    const previous = pass;
    pass = enabled
      ? {
          reused: 0,
          offShift: 0,
          activeRows: 0,
          unchangedSpeeds: 0,
          mergedPaints: 0,
        }
      : null;
    try {
      return fn.apply(this, args);
    } finally {
      if (profiling && pass) {
        const counts = sim.report().counts;
        for (const key of ["activeRows", "unchangedSpeeds", "mergedPaints"])
          counts[key] = (counts[key] || 0) + pass[key];
        counts.demandBonusesReused =
          (counts.demandBonusesReused || 0) + pass.reused;
        counts.offShiftRowsReused =
          (counts.offShiftRowsReused || 0) + pass.offShift;
      }
      const paint = pass && pass.paint;
      pass = previous;
      if (paint) paint();
    }
  });
  let supportEnabled = true;
  require("./support")(
    life,
    Helpers,
    env,
    patch,
    () => pass,
    () => enabled && supportEnabled,
    (key) => {
      if (profiling) {
        const counts = sim.report().counts;
        counts[key] = (counts[key] || 0) + 1;
      }
    }
  );
  // In 1.24 production visits desks in array order. The release event runs
  // synchronously before the next desk. Only use this hint for ordered calls.
  patch(Helpers, "ReleaseSupportTicketByEmployee", function (fn, args) {
    if (!pass || !args[0] || !life.$rootScope || !life.$rootScope.settings)
      return fn.apply(this, args);
    const previous = pass.cursor;
    pass.cursor = life.$rootScope.settings.office.workstations.findIndex(
      (d) => d.employee === args[0]
    );
    try {
      return fn.apply(this, args);
    } finally {
      pass.cursor = previous;
    }
  });
  patch(life, "_loadEmployeeStats", function (fn, args) {
    if (
      !enabled ||
      args.length ||
      !env.scene ||
      !env.updateDesk ||
      !life.employeeStatHelpers ||
      life.NumberOfEmployees < 60
    )
      return fn.apply(this, args);
    return office.stats(Game, Helpers, env, pass || {});
  });
  patch(Helpers, "InitializeFloor", function (fn, args) {
    if (pass) {
      pass.items = null;
      pass.speedPlan = null;
      pass.shared = null;
      pass.previousRows = null;
    }
    const scene = env.scene && env.scene();
    const restore = [];
    function temporary(obj, key, label, draw = false) {
      if (!obj || typeof obj[key] !== "function") return;
      const original = obj[key],
        own = Object.prototype.hasOwnProperty.call(obj, key);
      function wrapped(...params) {
        const start = profiling && now();
        try {
          if (draw && enabled) return office.drawFloor(this, original, params);
          return original.apply(this, params);
        } finally {
          if (profiling) {
            const end = now();
            trace.span(label, start, end);
            if (draw) add(label, end - start);
          }
        }
      }
      obj[key] = wrapped;
      restore.push(() => {
        if (obj[key] === wrapped) {
          if (own) obj[key] = original;
          else delete obj[key];
        }
      });
    }
    try {
      if (enabled || profiling) temporary(scene, "draw", "floorDraw", true);
      if (profiling) {
        temporary(scene, "addItem", "addItem");
        temporary(scene && scene.conductor, "_getSprite", "itemSprite");
        temporary(env.isoHelpers, "setEmployee", "seatEmployee");
        temporary(env.isoHelpers, "addWorkstationAssets", "deskSprites");
        temporary(overlay, "_createEmployeeOverlay", "createLabel");
        temporary(overlay, "_addWorkstationEmptyDeskIcon", "emptyIcon");
        temporary(overlay, "reset", "resetOverlays");
        temporary(Game, "changeAnimationSpeed", "animationSpeed");
        return trace.floor(fn, this, args);
      }
      return fn.apply(this, args);
    } finally {
      for (const undo of restore.reverse()) undo();
    }
  });

  // Only furniture and benefits depend exclusively on shared office state.
  // Cache for one synchronous calculation, never across a move or a hire.
  patch(Helpers, "GetDemandInfo", function (fn, args) {
    const d = args[0];
    if (!memo || !d || (d.type !== "Furniture" && d.type !== "Benefit"))
      return fn.apply(this, args);
    const bucket = memo[d.type];
    if (!bucket.has(d.value)) bucket.set(d.value, fn.apply(this, args));
    return Object.assign({}, bucket.get(d.value), { demand: d });
  });
  patch(life, "_loadEmployeeSpeeds", function (fn, args) {
    const previous = memo;
    memo =
      enabled && life.NumberOfEmployees >= 120
        ? (pass && pass.shared) || { Furniture: new Map(), Benefit: new Map() }
        : null;
    try {
      if (pass && memo) pass.shared = memo;
      if (
        memo &&
        env.manager &&
        env.penalty &&
        !args.length &&
        simulation.indexedSpeeds(life, Helpers, env, memo, pass)
      )
        return;
      return fn.apply(this, args);
    } finally {
      memo = previous;
    }
  });

  const sim = simulation(
    life,
    Helpers,
    env,
    patch,
    now,
    () => enabled,
    () => profiling
  );

  // A direct update in vanilla can shift an unrelated pending desk.
  // Keep direct calls separate and coalesce queued snapshots by desk.
  if (
    overlay &&
    Array.isArray(overlay._queue) &&
    typeof overlay.runQueue === "function"
  ) {
    // Positions and zoom query the same stage up to five times per desk.
    // Index only for that synchronous read, preserving the first matching name.
    let index = null;
    patch(overlay.stage, "getChildByName", function (fn, args) {
      if (!index || typeof args[0] !== "string") return fn.apply(this, args);
      return index.get(args[0]) || null;
    });
    for (const name of ["updateOverlayPositions", "updateOverlayZoom"]) {
      patch(overlay, name, function (fn, args) {
        const children = this.stage && this.stage.children;
        if (!enabled || index || !children || children.length < 32)
          return fn.apply(this, args);
        const map = new Map();
        for (const child of children) {
          if (child.name != null && typeof child.name !== "string")
            return fn.apply(this, args);
          if (!map.has(child.name)) map.set(child.name, child);
        }
        index = map;
        try {
          return fn.apply(this, args);
        } finally {
          index = null;
        }
      });
    }
    // Vanilla 1.24 keeps a FIFO and searches it linearly for every submission.
    // Keep the FIFO authoritative; rebuild on replacement, clear or mode change.
    let indexedQueue = null,
      size = 0;
    const jobs = new Map();
    function invalidate() {
      indexedQueue = null;
      jobs.clear();
    }
    function sync(queue) {
      if (indexedQueue === queue && size === queue.length) return;
      invalidate();
      for (const job of queue)
        if (!jobs.has(job.workstationId)) jobs.set(job.workstationId, job);
      indexedQueue = queue;
      size = queue.length;
    }
    patch(overlay, "clearQueue", function (fn, args) {
      invalidate();
      return fn.apply(this, args);
    });
    patch(overlay, "setEmployeeOverlay", function (fn, args) {
      if (!enabled) {
        invalidate();
        return fn.apply(this, args);
      }
      if (
        args[4] ||
        (Game.controls &&
          Game.controls.dragging &&
          Game.controls.dragging.active)
      )
        return fn.apply(this, args);
      const [
        workstationId,
        stat,
        updateStage = false,
        ignoreOverlayState = false,
      ] = args;
      const queue = this._queue;
      sync(queue);
      if (profiling) trace.counts.requests++;
      const pending = jobs.get(workstationId);
      if (pending) {
        pending.stat = stat;
        pending.updateStage = pending.updateStage || updateStage;
        pending.ignoreOverlayState =
          pending.ignoreOverlayState || ignoreOverlayState;
        if (profiling) trace.counts.merged++;
      } else {
        const job = { workstationId, stat, updateStage, ignoreOverlayState };
        queue.push(job);
        jobs.set(workstationId, job);
        size = queue.length;
        if (profiling)
          trace.counts.maxQueue = Math.max(trace.counts.maxQueue, size);
      }
    });
    patch(overlay, "runQueue", function (fn, args) {
      if (!enabled) {
        invalidate();
        return fn.apply(this, args);
      }
      const queue = this._queue;
      if (args[0] != null) {
        const index = queue.findIndex(
          (x) => x.workstationId === args[0].workstationId
        );
        if (index !== -1) {
          queue.splice(index, 1);
          invalidate();
        }
        this._queue = [];
        try {
          return fn.apply(this, args);
        } finally {
          this._queue = queue;
        }
      }
      if (!queue.length || (!this.enabled && !queue[0].ignoreOverlayState))
        return;
      const start = now();
      // One normal tick can enqueue more desks than 30 timer callbacks.
      for (let i = 0; i < 8 && queue.length; i++) {
        const head = queue[0];
        if (!this.enabled && !head.ignoreOverlayState) break;
        fn.call(this);
        if (queue[0] === head) {
          if (head.stat == null) queue.shift();
          else break;
        }
        if (indexedQueue === queue) {
          jobs.delete(head.workstationId);
          size = queue.length;
        }
        if (profiling) trace.counts.processed++;
        if (now() - start >= 1.5) break;
      }
    });
    // Let the fade finish and clear the last frame. Do not suppress item ticks.
    let blank = false;
    patch(overlay.stage, "update", function (fn, args) {
      if (pass && !args.length && this.tickOnUpdate === false) {
        if (pass.paint) pass.mergedPaints++;
        else pass.paint = () => this.update();
        return;
      }
      const hidden =
        !overlay.enabled && this.alpha === 0 && this.tickOnUpdate === false;
      if (enabled && hidden && blank) return;
      blank = hidden;
      return fn.apply(this, args);
    });
  }
  for (const key of [
    "_update",
    "_loadEmployeeSpeeds",
    "_loadEmployeeStats",
    "_produceAll",
    "_onNewHour",
  ])
    measure(life, key, key.slice(1));
  measure(
    env.itemsStage || (Game.conductor && Game.conductor.itemsStage),
    "update",
    "itemsDraw"
  );
  measure(Helpers, "InitializeFloor", "floor");
  measure(overlay, "updateOverlayPositions", "layout");
  measure(overlay, "updateOverlayZoom", "zoom", true);
  measure(overlay, "runQueue", "queueWork");
  measure(overlay && overlay.stage, "update", "overlayDraw");
  measure(Helpers, "RunBackgroundWorker", "workerDispatch");
  measure(life.$rootScope, "$digest", "digest");
  measure(life.$rootScope, "saveGame", "save");
  const render = require("./graphics").limit(
    Game.conductor,
    overlay,
    patch,
    now,
    () => enabled && env.capped && env.capped()
  );
  function reset() {
    render.reset();
    trace.reset();
    sim.reset();
    for (const key of Object.keys(samples)) delete samples[key];
  }
  return {
    trace,
    simulation: sim,
    render,
    get supportEnabled() {
      return enabled && supportEnabled;
    },
    toggleSupport() {
      supportEnabled = !supportEnabled;
      reset();
    },
    add,
    reset,
    get enabled() {
      return enabled;
    },
    toggle() {
      enabled = !enabled;
      reset();
      return enabled;
    },
    profile(value) {
      profiling = value;
      reset();
    },
    report() {
      const result = {};
      for (const key of Object.keys(samples)) {
        const a = samples[key].slice().sort((a, b) => a - b);
        const q = (p) => +a[Math.ceil(a.length * p) - 1].toFixed(2);
        result[key] = { n: a.length, p50: q(0.5), p95: q(0.95), max: q(1) };
      }
      return result;
    },
    dispose() {
      enabled = profiling = false;
      memo = null;
      undo.reverse().forEach((f) => f());
      undo.length = 0;
    },
  };
};
