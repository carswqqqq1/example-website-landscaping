# Leftover font-swap shifts

Measured in temporary GitHub Actions runs (removed), in Chromium with CI Linux full hinting (`full`) and `--font-render-hinting=none` (`none`).

- `cls/before-*.json`: master 5e54e6c. `cls/after-*.json`: this branch. Median of 3 runs, for slow 4G with 4x CPU and for web fonts held 1.5s, at 390, 768 and 1440.
- `probe/elems-*.json`: text blocks on master whose line count differs between the fallback font (master's faces F, PR 67's faces N) and the web font (W).
- `probe/cand-*.json`: the same line counts for each max-width candidate, one fresh page per candidate. The chosen widths sit in the middle of the ranges where F, N and W agree in both renderings.
- `probe/after-*.json`: the blocks that still differ on this branch (all below the fold, or no measured shift).
