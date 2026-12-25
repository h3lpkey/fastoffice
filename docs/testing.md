# Testing Fast Office

Run the unit tests with Node.js. For a replay, supply your own trusted macOS installation of Startup Company 1.24 and a local save.

```sh
node tools/test.js
node tools/replay.js "/path/to/dest/game.min.js" "/path/to/sg_example.json"
```

The replay verifies the tested bundle hash before loading selected routines in memory. It uses substitute collection helpers, inactive schedules, a simulated workstation listener and a mock canvas. Set `FAST_CHECK=1` to skip repeated timings. Keep game code, saves and raw profiles out of Git.

## Reading a report

- `metrics` stores up to 600 recent samples per row. Times are milliseconds. Backlog counts desks. Frame times come from animation callbacks.
- `simulation` covers the profiling session. It includes production calls, ticket releases and timings by employee role and state.
- `graphics.floors` covers the latest 24 floor builds. Look at item creation, seating, labels, grid drawing and the final overlay paint.
- `graphics.slowFrames` keeps the 30 longest gaps of at least 50 ms between callbacks, with operations observed in each interval. A gap can include unmeasured work. Nested timings overlap, so adding them can double count time.
- `graphics.counts` includes queued and merged updates on the optimized path. F9 and panel visibility changes reset the session.

For a bug report, include the game version, platform, approximate staff count, game speed, floor size, other active mods and steps to reproduce. Review any report before sharing it. A full save is rarely needed.
