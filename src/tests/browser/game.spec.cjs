const { test, expect } = require('@playwright/test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const scope = '/tic-tac-toe-random/';
const cell = (page, index) => page.locator(`[data-cell="${index}"]`);
const profile = page => page.evaluate(() => JSON.parse(localStorage.getItem('ttr.profile.v1')));

async function open(page) {
  await page.goto(scope);
  await expect(page.locator('#board')).toBeVisible();
  if (await page.locator('#dismiss-guide').isVisible()) await page.locator('#dismiss-guide').click();
}

async function localClassic(page) {
  await page.locator('[data-mode="classic"]').click();
  await page.locator('[data-opponent="local"]').click();
}

test('a complete local round resumes and records its result once', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await open(page);
  await localClassic(page);
  for (const index of [0, 3, 1, 4]) await cell(page, index).click();
  await page.reload();
  await expect(page.locator('.cell.x')).toHaveCount(2);
  await expect(page.locator('.cell.o')).toHaveCount(2);
  await cell(page, 2).click();
  await expect(page.locator('.cell.winning')).toHaveCount(3);
  await expect(page.locator('#board-message')).toHaveClass(/result/);
  expect((await profile(page)).stats.localGames).toBe(1);
  await page.reload();
  expect((await profile(page)).stats.localGames).toBe(1);
  await expect(page.locator('.cell.winning')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('a pending computer move cannot leak into a new round; O can go second', async ({ page }) => {
  await open(page);
  await page.locator('[data-mode="classic"]').click();
  await page.locator('[data-level="expert"]').click();
  await cell(page, 0).click();
  await page.locator('#new-round').click();
  await page.waitForTimeout(700);
  await expect(page.locator('.cell.x,.cell.o')).toHaveCount(0);
  await page.locator('[data-human="O"]').click();
  await expect(page.locator('.cell.x')).toHaveCount(1);
  await expect(page.locator('.cell.o')).toHaveCount(0);
  await expect(page.locator('#undo')).toBeDisabled();
  await expect(page.locator('#undo')).toHaveCSS('opacity', '0.5');
  await page.reload();
  await expect(page.locator('.cell.x')).toHaveCount(1);
  await expect(page.locator('.cell.o')).toHaveCount(0);
});

test('the guide pauses a pending response and does not return on a new visit', async ({ page }) => {
  await open(page);
  await page.locator('[data-mode="classic"]').click();
  await page.locator('[data-level="expert"]').click();
  await cell(page, 0).click();
  await page.locator('#open-guide').click();
  await expect(page.locator('#guide-dialog')).toBeVisible();
  expect(await page.locator('#guide-dialog').evaluate(dialog => getComputedStyle(dialog, '::backdrop').backdropFilter)).toBe('blur(3px)');
  await page.waitForTimeout(700);
  await expect(page.locator('.cell.o')).toHaveCount(0);
  for (let step = 0; step < 3; step++) await page.locator('#guide-next').click();
  await page.locator('#guide-next').click();
  await expect(page.locator('#guide-dialog')).not.toBeVisible();
  await expect(page.locator('.cell.o')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('#guide-invite')).not.toBeVisible();
});

test('language and theme survive reload; keyboard moves work', async ({ page }) => {
  await open(page);
  await localClassic(page);
  await page.locator('[data-lang="ru"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.locator('[data-theme-choice="dark"]').click();
  await cell(page, 0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 1)).toBeFocused();
  await expect(cell(page, 1)).toHaveCSS('outline-width', '3px');
  await page.keyboard.press('Enter');
  await expect(cell(page, 1)).toHaveClass(/x/);
  await page.keyboard.press('5');
  await expect(cell(page, 4)).toHaveClass(/o/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(cell(page, 4)).toHaveClass(/o/);
  await page.locator('[data-lang="ko"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.locator('#rule-description')).not.toHaveText('ruleClassicDesc');
  await page.screenshot({ path: test.info().outputPath('desktop-ko-dark.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-lang="es"]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.locator('#move-progress')).toHaveJSProperty('value', 2);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(cell(page, 4)).toHaveClass(/o/);
  await expect(page.locator('#move-progress')).toHaveJSProperty('value', 2);
});

test('the daily puzzle can be solved with hints and saves an assisted result', async ({ page }) => {
  await open(page);
  await page.locator('[data-mode="daily"]').click();
  await expect(page.locator('[data-level="expert"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-opponent="local"]')).toBeDisabled();
  for (let turn = 0; turn < 5; turn++) {
    if ((await page.locator('#board-message').getAttribute('class')).includes('result')) break;
    await page.locator('#hint').click();
    await page.locator('.cell.hint').click();
    await page.waitForFunction(() => document.getElementById('board-message').classList.contains('result') || !document.getElementById('hint').disabled);
  }
  await expect(page.locator('#board-message')).toHaveClass(/result/);
  const saved = await profile(page);
  expect(saved.daily[saved.session.day].won).toBe(true);
  expect(saved.daily[saved.session.day].assisted).toBe(true);
  expect(saved.stats.wins).toBe(0);
  await page.reload();
  expect((await profile(page)).daily[saved.session.day].attempts).toBe(1);
});

test('a cold page starts from the complete cache with the network disabled', async ({ page, context }) => {
  await open(page);
  await expect(page.locator('#offline-status')).toContainText('Ready offline', { timeout: 15_000 });
  await page.reload();
  await context.setOffline(true);
  const cold = await context.newPage();
  await cold.goto(scope);
  await expect(cold.locator('#board')).toBeVisible();
  await localClassic(cold);
  await cell(cold, 4).click();
  await cold.locator('[data-lang="ru"]').click();
  await cold.reload();
  await expect(cell(cold, 4)).toHaveClass(/x/);
  await expect(cold.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(cold.locator('#offline-status')).not.toBeEmpty();
});

test('a downloaded folder plays directly through file URLs', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(path.resolve(__dirname, '../../../index.html')).href);
  await expect(page.locator('#board')).toBeVisible();
  if (await page.locator('#dismiss-guide').isVisible()) await page.locator('#dismiss-guide').click();
  await localClassic(page);
  for (const index of [0, 3, 1, 4, 2]) await cell(page, index).click();
  await expect(page.locator('.cell.winning')).toHaveCount(3);
  await expect(page.locator('#install-app')).toBeDisabled();
  expect(errors).toEqual([]);
});

test('the phone layout fits in all locales and themes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await localClassic(page);
  await cell(page, 4).click();
  await cell(page, 0).click();
  await page.locator('[data-lang="ru"]').click();
  await page.locator('[data-theme-choice="light"]').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('phone-ru-light.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-lang="ko"]').click();
  await page.locator('[data-theme-choice="dark"]').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('phone-ko-dark.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-lang="es"]').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('phone-es-dark.png'), fullPage: true, animations: 'disabled' });
  await page.locator('[data-lang="en"]').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.locator('[data-lang="es"]').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the desktop table is ready to play with no external assets', async ({ page }) => {
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (!request.url().startsWith('http://127.0.0.1:4173/')) external.push(request.url()); });
  await open(page);
  await localClassic(page);
  for (const index of [4, 0, 8]) await cell(page, index).click();
  await page.screenshot({ path: test.info().outputPath('desktop-en-light.png'), fullPage: true, animations: 'disabled' });
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
