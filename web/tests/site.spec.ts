import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const watch = (page: Page) => { const errs: string[] = []; page.on('console', (m) => m.type() === 'error' && errs.push(m.text())); page.on('pageerror', (e) => errs.push(e.message)); return errs; };
const lastBeat = async (page: Page) => { const n = await page.locator('[data-beat]').count(); await page.locator(`[data-beat="${n - 1}"]`).click(); };
const card = (page: Page, id: number) => page.locator(`.card[data-node="${id}"]`);

test('home loads, has a live replay and no errors', async ({ page }) => {
  const errs = watch(page); await page.goto('/#/'); await expect(page.locator('h1')).toContainText('prove');
  await expect(page.locator('#hero-view svg.v2d')).toBeVisible(); await expect(page.locator('.stats')).toContainText('cycles'); expect(errs).toEqual([]);
});

test('boot and attest: CPU A ends granted, CPU B refused', async ({ page }) => {
  const errs = watch(page); await page.goto('/?view=2d#/explore/normal'); await lastBeat(page);
  await expect(card(page, 1)).toContainText('memory access OK'); await expect(card(page, 4)).toContainText('memory access refused');
  await expect(page.locator('#u1')).toContainText('T1 OK'); await expect(page.locator('#u4')).not.toContainText('OK'); expect(errs).toEqual([]);
});

test('tampered firmware: attestation fails, CPU A never granted', async ({ page }) => {
  await page.goto('/?view=2d#/explore/tamper'); await lastBeat(page);
  await expect(card(page, 1)).toContainText('memory access refused'); await expect(card(page, 1)).toContainText('firmware bit flipped');
  await expect(page.locator('.beat.fail', { hasText: 'Verification failed' })).toHaveCount(1); await expect(page.locator('#u1')).not.toContainText('T1 OK');
});

test('revoke then re-attest: UART shows OK, DENIED, OK', async ({ page }) => {
  await page.goto('/?view=2d#/explore/revoke'); await lastBeat(page);
  const lines = (await page.locator('#u1').innerText()).trim().split('\n').map((l) => l.replace('> ', ''));
  expect(lines).toEqual(['T1 DENIED', 'T1 OK', 'T1 DENIED', 'T1 OK']);
});

test('forged control packet is dropped and CPU B stays refused', async ({ page }) => {
  await page.goto('/?view=2d#/explore/forged'); await lastBeat(page);
  await expect(card(page, 2)).toContainText('forged control dropped 1'); await expect(card(page, 4)).toContainText('memory access refused');
});

test('playback: play advances, scrubber seeks, replay restarts', async ({ page }) => {
  await page.goto('/?view=2d#/explore/normal'); await page.locator('#guided').uncheck(); await page.selectOption('#speed', '4');
  await page.click('#b-play'); await page.waitForTimeout(1500); const c1 = await page.locator('#cap-cycle').innerText(); expect(c1).not.toContain('cycle 0 /');
  await page.click('#b-play'); await page.locator('#scrub').fill('1000'); await expect(page.locator('#cap-cycle')).toContainText('9,000 / 9,000');
});

test('verify page: browser recomputes MAC and checks ML-DSA signatures; tampering is caught', async ({ page }) => {
  await page.goto('/#/verify'); const checks = page.locator('.chk');
  await expect(checks).toHaveCount(5); await expect(page.locator('.chk.fail')).toHaveCount(0);
  await expect(page.locator('.chk', { hasText: 'Manifest signature' })).toHaveClass(/ok/); await expect(page.locator('.chk', { hasText: 'Attestation token signature' })).toHaveClass(/ok/);
  await page.click('#v-flip'); await expect(page.locator('.chk', { hasText: 'MAC tag recomputed' })).toHaveClass(/fail/); await expect(page.locator('.chk', { hasText: 'Measurement matches golden' })).toHaveClass(/fail/);
  await page.click('#v-reset'); await page.click('#v-claim'); await expect(page.locator('.chk', { hasText: 'Token signature: edited claim' })).toHaveClass(/fail/);
  await page.selectOption('#vsel', { index: 1 }); await expect(page.locator('.chk', { hasText: 'Measurement matches golden' })).toHaveClass(/fail/);   // tampered scenario
});

