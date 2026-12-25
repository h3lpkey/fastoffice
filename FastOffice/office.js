"use strict";

// Called only while the floor builder runs. Every query starts at (0,0).
// Index root cells once per draw, reading their live z as rendering proceeds.
function drawFloor(scene, draw, args) {
  if (
    !scene.config ||
    typeof scene._setIndex !== "function" ||
    !scene.itemsInArea
  )
    return draw.apply(scene, args);
  const own = Object.prototype.hasOwnProperty.call(scene, "_setIndex");
  const original = scene._setIndex;
  const roots = scene.itemsInArea().map((entry) => entry.cell);
  scene._setIndex = function (cell) {
    const right = cell.x + cell.item.getWidth();
    const bottom = cell.y + cell.item.getHeight();
    let max = -Infinity;
    for (const candidate of roots) {
      if (candidate.y >= bottom) break;
      if (
        candidate.x < right &&
        candidate.item !== cell.item &&
        candidate.z &&
        candidate.z > max
      )
        max = candidate.z;
    }
    cell.z =
      max === -Infinity
        ? cell.y + this.config.step + cell.x
        : max + this.config.step;
  };
  try {
    return draw.apply(scene, args);
  } finally {
    if (own) scene._setIndex = original;
    else delete scene._setIndex;
  }
}

const fields = [
  "name",
  "isEmployeeAtWork",
  "isWorking",
  "label",
  "employeeState",
  "mood",
  "moodPercentage",
  "progress",
  "speed",
  "managerId",
  "numberOfControlledEmployees",
];
function changed(before, after) {
  // The game concatenates all fields without delimiters. Preserve its equality
  // semantics on a mismatch, but avoid allocating strings for unchanged rows.
  for (const key of fields) {
    if (before[key] !== after[key]) {
      let a = "",
        b = "";
      for (const k of fields) {
        a += before[k];
        b += after[k];
      }
      return a !== b;
    }
  }
  return false;
}

// These roles have no dependency on ticket or contract lookups. Keep cross-desk roles on the full calculation path.
const localRoles = new Set([
  "Developer",
  "LeadDeveloper",
  "Designer",
  "SysAdmin",
  "Marketer",
  "Researcher",
  "Manager",
  "HrManager",
  "Recruiter",
  "ChiefExecutiveOfficer",
]);
function stats(game, helpers, env, pass) {
  const life = game.Lifecycle,
    root = life.$rootScope,
    settings = root.settings;
  const h = life.employeeStatHelpers,
    previous = life.EmployeeStats;
  const scene = env.scene();
  const time = +settings.date;
  const desks = settings.office.workstations;
  const ordered =
    pass.cursor >= 0 &&
    pass.cursor < desks.length &&
    pass.previousRows === previous &&
    pass.time === time &&
    pass.desks === desks &&
    pass.lastCursor >= 0 &&
    pass.lastCursor < pass.cursor &&
    pass.schedules === life._employeeSchedules;
  life.EmployeeStats = {};
  life.AnyEmployeesAtWork = life.AnyEmployeesWorking = false;
  life.NumberOfEmployees = 0;
  let redraw = false,
    speeds = false;
  function visit(desk, index) {
    const employee = desk.employee;
    if (!employee) return;
    life.NumberOfEmployees++;
    const old = previous[employee.id];
    const role = employee.skill || employee.employeeTypeName;
    // Tickets, sales and outsourcing can depend on another employee's work.
    // For local roles outside this interval the runner has not run again.
    const local =
      ordered &&
      (index <= pass.lastCursor || index > pass.cursor) &&
      localRoles.has(role);
    const stable =
      pass.previousRows === previous &&
      old &&
      old.employee === employee &&
      old.workstation === (desk.id == null ? null : desk) &&
      old.name === employee.name &&
      old.speed === employee.speed &&
      old.managerId === employee.managerId &&
      old.numberOfControlledEmployees ===
        employee.numberOfControlledEmployees &&
      old.moodPercentage === Math.floor(employee.mood) &&
      old.mood === helpers.GetMood(employee);
    if (local && stable) {
      life.EmployeeStats[employee.id] = old;
      if (old.isEmployeeAtWork) {
        life.AnyEmployeesAtWork = true;
        if (old.isWorking) life.AnyEmployeesWorking = true;
        pass.activeRows++;
      } else pass.offShift++;
      return;
    }
    const training = h.isTraining(settings.date, employee);
    const state = h.getEmployeeState(employee, training);
    const present = h.isEmployeeAtWork(settings.date, employee, state);
    if (
      !present &&
      stable &&
      pass.previousRows === previous &&
      !old.isEmployeeAtWork &&
      old.employeeState === state &&
      old.isTraining === training
    ) {
      life.EmployeeStats[employee.id] = old;
      pass.offShift++;
      return;
    }
    const working = h.isWorking(employee, present, training);
    const progress = h.getWorkstationProgress(
      employee,
      state,
      training,
      present
    );
    const label = h.getWorkstationLabel(employee, state, training, present);
    const mood = helpers.GetMood(employee);
    if (present) {
      life.AnyEmployeesAtWork = true;
      if (working) life.AnyEmployeesWorking = true;
    }
    const row = {
      employee,
      name: employee.name,
      isWorking: working,
      isEmployeeAtWork: present,
      progress,
      label,
      employeeState: state,
      mood,
      moodPercentage: Math.floor(employee.mood),
      speed: employee.speed,
      managerId: employee.managerId,
      workstation: desk.id == null ? null : desk,
      isTraining: training,
      numberOfControlledEmployees: employee.numberOfControlledEmployees,
    };
    life.EmployeeStats[employee.id] = row;
    if (!old || !desk.id || !changed(old, row)) return;
    if (scene) {
      if (!pass.items || pass.scene !== scene || pass.source !== scene.items) {
        pass.scene = scene;
        pass.source = scene.items;
        pass.items = new Map();
        for (const entry of scene.itemsInArea()) {
          const id = String(entry.item.workstationId);
          if (!pass.items.has(id)) pass.items.set(id, entry.item);
        }
      }
      const item = pass.items.get(String(desk.id));
      if (item) {
        redraw = true;
        game.overlayController.setEmployeeOverlay(desk.id, row);
        env.updateDesk(item, row);
      }
    }
    if (role === "Manager" || role === "HrManager") speeds = true;
  }
  const unique = Array.from(new Set(desks));
  for (let i = 0; i < unique.length; i++)
    visit(unique[i], unique.length === desks.length ? i : undefined);
  pass.lastCursor = pass.cursor;
  pass.desks = desks;
  for (const employee of settings.unassignedEmployees) visit({ employee });
  pass.previousRows = life.EmployeeStats;
  pass.time = time;
  pass.schedules = life._employeeSchedules;
  if (speeds) life._loadEmployeeSpeeds();
  if (redraw) game.overlayController.stage.update();
  root.enableNextDayButton =
    !game.timeMachineActive &&
    !life.AnyEmployeesAtWork &&
    life.NumberOfEmployees > 0;
}

module.exports = { drawFloor, stats };
