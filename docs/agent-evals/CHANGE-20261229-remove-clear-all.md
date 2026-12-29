# Remove whole-editor formatting reset

The user accidentally cleared the formatting of the final Eurodollar insight text block, then requested removal of 전체초기화. The shared selection toolbar now provides only selection-scoped formatting removal. The whole-editor reset handler and its visibility prop are removed, including the two callers that previously hid the button.

Scope: UI only; no research content, storage or collaboration behavior changes. Formatting recovery is recorded separately in the canonical local data directory.

Validation: TypeScript check passed; all 97 test files and 738 tests passed; production build passed. Existing bundle size and Browserslist data warnings remain. Build-generated companion corpus changes are excluded from this release.

Production browser verification is recorded separately in the canonical collaboration deployment record.
