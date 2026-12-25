"use strict";

// Keep the game's employee order. Managers can read a speed written earlier
// in this same pass, or one left by the preceding pass.
function indexedSpeeds(life, helpers, env, memo, pass) {
  const settings = life.$rootScope.settings;
  // The game does not reassign desks or edit schedules during _produceAll.
  // A fresh production call always starts with a cold plan.
  let plan = pass && pass.speedPlan;
  if (!plan) {
    const desks = new Map();
    for (const desk of settings.office.workstations) {
      if (!desk.employee) continue;
      const id = desk.employee.id;
      if (typeof id !== "string") return false;
      if (!desks.has(id)) desks.set(id, desk);
    }
    const staff = helpers.GetAllEmployees(true);
    if (staff.some((person) => typeof person.id !== "string")) return false;
    plan = staff.map((person) => ({ person, desk: desks.get(person.id) }));
    if (pass) pass.speedPlan = plan;
  }
  let stable = true;
  for (const entry of plan) {
    const { person, desk } = entry;
    const baseSpeed = Math.round(person.speed);
    const moodPenalty = Math.round(env.penalty(person));
    const managerBonus = env.manager(person);
    const ceoBonus =
      settings.ceo && settings.ceo.bonus === "TheManager" ? 10 : 0;
    let demandBonus = entry.bonus;
    if (
      demandBonus === undefined ||
      entry.demands !== person.demands ||
      entry.manager !== person.managerId ||
      entry.count !== person.demands.length ||
      entry.deskName !== (desk && desk.deskName)
    ) {
      demandBonus = 0;
      for (const demand of person.demands) {
        const cache =
          memo &&
          (demand.type === "Furniture" || demand.type === "Benefit") &&
          memo[demand.type];
        const info =
          (cache && cache.get(demand.value)) ||
          helpers.GetDemandInfo(demand, person, desk ? desk.deskName : null);
        if (info.fulfilled && info.bonus !== undefined)
          demandBonus += info.bonus;
      }
      demandBonus = Math.round(demandBonus);
      if (pass) {
        entry.bonus = demandBonus;
        entry.demands = person.demands;
        entry.manager = person.managerId;
        entry.count = person.demands.length;
        entry.deskName = desk && desk.deskName;
      }
    } else pass.reused++;
    // Read the current manager first, including any earlier writes in this pass.
    const old = entry.last;
    if (
      old &&
      old === life._employeeSpeeds[person.id] &&
      old.baseSpeed === baseSpeed &&
      old.moodPenalty === moodPenalty &&
      old.ceoBonus === ceoBonus &&
      old.demandBonus === demandBonus &&
      old.managerBonus.speed === managerBonus.speed &&
      old.managerBonus.isAtWork === managerBonus.isAtWork
    ) {
      pass.unchangedSpeeds++;
      continue;
    }
    stable = false;
    const raw =
      baseSpeed +
      (managerBonus.isAtWork ? managerBonus.speed : 0) +
      demandBonus +
      ceoBonus +
      moodPenalty;
    entry.last = life._employeeSpeeds[person.id] = {
      baseSpeed,
      moodPenalty,
      managerBonus,
      ceoBonus,
      demandBonus,
      total: Math.max(0, Math.min(1500, raw)),
    };
  }
  if (pass) pass.speedStable = stable;
  return true;
}

// Only catalog metadata is indexed. Stock and requirements can change
// between two consecutive employees, even within one production pass.
function selectTask(settings, catalog, manager, employee) {
  const plan = settings.productionPlans.find((p) => p.id == manager.planId);
  if (!plan) return null;
  const stock = settings.inventory;
  const role = employee.skill || employee.employeeTypeName;
  const level = catalog.levels.indexOf(employee.level);
  let best;
  for (const name of Object.keys(plan.production)) {
    const amount = plan.production[name];
    const item = catalog.byName.get(name);
    if (
      !(amount > 0) ||
      !item ||
      item.employeeTypeName != role ||
      level < catalog.levels.indexOf(item.employeeLevel)
    )
      continue;
    const inStock = stock[name] || 0;
    const metMinimum = inStock >= amount;
    if (metMinimum && !plan.exceedTargets) continue;
    const needs = item.requirements;
    const typePriority = needs ? 2 : 1;
    // Keep the first item on ties, matching the stable sort.
    if (
      best &&
      (best.metMinimum < metMinimum ||
        (best.metMinimum === metMinimum &&
          (best.inStock < inStock ||
            (best.inStock === inStock && best.typePriority <= typePriority))))
    )
      continue;
    const isRequirementAvailable =
      needs == null ||
      Object.keys(needs).every((key) => (stock[key] || 0) >= needs[key]);
    if (!isRequirementAvailable && plan.skipModulesWithMissingRequirements)
      continue;
    best = {
      name,
      amount,
      inStock,
      metMinimum,
      typePriority,
      isRequirementAvailable,
    };
  }
  return best;
}

