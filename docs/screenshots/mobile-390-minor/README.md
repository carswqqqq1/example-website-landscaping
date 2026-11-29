# 390px mobile pass, smaller items

Measured in CI with Playwright 1.61.0 in Chromium at 390x844, device pixel ratio 2, mobile and touch on, cookie consent stored. Pages: home, services, contact, cost calculator, Scottsdale landscaping. Before is master at a155e65, after is this branch. Each image has before on the left and after on the right.

- `footer-two-columns.jpg`: under 480px, Services and Company sit side by side and Resources lists in two columns. Contact and the brand block stay full width. Every page is 530px shorter at 390.
- `read-reviews-size.jpg`: the footer "Read reviews" link was 11.52px. It is 13px under 640px.
- `area-links.jpg`: short area links like Mesa were 30px wide. They get 8px of tap area on each side, with a matching negative margin, so they look the same.
- `consent-box.jpg`: the consent checkbox is 28px on phones (was 24px). The whole label row was already a 44px tall target.
- `build-step-photo.jpg`: the first build step photo was a 536x670 crop, 1.37x at 390. It is now a 670x670 crop of the same source photo (before-30.jpg, 880x670), 1.72x. That is the most the source allows. It has a new file name because `/img/*` is cached as immutable.

`report.json` has, per page and side: layout shift after load and after a full scroll, overflow count, page height, tap targets under 44px, text under 12px, images under 1.9x density, JS errors and failed requests.
