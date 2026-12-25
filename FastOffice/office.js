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

function stats(game, helpers, env, pass) {
  const life = game.Lifecycle,
    root = life.$rootScope,
    settings = root.settings;
  const h = life.employeeStatHelpers,
    previous = life.EmployeeStats;
  const scene = env.scene();
  life.EmployeeStats = {};
  life.AnyEmployeesAtWork = life.AnyEmployeesWorking = false;
  life.NumberOfEmployees = 0;
  let redraw = false,
    speeds = false;
  function visit(desk) {
    const employee = desk.employee;
    if (!employee) return;
    life.NumberOfEmployees++;
    const training = h.isTraining(settings.date, employee);
    const state = h.getEmployeeState(employee, training);
    const present = h.isEmployeeAtWork(settings.date, employee, state);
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
    const old = previous[employee.id];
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
    const role = employee.skill || employee.employeeTypeName;
    if (role === "Manager" || role === "HrManager") speeds = true;
  }
  for (const desk of new Set(settings.office.workstations)) visit(desk);
  for (const employee of settings.unassignedEmployees) visit({ employee });
  if (speeds) life._loadEmployeeSpeeds();
  if (redraw) game.overlayController.stage.update();
  root.enableNextDayButton =
    !game.timeMachineActive &&
    !life.AnyEmployeesAtWork &&
    life.NumberOfEmployees > 0;
}

module.exports = { drawFloor, stats };
