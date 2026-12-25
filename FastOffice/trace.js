"use strict";
// Aggregate synchronous calls between successive animation callbacks. Timings
// are inclusive; nested calls must not be added to their parents.
module.exports = function trace(now, heap) {
  let lastHeap;
  let origin, last, windowOps, floors, active, stalls, counts;
  const round = (n) => Math.round(n * 100) / 100;
  function gap() {
    last = null;
    windowOps = Object.create(null);
  }
  function reset() {
    origin = now();
    gap();
    stalls = [];
    floors = [];
    active = null;
    counts = {
      frames: 0,
      slowFrames: 0,
      requests: 0,
      merged: 0,
      processed: 0,
      maxQueue: 0,
    };
  }
  reset();
  function record(target, key, start, end) {
    const ms = end - start;
    const row =
      target[key] ||
      (target[key] = { calls: 0, totalMs: 0, maxMs: 0, peakAtMs: 0 });
    row.calls++;
    row.totalMs += ms;
    if (ms > row.maxMs) {
      row.maxMs = ms;
      row.peakAtMs = round(start - origin);
    }
  }
  function finish(rows) {
    for (const key of Object.keys(rows)) {
      const row = rows[key];
      row.totalMs = round(row.totalMs);
      row.maxMs = round(row.maxMs);
    }
    return rows;
  }
  function span(key, start, end) {
    if (last !== null) record(windowOps, key, start, end);
    if (active) record(active, key, start, end);
  }
  function floor(fn, self, args) {
    const prev = active,
      ops = (active = Object.create(null)),
      start = now();
    try {
      return fn.apply(self, args);
    } finally {
      active = prev;
      floors.push({
        atMs: round(start - origin),
        durationMs: round(now() - start),
        operations: finish(ops),
      });
      if (floors.length > 24) floors.shift();
    }
  }
  function frame(backlog) {
    const end = now();
    const bytes = heap && heap();
    if (last !== null) {
      counts.frames++;
      const elapsed = end - last;
      if (elapsed >= 50) {
        counts.slowFrames++;
        stalls.push({
          atMs: round(last - origin),
          gapMs: round(elapsed),
          backlog,
          heapDeltaBytes:
            Number.isFinite(bytes) && Number.isFinite(lastHeap)
              ? bytes - lastHeap
              : null,
          operations: finish(windowOps),
        });
        stalls.sort((a, b) => b.gapMs - a.gapMs);
        if (stalls.length > 30) stalls.pop();
      }
    }
    lastHeap = bytes;
    last = end;
    windowOps = Object.create(null);
  }
  return {
    reset,
    gap,
    frame,
    span,
    floor,
    get counts() {
      return counts;
    },
    report: () => ({
      durationMs: round(now() - origin),
      counts,
      slowFrames: stalls,
      floors,
    }),
  };
};
