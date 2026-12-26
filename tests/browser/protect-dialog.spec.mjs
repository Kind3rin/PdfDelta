import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import verification from '../../verify-local.js';

let site;
test.use({ serviceWorkers: 'block' });
test.beforeAll(async () => { site = await verification.startStaticServer(); });
test.afterAll(async () => {
  await new Promise(resolve => {
    site.server.close(resolve);
    site.server.closeAllConnections();
  });
});
test.beforeEach(async ({ page }) => {
  await page.addInitScript({ path: fileURLToPath(import.meta.resolve('axe-core/axe.min.js')) });
  await page.goto(process.env.PDFDELTA_TEST_URL || site.origin);
  await expect(page.locator('#visualWorkspace')).toHaveAttribute('data-flow', 'ready');
});

async function open(page, count = 1, denied = false) {
  await page.locator('#homeUpload').focus();
  await page.evaluate(async ({ count, denied }) => {
    const { requestProtection } = await import(new URL('./protect-dialog.mjs', document.querySelector('#entry').src).href);
    const controller = new AbortController();
    window.abortProtection = () => controller.abort();
    window.clipboardCalls = 0;
    // Keep generated values out of the system clipboard and Playwright's protocol.
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      async writeText(text) {
        window.clipboardCalls++;
        if (denied) throw new DOMException('Denied', 'NotAllowedError');
        window.copiedExactly = Boolean(text) && text === document.querySelector('#protectPassword').value;
      },
    } });
    const task = requestProtection({ count, signal: controller.signal });
    const fields = [...document.querySelectorAll('#protectDialog input')];
    window.outcome = task.then(value => ({
      cancelled: value === null, empty: fields.every(field => !field.value && !field.isConnected),
      exact: value === '  Caffè al tramonto  ', generated: value?.length === 27,
    }));
  }, { count, denied });
  await expect(page.locator('#protectDialog')).toBeVisible();
  await expect(page.locator('#protectPassword')).toBeFocused();
}

async function result(page) {
  await expect(page.locator('#protectDialog')).toHaveCount(0);
  const state = await page.evaluate(() => window.outcome);
  expect(state.empty).toBe(true);
  return state;
}

test('password and confirmation validate in place, preserving spaces and accented characters', async ({ page }) => {
  const values = ['123456789', '             ', 'è'.repeat(64), '  Caffè al tramonto  '];
  const errors = [/almeno 10/i, /solo spazi/i, /127 byte/i];
  const password = page.locator('#protectPassword'), confirm = page.locator('#protectConfirm');
  const error = page.locator('#protectError'), submit = page.locator('#protectSubmit');
  await open(page);
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Proteggi PDF');
  await expect(page.locator('#protectNotice')).toContainText('non può recuperarla');
  await expect(submit).toHaveText('Proteggi e scarica');
  await expect(password).toHaveValue('');
  await expect(confirm).toHaveValue('');
  await expect(page.locator('#protectCopy')).toBeDisabled();
  for (const [i, message] of errors.entries()) {
    await password.fill(values[i]);
    await submit.click();
    await expect(password).toBeFocused();
    await expect(password).toHaveAttribute('aria-invalid', 'true');
    await expect(error).toContainText(message);
  }
  await password.fill(values.at(-1));
  await confirm.fill('Caffè al tramonto');
  await confirm.press('Enter');
  await expect(error).toContainText('non coincidono');
  await expect(confirm).toBeFocused();
  await expect(confirm).toHaveAttribute('aria-invalid', 'true');
  await confirm.fill(values.at(-1));
  await expect(error).toBeEmpty();
  await confirm.press('Enter');
  expect((await result(page)).exact).toBe(true);
  await expect(page.locator('#homeUpload')).toBeFocused();
});

