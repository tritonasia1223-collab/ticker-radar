# Automatically fit mini-app height

The user requested removal of the mini-app height input and automatic sizing to its content. HTML blocks now attach a runtime size observer on load. Content mutations, images, fonts, details toggles and width changes trigger measurement. The viewport floor is excluded when content shrinks. The editor no longer exposes the height input.

Stored HTML/height, sandbox permissions, content saving and collaboration are unchanged. The initial saved height remains a loading fallback. Observers and listeners are removed when the view unmounts or navigates.

Synthetic browser validation passed: stored height 1200 shrank to 184px; expanding details grew to 604px and collapsing returned to 184px; asynchronous content grew to 414px; replacing the source with a short document shrank to 36px; changing width from 882px to 322px grew from 184px to 256px and returned to 184px when widened. Height inputs: 0; onChange calls: 0; sandbox unchanged. Temporary fixture files were removed after validation.

TypeScript check passed. All 97 regression test files and 738 tests passed. Production build passed; existing bundle size and Browserslist data warnings remain. Generated companion corpus changes are excluded from the release. Actual production verification is recorded in the canonical collaboration deployment JSON.
