"use strict";

// Only batch a non-ticking overlay during synchronous construction. Restore
// both methods before callbacks, including the delayed skyscraper callback.
module.exports = function layout(Game, Helpers, active) {
  const original = Helpers.InitializeFloor;
  if (typeof original !== "function") return () => {};
  function build(...args) {
    const overlay = Game.overlayController;
    if (
      !active() ||
      !overlay ||
      typeof overlay.updateOverlayPositions !== "function"
    )
      return original.apply(this, args);
    const stage = overlay.stage;
    const batch =
      stage &&
      stage.tickOnUpdate === false &&
      typeof stage.update === "function";
    const place = overlay.updateOverlayPositions;
    const draw = batch && stage.update;
    const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    const ownPlace = own(overlay, "updateOverlayPositions");
    const ownDraw = batch && own(stage, "update");
    let pending = false,
      repaint = false,
      done = false,
      params;
    overlay.updateOverlayPositions = () => {
      pending = true;
    };
    if (batch)
      stage.update = function (...args) {
        repaint = true;
        params = args;
      };
    function flush() {
      if (done) return;
      done = true;
      if (ownPlace) overlay.updateOverlayPositions = place;
      else delete overlay.updateOverlayPositions;
      try {
        if (pending) place.call(overlay);
      } finally {
        if (batch) {
          if (ownDraw) stage.update = draw;
          else delete stage.update;
          if (repaint) draw.apply(stage, params);
        }
      }
    }
    const callback = args[0];
    if (typeof callback === "function")
      args[0] = function (...values) {
        flush();
        return callback.apply(this, values);
      };
    try {
      return original.apply(this, args);
    } finally {
      flush();
    }
  }
  Helpers.InitializeFloor = build;
  return () => {
    if (Helpers.InitializeFloor === build) Helpers.InitializeFloor = original;
  };
};
