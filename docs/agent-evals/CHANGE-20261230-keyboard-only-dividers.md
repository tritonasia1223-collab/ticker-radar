# Keep in-text keyboard dividers

Remove divider buttons from block insertion, caret insertion, text editor headers and the comparison insight editor. Remove the unused imperative button method. Keep the existing --- Enter implementation unchanged, including line removal with Backspace, and keep legacy divider rendering for saved cards.

The user also requested converting the current Eurodollar card's standalone divider blocks. That content-only operation is separately backed up and recorded in the canonical local data directory; it does not run automatically for other research cards.

Synthetic browser verification passed: --- Enter serialized as an in-text ─── line, with the block count unchanged at 3. Text before/after the line and its existing red mark were preserved. Divider insertion buttons: 0. An existing legacy divider still rendered. Temporary fixture files were removed after verification. TypeScript check passed.

All 98 regression test files and 740 tests passed; production build passed. Existing bundle-size and Browserslist data warnings remain. Generated companion corpus changes are excluded. The card conversion changed 2 standalone dividers to in-text lines (65 → 63 blocks) while preserving every original marked text segment and all table/chart/image data in order. Deployment verification is recorded in the canonical collaboration JSON.
