# Font swap sweep, Nov 29

Layout shift (CLS) when the web fonts replace the fallback fonts, on every demo page, after PRs 67 and 70.

- `cls/before-full.json`, `cls/before-none.json`: all 53 pages on master 178fc0a, at 390, 768 and 1440. Median of 3 runs for slow 4G with 4x CPU and for fonts held 1.5s. `full` is Chromium with CI Linux font hinting, `none` is `--font-render-hinting=none`.
- `cls/after-full.json`, `cls/after-none.json`: the 11 pages this change touches, same method.
- `probe/elems-*.json`: text blocks whose line count differs between the fallback (F) and the web font (W) on master.
- `probe/cand-*.json`: the same blocks at each candidate max-width (in em), as [block, F lines, W lines]. The chosen values sit inside the ranges where F and W match in both renderings.
- `probe/after-*.json`: blocks that still differ after the change. The ones left are below the fold or measure under 0.005.

Measured in temporary GitHub Actions runs, since removed.
