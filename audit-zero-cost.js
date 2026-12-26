const fs = require("node:fs");
const path = require("node:path");

const root = __dirname;
const runtimeFiles = new Set([
  "_headers",
  "app.js",
  "bootstrap.mjs",
  "startup.mjs",
  "preferences.mjs",
  "pdf-engine.mjs",
  "scanner-engine.mjs",
  "scanner-files.mjs",
  "scanner-crop.mjs",
  "scanner-crop.css",
  "scanner-demo.mjs",
  "scanner.mjs",
  "scanner.css",
  "pdf-protect.mjs",
  "pdf-protect-worker.mjs",
  "protect-dialog.mjs",
  "protect-dialog.css",
  "protect-export.mjs",
  "password-dialog.mjs",
  "password-dialog.css",
  "pdf-unlock.mjs",
  "pdf-unlock-worker.mjs",
  "editor-history.mjs",
  "editor-renderer.mjs",
  "editor-geometry.mjs",
  "workspace.mjs",
  "workspace-flow.mjs",
  "workspace-merge.mjs",
  "split.mjs",
  "split-engine.mjs",
  "split-preview.mjs",
  "split-preview.css",
  "split.css",
  "home.mjs",
  "workspace-reader.mjs",
  "workspace-comparison.mjs",
  "comparison-pixels.mjs",
  "comparison-report.mjs",
  "comparison-text.mjs",
  "workspace-history.mjs",
  "comparison.css",
  "reader-search.css",
  "icons.mjs",
  "studio-paper.svg", "tool-search.mjs", "stationery.mjs",
  "delta.svg",
  "demo.mjs",
  "tool-progress.mjs",
  "pdf-compress.mjs",
  "compression-target.mjs", "compression-demo.mjs",
  "compression-dialog.mjs", "compression-dialog.css",
  "compression-preview.mjs", "compression-preview.css",
  "office-import.mjs",
  "office-package.mjs",
  "office-dialog.mjs",
  "office-examples.mjs",
  "office-results.mjs",
  "import-xlsx-print.mjs",
  "import-docx-headers.mjs",
  "import-pptx-chart.mjs",
  "import-docx.mjs",
  "import-xlsx.mjs",
  "import-pptx.mjs",
  "office-dialog.css",
  "office-export.mjs",
  "office-page.mjs",
  "office-tables.mjs",
  "office-xlsx.mjs",
  "office-docx.mjs",
  "office-pptx.mjs",
  "ocr.mjs",
  "ocr-document.mjs",
  "ocr-mixed.mjs",
  "ocr-review.mjs",
  "ocr-engine.mjs",
  "scan-geometry.mjs",
  "ocr.css",
  "redaction.mjs",
  "redaction.css",
  "workflow.mjs",
  "workflow-model.mjs",
  "workflow.css",
  "account.mjs",
  "account-config.mjs",
  "account-preferences.mjs",
  "workspace-model.mjs",
  "tool-catalog.mjs",
  "workspace.css",
  "index.html",
  "manifest.webmanifest",
  "privacy.html",
  "styles.css",
  "sw.js",
]);

const blockedRuntimePatterns = [
  /https:\/\/unpkg\.com/i,
  /https:\/\/cdn\.jsdelivr\.net/i,
  /https:\/\/api\./i,
  /openai/i,
  /stripe/i,
  /supabase/i,
  /firebase/i,
  /vercel/i,
  /netlify\.toml/i,
  /wrangler\.toml/i,
];

const ignoredDirs = new Set([".git", ".codex-attachments", ".ruflo", "graphify-out", "node_modules", "dist"]);
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoredDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
}

walk(root);

const textExtensions = new Set([".html", ".js", ".mjs", ".css", ".md", ".json", ".webmanifest", ".txt", ""]);
const failures = [];
let totalBytes = 0;

for (const file of files) {
  const stat = fs.statSync(file);
  totalBytes += stat.size;
  const rel = path.relative(root, file).replace(/\\/g, "/");
  if (stat.size > 25 * 1024 * 1024) failures.push(`${rel}: file oltre 25 MB`);
  if (!runtimeFiles.has(rel)) continue;
  if (!textExtensions.has(path.extname(file))) continue;
  const content = fs.readFileSync(file, "utf8");
  for (const pattern of blockedRuntimePatterns) {
    const accountBoundary = ['account-config.mjs', 'index.html', '_headers'].includes(rel) && pattern.source === 'supabase';
    const checked = accountBoundary ? content.replaceAll('https://vpkctxqeopuxqedhyzia.supabase.co', '') : rel === 'privacy.html' ? content.replace('Google comunica a Supabase', 'Google comunica al provider') : content;
    if (pattern.test(checked)) failures.push(`${rel}: pattern bloccato ${pattern}`);
  }
}

if (files.length > 20000) failures.push(`troppi file per Cloudflare Pages Free: ${files.length}`);
if (totalBytes > 20 * 1024 * 1024) failures.push(`deploy troppo grande per MVP statico: ${totalBytes} bytes`);

if (failures.length) {
  console.error(JSON.stringify({ ok: false, failures, files: files.length, totalBytes }, null, 2));
  process.exitCode = 1;
} else {
  console.log(JSON.stringify({ ok: true, files: files.length, totalBytes }, null, 2));
}