test('one password per batch, no silent clipboard writes and no unseen random password', async ({ page }) => {
  await open(page, 10);
  await expect(page.locator('#protectSummary')).toContainText(/stessa password.*10.*nomi.*visibili.*ZIP/i);
  await expect(page.locator('#protectSubmit')).toHaveText('Proteggi e scarica ZIP');
  await page.locator('#protectGenerate').click();
  await expect(page.locator('#protectStatus')).toContainText('generata');
  const generated = await page.evaluate(() => {
    const first = document.querySelector('#protectPassword'), second = document.querySelector('#protectConfirm');
    const matches = first.value === second.value && first.value.length === 27;
    const previous = first.value;
    document.querySelector('#protectGenerate').click();
    return { matches, changed: first.value !== previous, hidden: first.type === 'password' && second.type === 'password',
      leaked: [document.documentElement.outerHTML, JSON.stringify(localStorage), JSON.stringify(sessionStorage), location.href]
        .some(text => text.includes(first.value) || text.includes(previous)), calls: window.clipboardCalls };
  });
  expect(generated).toEqual({ matches: true, changed: true, hidden: true, leaked: false, calls: 0 });
  await page.locator('#protectSubmit').click();
  await expect(page.locator('#protectError')).toContainText('mostra o copia');
  await expect(page.locator('#protectShow')).toBeFocused();
  await page.locator('#protectCopy').click();
  await expect(page.locator('#protectStatus')).toContainText('copiata');
  expect(await page.evaluate(() => [window.clipboardCalls, window.copiedExactly])).toEqual([1, true]);
  await page.locator('#protectSubmit').click();
  expect((await result(page)).generated).toBe(true);
});

test('blocked clipboard keeps the password masked until explicit reveal, then allows manual copy', async ({ page }, info) => {
  await open(page);
  await page.locator('#protectCancel').click();
  expect((await result(page)).cancelled).toBe(true);
  await open(page, 2, true);
  const action = selector => info.project.use.hasTouch ? page.locator(selector).tap() : page.locator(selector).click();
  await action('#protectGenerate');
  await action('#protectCopy');
  await expect(page.locator('#protectError')).toContainText('manualmente');
  const password = page.locator('#protectPassword'), confirmation = page.locator('#protectConfirm');
  await expect(password).toHaveAttribute('type', 'password');
  await action('#protectShow');
  await expect(password).toHaveAttribute('type', 'text');
  await expect(confirmation).toHaveAttribute('type', 'text');
  await action('#protectCopy');
  await expect(page.locator('#protectError')).toContainText('testo selezionato');
  expect(await password.evaluate(field => field.selectionStart === 0 && field.selectionEnd === field.value.length)).toBe(true);
  await action('#protectShow');
  await expect(password).toHaveAttribute('type', 'password');
  await expect(confirmation).toHaveAttribute('type', 'password');
  await action('#protectSubmit');
  expect((await result(page)).generated).toBe(true);
});

test('escape, close and abort clear both inputs and never reuse previous values', async ({ page }) => {
  for (const method of ['escape', 'close', 'abort']) {
    await open(page);
    await expect(page.locator('#protectPassword')).toHaveValue('');
    await expect(page.locator('#protectConfirm')).toHaveValue('');
    await page.locator('#protectGenerate').click();
    if (method === 'escape') await page.keyboard.press('Escape');
    if (method === 'close') await page.locator('#protectClose').click();
    if (method === 'abort') await page.evaluate(() => window.abortProtection());
    expect((await result(page)).cancelled).toBe(true);
  }
  expect(await page.evaluate(async () => {
    const { requestProtection } = await import(new URL('./protect-dialog.mjs', document.querySelector('#entry').src).href);
    const controller = new AbortController();
    controller.abort();
    return await requestProtection({ count: 1, signal: controller.signal }) === null;
  })).toBe(true);
  await expect(page.locator('#protectDialog')).toHaveCount(0);
});

test('dialog stays readable and operable in dark mode, at 320px and on a short screen', async ({ page }) => {
  await open(page, 3);
  const dialog = page.locator('#protectDialog');
  for (const [width, height] of [[320, 568], [740, 360]]) {
    await page.setViewportSize({ width, height });
    const report = await dialog.evaluate(async node => {
      document.documentElement.dataset.theme = 'dark';
      await document.fonts.ready;
      const axe = await window.axe.run(node, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
      return { overflow: node.scrollWidth - node.clientWidth,
        clipped: [...node.querySelectorAll('button')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.id),
        violations: axe.violations.map(v => v.id) };
    });
    expect(report).toEqual({ overflow: 0, clipped: [], violations: [] });
    await expect(page.locator('#protectSubmit')).toBeInViewport();
    if (width === 320) {
      expect(await dialog.evaluate(node => node.querySelector('#protectShow').getBoundingClientRect().bottom
        <= node.querySelector('#protectPassword').getBoundingClientRect().top)).toBe(true);
    }
  }
  await page.locator('#protectCancel').click();
  expect((await result(page)).cancelled).toBe(true);
});
