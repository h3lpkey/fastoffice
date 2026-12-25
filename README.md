<img src="FastOffice/thumbnail.png" width="96" alt="Fast Office logo" align="right">

# Fast Office

An unofficial performance mod for **Startup Company 1.24**. Built for large offices where switching floors, updating desk labels and running the simulation at high speed can make the game stutter.

[Download FastOffice-0.4.0.zip](https://github.com/h3lpkey/fastoffice/releases/download/v0.4.0/FastOffice-0.4.0.zip) · [Русский](docs/README.ru.md) · [Report an issue](https://github.com/h3lpkey/fastoffice/issues)

## What changes

- **Switching floors.** The game can repaint the entire label layer as each employee takes a seat. Fast Office waits until the desks are in place, then paints the layer once. It also indexes occupied cells to calculate which objects belong in front.
- **Running a large office.** Employee updates reuse desk lookups and shared furniture and benefit checks. Manager bonuses still update in the original order.
- **Keeping labels current.** When a desk already has an update waiting, its latest status replaces the pending one. Other desks keep their place in the queue.

The mod uses the game's mod loader. It leaves game files and the save format intact. Back up your save before trying it. Tested on macOS with version 1.24. Other platforms are unverified. Mods that change the same simulation or rendering functions may conflict.

## Without vs. with Fast Office

One late-game save with **303 seated employees** on an Apple M1 Mac. Lower is better.

| Operation | Without mod | With mod |
|---|---:|---:|
| Recalculate employee speeds | 2.292 ms | 0.470 ms |
| Refresh employee statistics | 0.398 ms | 0.256 ms |
| Calculate draw order for 144 objects | 44.25 ms | 3.14 ms |
| Calculate draw order for 185 objects | 25.55 ms | 1.44 ms |
| Calculate draw order for 52 objects | 0.46 ms | 0.09 ms |
| Label layer redraws on a floor with 125 seated employees | 251 | 1 |

These are isolated measurements. Draw order is one part of loading a floor. Total loading time and FPS also depend on the renderer, camera, hardware and save.

<details>
<summary>How the measurements were taken</summary>

The replay runs routines from the installed game in Node.js 22.18.0. The unmodified employee routines run in a separate context without mod hooks. Both cases use the same saved data. The test alternates order and reports the lower median after warm-up, with 200 samples per employee operation and 20 per floor per mode. Employee tests use inactive schedules. The grid test runs the game's depth traversal without sprites. A mock display counts label redraw requests during a simulated floor build.

The compatibility replay checked 18 save snapshots and 41 floor layouts. It compares employee results, support events, production choices, desk updates and object depth. It cannot cover every game state or GPU behavior.

</details>

## Install

1. Quit the game. Download the **FastOffice-0.4.0.zip** release asset and unzip it.
2. In the game's **Mods** menu, **Browse files** opens the mods directory. If you need to locate it first, open that folder and quit the game before copying.
3. Copy the entire **FastOffice** folder into that directory. Check for `mods/FastOffice/mod.json` and `mods/FastOffice/start.js`. Keep a single copy.
4. Start the game, enable **Fast Office** under **Mods**, restart and load a save.

To remove it, disable the mod, quit and remove only the FastOffice folder. From a source checkout, macOS users can also run `bash tools/install-mac.command` for a fresh installation.

## Check your own save

| Key | Action |
|---|---|
| F8 | Show or hide the performance panel |
| F9 | Toggle optimizations and reset measurements |
| Shift + F8 | With the panel visible, save a local JSON report in your home folder |

On a Mac, hold Fn if needed. Recording starts when you open the panel. Closing it clears the samples. Reports stay on your computer unless you share them.

For a fair comparison, reload the same save for each run. Keep the floor, camera, speed and zoom fixed. Try a separate run with the same sequence of floor switches. Save each report before changing modes. F9 leaves profiling hooks installed. For a fully unmodified baseline, disable the mod in the menu and restart.

[Read the profiling and replay guide](docs/testing.md)
