Fast Office reduces repeated work in large offices, from calculating employee speeds to drawing desk labels when switching floors.

**Download FastOffice-0.4.0.zip** under Assets. Unzip it and copy the FastOffice folder into the game's mods directory. Enable it under Mods and restart. Back up your save first.

| Operation | Without mod | With mod |
|---|---:|---:|
| Employee speed calculation | 2.292 ms | 0.470 ms |
| Employee statistics | 0.398 ms | 0.256 ms |
| Draw order for 144 objects | 44.25 ms | 3.14 ms |
| Label layer redraws for 125 seated staff | 251 | 1 |

Measured on one save with 303 seated employees. Times are medians from isolated routines. The redraw count uses a mock display. Actual frame rates and total loading times vary.

Tested on macOS with Startup Company 1.24. Press F8 to open the profiler, F9 to toggle optimizations and Shift + F8 to save a report.

[Installation and benchmark methodology](https://github.com/h3lpkey/fastoffice/tree/v0.4.0#readme)
