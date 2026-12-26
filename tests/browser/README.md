# Browser verification

The Playwright dependency is pinned in `package-lock.json`. Browser runtimes and
reports stay under ignored `dist/`; they are not runtime dependencies or site assets.

```sh
npm ci
npm run test:browsers:install
npm run test:browsers
npm run test:accessibility
```

On Linux install OS dependencies with
`npm run test:browsers:install -- --with-deps` (used by CI). The static test server
starts and stops automatically. `PDFDELTA_TEST_URL` optionally targets a published
deployment. `PLAYWRIGHT_BROWSERS_PATH` can override the project-local runtime path.

The suite runs Chromium, Firefox and WebKit at desktop (1440×1050) and mobile
(390×844) sizes. Mobile cases use touch interactions; Firefox uses a narrow viewport
because Playwright does not support Firefox's mobile emulation option. This is not
physical-device testing and the WebKit runtime is not the Safari application.

The 184 cases run in six configurations for a total of 1,104 checks. Covered journeys include

- Direct PDF selection during startup, search with a file size, conversion direction, list preference and contextual actions above the fold.
- Search and highlighting for OCR amounts, including decimal separators split by spaces.
- Scanning, automatic corners, touch and keyboard crop adjustments, EXIF orientation, preview, export, recovery and OCR hand-off.
- Password entry, permission checks, rollback on cancellation and guarded export.
- Protected downloads of ten separate PDFs or a merged file, including colliding names and page edits.
- Earlier catalog access, file selection, local preferences, delayed PDF engine, cancellation, recovery and worker reuse during export.
- Recovery from a temporary 404 with the real browser HTTP cache and the same tracked URL. This test always uses local HTTP, even with `PDFDELTA_TEST_URL`.
- A transient 503 on both a stylesheet and a library recovers without a second navigation.
- Document order, shared resources, visual splitting, bookmarks, actual byte limits and grayscale scans.
- Target file size, protected input, cancellation, comparison, download and undo with the illustrated travel guide.
- Shared demo links with tracking parameters and standalone batch examples.
- History navigation, downloads of older revisions, branching and discarding history.
- Visual and textual comparison of two PDFs and printable HTML reports.
- Keyboard navigation and editor focus. The separate Chromium accessibility audit checks 120 views using axe-core.
- Word, Excel and PowerPoint imports and exports, headers and page fields, print areas, charts, reordered files, excluded pages and merged PDF contents.
- Mixed pages with existing text, multi-page corrections, undo, TXT, PDF and resumed search.
- Thumbnail recycling on short documents, cancellation and very tall receipt pages.
- Local OCR, offline language cache, OCR cancellation, corrections, image alignment,
  text search on rotated pages and preserving visible pixels in the searchable PDF.
- Manual redaction of text and images, checking the reconstructed document.
- One reader for a whole batch of illustrated files after an interrupted worker download.
- Batch processing from the home screen or an edited workspace, JSON presets,
  retries, cancellation and individual PDF files in ZIP archives.
- Search from the keyboard, favorites, theme persistence, file drops and blank PDF generation.
- Partial downloads, range selection, undo, lazy previews and before/after comparison.
- Text and signature positioning, multiple PDF sources and mixed image/PDF order.
- Compression with text, fields and attachments, raster output, size fallback,
  cancellation and ZIP entries with colliding filenames.

- Home → demonstration PDF → rotate → undo/redo → real download → upload the
  downloaded file in a fresh tab. Output page count, rotations and extracted text
  are checked independently with pdf-lib and PDF.js.
- Invalid PDF → visible, focused error inside the viewport → choose another file
  → successful import, without horizontal overflow.
- Synthetic owner-restricted PDF → local decryption → rotation → failed import of
  a password-protected document preserves the existing pages → downloadable,
  readable output. The source is unchanged and no external requests are allowed.

HTML report: `dist/browser-report/index.html`. JSON, exported PDFs and failure
traces: `dist/browser-results/`. Successful cases attach desktop/mobile screenshots
and PDF inspection results. Opening/export timings describe synthetic fixtures on
the test machine and are not general performance guarantees.

GitHub Actions runs six engine and viewport combinations in seven Linux jobs.
WebKit desktop uses two parallel Playwright shards (`--shard=1/2` and
`--shard=2/2`) with separate reports. Append either option to the command for
`--project=webkit-desktop` to reproduce a single shard. Pages deployment requires
all seven jobs and the Windows verification to pass.
