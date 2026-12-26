import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import verification from '../../verify-local.js';

// Keep the real HTTP cache enabled. Playwright routing would disable it and
// mask a negative cache entry. A first visit has no controlling service worker.
test.use({ serviceWorkers: 'block' });

test('Riprova recovers the same versioned bootstrap after a transient 404', async ({ page }) => {
  const { headers } = JSON.parse(await readFile(new URL('../../vercel.json', import.meta.url), 'utf8'));
  const prefix = '/assets-0123456789abcdef/';
  const entry = prefix + 'bootstrap.mjs';
  const responses = [];
  const local = await verification.startStaticServer();
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    for (const rule of headers) {
      if (new RegExp('^' + rule.source + '$').test(path)) {
        for (const { key, value } of rule.headers) res.setHeader(key, value);
      }
    }
    if (path === entry && !responses.length) {
      responses.push(404);
      return res.writeHead(404, { 'Content-Type': 'text/html' }).end('Not found');
    }
    try {
      // Exercise the current source without a dist/site build or a remote host.
      const source = path.startsWith(prefix) ? '/' + path.slice(prefix.length) : path;
      const response = await fetch(local.origin + source);
      if (path === entry) responses.push(response.status);
      const body = path === '/'
        ? (await response.text()).replace('src="bootstrap.mjs"', 'src="' + entry + '"')
        : Buffer.from(await response.arrayBuffer());
      res.writeHead(response.status, { 'Content-Type': response.headers.get('Content-Type') || 'text/plain' }).end(body);
    } catch { res.writeHead(502).end(); }
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/?fbclid=retry-test';
    await page.goto(url);
    expect(responses).toEqual([404]);
    await expect(page.locator('#homeSearch')).toHaveCount(0);
    await page.locator('#bootNotice').getByRole('link', { name: 'Riprova' }).click();
    await expect(page.locator('#homeSearch')).toBeVisible();
    expect(responses).toEqual([404, 200]);
    await expect(page).toHaveURL(url);
    await page.locator('#homeSearch').fill('Unisci PDF');
    await expect(page.locator('[data-home-tool="merge"]')).toBeVisible();
    await expect(page.locator('[data-home-tool="split"]')).toHaveCount(0);
    await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
  } finally {
    await page.close();
    server.close();
    local.server.close();
  }
});
