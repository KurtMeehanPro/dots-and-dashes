# Settled Morse map tests

Run `node --test tests/*.test.js` from the repository root with a recent Node.js. The tests require no npm packages.

- The portable tests in `app.test.js` and `static-map.test.js` cover the codebook, all four settled filters, and deliberately corrupted observations. They use the real renderer with a simulated DOM.
- Four additional tests require macOS with a graphical session, system WebKit and `/usr/bin/osascript`. They run automatically on macOS and report skips elsewhere. Use `node --test tests/static-map.test.js` to rerun the native checks with the fixture and coverage checks. A complete visual check needs all four native cases to pass.

The independent table in `itu.js` follows [ITU-R M.1677-1, Annex 1, Part I, §1](https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en). Review changes against the recommendation. Keep display abbreviations and category names separate. The 57 labels use 55 paths because K and Invitation share one code, as do X and multiplication. All includes 65 edges, including unlabeled junctions.

The checker starts at Press and follows actual connector endpoints. It reads circles and bars before checking the path IDs, glyphs, titles, categories and accessible names. The offscreen browser loads the local page and advances its frame clock to each settled view. It compares the pixels that disappear when marks are hidden with and without the badges and Press. This catches the partially covered sixth and eighth dots leading to Error in the earlier All layout. The test uses same-render comparisons so it needs no stored screenshots.

The four cases cover desktop, narrow desktop with classic scrollbars, portrait and landscape at 1× or 2×. The scrollbar preference applies only to the test process. These checks cover settled maps. They do not measure animation timing or physical-device behavior.