module.exports = function simulation(
  life,
  helpers,
  env,
  patch,
  now,
  enabled,
  profiling
) {
  let inProduction = false,
    releasing = false,
    catalog = null;
  let counts, timings;
  function reset() {
    counts = Object.create(null);
    timings = Object.create(null);
  }
  reset();
  function count(key) {
    if (profiling()) counts[key] = (counts[key] || 0) + 1;
  }
  function timed(key, fn, self, args) {
    if (!profiling()) return fn.apply(self, args);
    const start = now();
    try {
      return fn.apply(self, args);
    } finally {
      const ms = now() - start;
      const row =
        timings[key] || (timings[key] = { calls: 0, totalMs: 0, maxMs: 0 });
      row.calls++;
      row.totalMs += ms;
      row.maxMs = Math.max(row.maxMs, ms);
    }
  }
  patch(life, "_produceAll", function (fn, args) {
    count("production");
    const previous = inProduction,
      oldCatalog = catalog;
    catalog = null;
    inProduction = true;
    try {
      return fn.apply(this, args);
    } finally {
      inProduction = previous;
      catalog = oldCatalog;
    }
  });
  patch(helpers, "ReleaseSupportTicketByEmployee", function (fn, args) {
    const person = args[0];
    if (!inProduction || !person || person.employeeTypeName !== "Supporter")
      return fn.apply(this, args);
    const stat = life.EmployeeStats[person.id];
    const empty =
      stat && !stat.isEmployeeAtWork && person.task && !person.task.ticketId;
    count(empty ? "emptyRelease" : "otherRelease");
    const previous = releasing;
    releasing = true;
    try {
      return timed("supportRelease", fn, this, args);
    } finally {
      releasing = previous;
    }
  });
  for (const key of ["_loadEmployeeStats", "_loadEmployeeSpeeds"]) {
    patch(life, key, function (fn, args) {
      count(key.slice(1));
      if (releasing) count("release" + key);
      return fn.apply(this, args);
    });
  }
  for (const state of Object.keys(env.runners || {})) {
    const group = env.runners[state];
    for (const role of Object.keys(group)) {
      const label = state + "." + role;
      patch(group, role, function (fn, args) {
        return inProduction
          ? timed(label, fn, this, args)
          : fn.apply(this, args);
      });
    }
  }
  patch(helpers, "GetNextComponentInProduction", function (fn, args) {
    if (!inProduction || !enabled() || !env.components || !env.levels)
      return timed("planLookup", fn, this, args);
    if (!catalog) {
      const byName = new Map();
      for (const item of env.components)
        if (!byName.has(item.name)) byName.set(item.name, item);
      catalog = { byName, levels: Object.keys(env.levels) };
    }
    return timed("planLookup", selectTask, null, [
      life.$rootScope.settings,
      catalog,
      args[0],
      args[1],
    ]);
  });
  patch(life.$rootScope, "$digest", function (fn, args) {
    if (!profiling()) return fn.apply(this, args);
    const start = now();
    try {
      return fn.apply(this, args);
    } finally {
      const ms = now() - start;
      if (ms >= 16.67) {
        count("slowDigest");
        if (inProduction) count("slowDigestInProduction");
        if (releasing) count("slowDigestInRelease");
      }
    }
  });
  return {
    reset,
    report() {
      return { counts, timings };
    },
  };
};
module.exports.indexedSpeeds = indexedSpeeds;
module.exports.selectTask = selectTask;
