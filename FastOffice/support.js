"use strict";

// Keep the game's ticket object, completion handler, priorities and payoffs.
// Rebuild team membership on the first request in each production pass.
function assign(life, helpers, pass, person, excluded, fallback) {
  const row = life.EmployeeStats[person.id];
  if (!row || typeof person.supportTeamId !== "string") return fallback();
  if (
    person.isTraining ||
    row.employeeState === "Sick" ||
    row.employeeState === "SentHome"
  )
    return;
  if (!pass.teams) {
    const teams = new Map();
    for (const product of life.$rootScope.settings.products) {
      for (const team of product.supportTeams) {
        if (typeof team.id !== "string") return fallback();
        if (!teams.has(team.id)) teams.set(team.id, { product, team });
      }
    }
    pass.teams = teams;
  }
  const group = pass.teams.get(person.supportTeamId);
  if (!group) return;
  let best;
  for (const ticket of group.product.tickets) {
    if (
      ticket.id == excluded ||
      (ticket.employeeId !== null && ticket.employeeId !== person.id) ||
      !group.team[ticket.complexity.toLocaleLowerCase()]
    )
      continue;
    if (!Number.isFinite(ticket.ageInHours)) return fallback();
    if (!best || ticket.ageInHours > best.ageInHours) best = ticket;
  }
  if (!best) {
    person.task = { ticketId: null, state: "Stalled" };
    return;
  }
  const totalMinutes = helpers.GetTicketMinutes(best.complexity, person.level);
  best.employeeId = person.id;
  person.task = {
    ticketId: best.id,
    totalMinutes,
    completedMinutes: best.completedMinutes || 0,
    state: "Running",
  };
}

module.exports = function support(
  life,
  helpers,
  env,
  patch,
  current,
  enabled,
  count
) {
  patch(helpers, "TakeNextSupportTicket", function (fn, args) {
    const pass = current();
    if (!pass || !enabled() || !args[0]) return fn.apply(this, args);
    count("ticketSelections");
    return assign(life, helpers, pass, args[0], args[1], () =>
      fn.apply(this, args)
    );
  });
  patch(helpers, "ReleaseSupportTicketByEmployee", function (fn, args) {
    const pass = current(),
      person = args[0],
      root = life.$rootScope;
    if (
      !pass ||
      !enabled() ||
      !person ||
      !root ||
      !root.settings ||
      person.employeeTypeName !== "Supporter" ||
      !person.task ||
      person.task.ticketId ||
      !life.EmployeeStats[person.id] ||
      life.EmployeeStats[person.id].isEmployeeAtWork ||
      !life.employeeStatHelpers ||
      !env.scene ||
      root.selectedWorkstation ||
      pass.cursor < 0
    )
      return fn.apply(this, args);
    // First notification keeps the UI up to date. For subsequent empty releases
    // preserve the synchronous workstation listener, including manager order.
    if (!pass.notified) {
      pass.notified = true;
      return fn.apply(this, args);
    }
    count("emptyNotificationsAvoided");
    const desks = root.settings.office.workstations;
    if (
      pass.previousRows === life.EmployeeStats &&
      pass.lastCursor + 1 === pass.cursor &&
      pass.desks === desks &&
      pass.time === +root.settings.date &&
      ["Stalled", "Stopped"].includes(person.task.state) &&
      life.EmployeeStats[person.id].employee === person
    ) {
      // Adjacent off-shift supporters have no intervening production.
      count("statsPassesAvoided");
      pass.lastCursor = pass.cursor;
      if (pass.speedStable && pass.speedPlan) {
        count("speedPassesAvoided");
        return;
      }
    } else life._loadEmployeeStats();
    life._loadEmployeeSpeeds();
  });
  // ChangeInventory emits once. Only discard the immediate identical echo
  // in the five stock-producing handlers. Never combine separate mutations.
  const completed = env.runners && env.runners.Completed;
  const root = life.$rootScope;
  if (!completed || !root || !helpers.ChangeInventory) return;
  let scope = null;
  for (const role of [
    "Designer",
    "Developer",
    "LeadDeveloper",
    "SysAdmin",
    "Marketer",
  ]) {
    const source = String(completed[role]);
    if (
      !/ChangeInventory\([^;]*?\),\w+\.\$broadcast\(Enums\.GameEvents\.InventoryChange\)/.test(
        source
      )
    )
      continue;
    patch(completed, role, function (fn, args) {
      if (!current() || !enabled() || args[0] !== root)
        return fn.apply(this, args);
      const prev = scope;
      scope = {};
      try {
        return fn.apply(this, args);
      } finally {
        scope = prev;
      }
    });
  }
  patch(helpers, "ChangeInventory", function (fn, args) {
    if (!scope || scope.inside) return fn.apply(this, args);
    scope.inside = true;
    scope.sent = false;
    try {
      return fn.apply(this, args);
    } finally {
      scope.inside = false;
    }
  });
  patch(root, "$broadcast", function (fn, args) {
    if (!scope || args.length !== 1 || args[0] !== "InventoryChange")
      return fn.apply(this, args);
    if (!scope.inside && scope.sent) {
      scope.sent = false;
      count("inventoryEchoesAvoided");
      return;
    }
    const result = fn.apply(this, args);
    if (scope.inside) scope.sent = true;
    return result;
  });
};
