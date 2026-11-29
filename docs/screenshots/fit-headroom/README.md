# Fit width headroom, Nov 29

Follow-up to PR 71. Three fixes: the cost calculator table header, the last line of the topic paragraphs on phoenix-outdoor-kitchens at 768, and at least 1.5em of headroom on the em fit widths where the copy allows it.

- `probe/ranges.json`: for each fit width, the scan of max-width values (in em) and the ranges where the fallback faces and the web font give the same line count in both renderings (`full` is Chromium with CI Linux font hinting, `none` is `--font-render-hinting=none`). `headroom_em` is the distance from the chosen value to the nearer edge of its range. `open` means the range runs past the end of the scan. Entries `g1` to `g6` are the per-element widths that replace the shared values `f11` and `f16`.
- `probe/after-*.json`: every fit block and the cost calculator headers after the change, at 390, 768 and 1440, as [block, text, fallback lines, web font lines, fallback last-line ratio, web font last-line ratio]. A last-line ratio is the width of the last line over the block width.
- `cls/before-*.json`: all 53 pages on master 9846ae9. `cls/after-*.json`: all 53 pages with this change. Median of 3 runs for slow 4G with 4x CPU and for fonts held 1.5s, at 390, 768 and 1440.

Measured in temporary GitHub Actions runs, since removed.
