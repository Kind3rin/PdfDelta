import { test, expect } from '@playwright/test';
import local from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await local.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
const start = () => new URL('?fbclid=release', process.env.PDFDELTA_TEST_URL || site.origin).href;

test('late stylesheet and library readiness recover without a second navigation', async ({page}) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Deliver the real files and hold their availability just past window.load.
  await page.addInitScript(() => {
    let ready = false;
    const sheet = Object.getOwnPropertyDescriptor(HTMLLinkElement.prototype, 'sheet');
    Object.defineProperty(HTMLLinkElement.prototype, 'sheet', {
      ...sheet,
      get() {
        if (!ready && this.href.endsWith('/workspace.css')) return null;
        return sheet.get.call(this);
      },
    });
    let zip;
    Object.defineProperty(window, 'JSZip', {
      configurable: true, set(value) { zip = value; }, get() { return ready ? zip : undefined; },
    });
    window.addEventListener('load', () => setTimeout(() => { ready = true; }, 120));
  });
  await page.goto(start());
  await expect(page.locator('#homeUpload')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('#bootNotice')).toHaveCount(0);
  await page.locator('#homeDemo').click();
  await expect(page.locator('[data-page]')).toHaveCount(3);
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  expect(errors).toEqual([]);
});

test('missing CSS offers retry and keeps the original query intact', async ({page}) => {
  await page.route('**/workspace.css', route => route.abort());
  await page.goto(start());
  await expect(page.locator('#bootNotice.failed a')).toBeVisible({ timeout: 6500 });
  await expect(page.locator('#homeUpload')).toHaveCount(0);
  await page.unroute('**/workspace.css');
  await page.locator('#bootNotice a').click();
  await expect(page.locator('#homeUpload')).toBeVisible();
  expect(page.url()).toBe(start());
});

test('a single 503 on the reader CSS and a library recovers before the home opens', async ({ page }) => {
  const errors = [], requests = new Map();
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/\/(reader-search\.css|jszip\.min\.js)(\?.*)?$/, route => {
    const url = new URL(route.request().url());
    const file = url.pathname.split('/').pop();
    const count = (requests.get(file) || 0) + 1;
    requests.set(file, count);
    if (count === 1) return route.fulfill({
      status: 503, headers: { 'Retry-After': '0' }, contentType: 'text/html', body: 'Temporary outage',
    });
    return route.continue();
  });
  await page.goto(start());
  await expect(page.locator('#homeUpload')).toBeVisible();
  expect([...requests.keys()].sort()).toEqual(['jszip.min.js', 'reader-search.css']);
  expect([...requests.values()]).toEqual([2, 2]);
  expect(page.url()).toBe(start());
  await page.locator('#homeDemo').click();
  await page.locator('#wsFind').click();
  await page.locator('#wsQuery').fill('proposta');
  await expect(page.locator('#wsMatches')).toHaveText(/^1 \/ [1-9]/);
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  expect(errors).toEqual([]);
});
