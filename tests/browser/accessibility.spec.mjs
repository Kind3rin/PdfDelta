import { expect, test } from '@playwright/test';
import verification from '../../verify-local.js';

let site;
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => { await new Promise(resolve => site.server.close(resolve)); });
test.beforeEach(async ({ page }) => {
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

test('catalog keyboard navigation retains focus through search and favorite changes', async ({ page }) => {
  const search = page.locator('#homeSearch');
  const merge = page.locator('[data-home-tool="merge"]');
  const star = page.locator('[data-save="merge"]');
  const showResults = page.locator('#homeNoResults button');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('zzzz');
  await search.press('ArrowDown');
  await expect(showResults).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(merge).toBeFocused();
  await expect(merge).toHaveAccessibleName(/^Unisci PDF/);
  await page.keyboard.press('/');
  await search.fill('zzzz');
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await search.press('ArrowDown');
  await expect(merge).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(star).toBeFocused();
  await page.keyboard.press('Space');
  await expect(star).toBeFocused();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(star).toHaveAccessibleName('Preferito · Unisci PDF');
  await page.locator('[data-save="split"]').press('Enter');
  await page.locator('.home-filters [data-group="Preferiti"]').press('Enter');
  await star.press('Space');
  await expect(page.locator('[data-save="split"]')).toBeFocused();
  await expect(page.locator('#homeCount')).toHaveText('1 strumento');
  await page.keyboard.press('Space');
  await expect(showResults).toBeFocused();
  await expect(showResults).toBeInViewport();
});

test('all tools remain reachable in dark mode on narrow screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.locator('#themeToggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('#seeAll').press('Enter');
  const first = page.locator('[data-home-tool]').first();
  await expect(first).toBeFocused();
  await expect(first).toBeInViewport();
  expect(await page.evaluate(() => {
    const controls = document.querySelectorAll('.topbar button, .home-filters button, .home-grid button');
    return [...controls].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.innerText);
  })).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press('Enter');
  await expect(page.locator('#flowOpen')).toBeFocused();
});

test('editor and tool picker return keyboard focus to the workspace', async ({ page }) => {
  await page.locator('#themeToggle').click();
  await page.locator('#homeDemo').press('Enter');
  await expect(page.locator('#studioPages')).toBeVisible();
  await page.locator('#studioPages').press('Enter');
  await expect(page.locator('#wsExport')).toBeEnabled();
  const tools = page.locator('#flowAllTools');
  await tools.press('Enter');
  await expect(page.locator('#toolSearch')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(tools).toBeFocused();
  const edit = page.locator('[data-flow-tool="edit-pdf"]');
  const back = page.locator('#flowBack');
  await edit.press('Enter');
  await expect(back).toBeFocused();
  await expect(back).toBeInViewport();
  const pressed = page.locator('[data-editor-mode][aria-pressed="true"]');
  await expect(pressed).toHaveText('Testo');
  await page.locator('[data-editor-mode="signature"]').press('Enter');
  await expect(pressed).toHaveText('Firma');
  await page.locator('#editorNext').press('Enter');
  await expect(page.locator('#editorPageInfo')).toHaveText('2 / 3');
  await back.press('Enter');
  await expect(edit).toBeFocused();
  await expect(edit).toBeInViewport();
});
