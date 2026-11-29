# 390px mobile pass

Measured in CI with Playwright 1.61.0 in Chromium at 390x844, device pixel ratio 2, mobile and touch on, cookie consent stored. Pages: home, services, contact, cost calculator, Scottsdale landscaping. Before is master at bf44354, after is this branch. Each image has before on the left and after on the right.

- `menu-call-spacing.jpg`: the phone link in the open menu read "Call(480) 555-0142". On phones the link is inline-flex, which trims the trailing space in its `::before`, so the space is now a no-break space.
- `quote-field-16px.jpg`: form fields were 15px, and iOS Safari zooms the page when a field under 16px gets focus. Text inputs, selects and textareas in `.form-field`, plus the checklist gate input, are 16px under 768px. Chromium doesn't zoom, so the image only shows the size change.
- `footer-credit.jpg`: the credit link wrapped under "Demo site by Arroyo Marketing" and left the dot at the end of the line. The dot is now its own span, hidden under 768px, and the link takes its own line.
- `calculator-slider.jpg`: the yard size slider drew the browser's default blue. It now uses the site green.

`report.json` has, per page and side: layout shift after load and after scrolling the whole page, overflow count, fields under 16px, page height, JS errors and failed requests.