test('keyboard: a tile card is focusable and Enter opens the inspector', async ({ page }) => {
  await page.goto('/?view=2d#/explore/normal'); await card(page, 0).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#tp-inspect')).toBeVisible(); await expect(page.locator('#tp-inspect h3')).toHaveText('Root of trust');
});

test('3D view loads and can be switched back', async ({ page }) => {
  const errs = watch(page); await page.goto('/?view=2d#/explore/normal'); await page.click('[data-view="3d"]'); await expect(page.locator('canvas.v3d')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#cam3d')).toBeVisible(); await page.click('[data-view="2d"]'); await expect(page.locator('svg.v2d')).toBeVisible(); expect(errs).toEqual([]);
});

test('glossary terms open the drawer', async ({ page }) => {
  await page.goto('/?view=2d#/explore/normal'); await page.locator('[data-beat="1"]').click(); await page.locator('#cap-text .term').first().click(); await expect(page.locator('#drawer')).toBeVisible();
});

for (const route of ['', 'explore/normal', 'verify', 'architecture', 'results', 'learn']) {
  for (const theme of ['dark', 'light'] as const) test(`accessibility (axe): /#/${route} · ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme }); await page.goto('/#/' + route); await page.waitForTimeout(600);
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target).join(' | ')}`)).toEqual([]);
  });
}

test('phone: no horizontal page scroll on any route', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['', 'explore/normal', 'verify', 'architecture', 'results', 'learn']) {
    await page.goto('/#/' + route); await page.waitForTimeout(300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); expect(over, route).toBeLessThanOrEqual(1);
  }
});

test('landing scene: engineer panel opens and closes; the chip hotspot zooms into the explorer', async ({ page }) => {
  const errs = watch(page); await page.goto('/#'); await expect(page.locator('#hot-chip')).toBeVisible();
  await page.click('#hot-eng'); await expect(page.locator('#eng-panel')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('#eng-panel')).toBeHidden();
  await page.click('#hot-chip'); await expect(page).toHaveURL(/#explore-normal/, { timeout: 15000 }); await expect(page.locator('canvas.v3d')).toBeVisible({ timeout: 15000 }); expect(errs).toEqual([]);
});

test('3D view options: presets, pan, zoom and label toggle work without errors', async ({ page }) => {
  const errs = watch(page); await page.goto('/#/explore/normal'); await expect(page.locator('canvas.v3d')).toBeVisible({ timeout: 15000 });
  await page.click('[data-cam="top"]'); await page.click('#b-vopt'); await expect(page.locator('#vopt')).toBeVisible();
  for (const s of ['[data-pan="1,0"]', '[data-pan="0,1"]', '[data-zoom="0.85"]', '[data-zoom="1.18"]']) await page.click(s);
  await page.selectOption('#v-preset', 'side'); await page.click('#v-labels'); await expect(page.locator('.v3d-labels')).toBeHidden();
  await page.click('#v-labels'); await expect(page.locator('.v3d-labels')).toBeVisible(); await page.click('[data-cam="reset"]'); expect(errs).toEqual([]);
});

test('watch the demo starts guided playback; full walkthrough starts at scenario 1', async ({ page }) => {
  await page.goto('/?view=2d#/explore/tamper'); await page.click('#b-demo'); await expect(page.locator('#b-play')).toHaveText(/Pause/);
  await page.click('#b-walk'); await expect(page.locator('[data-scn="normal"]')).toHaveAttribute('aria-selected', 'true'); await expect(page.locator('#cap-walk')).toHaveText(/Walkthrough 1 of 4/);
});
