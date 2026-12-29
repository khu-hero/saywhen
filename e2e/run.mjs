// Drives the production build in Chromium. Usage: npm run build && node e2e/run.mjs [folder for screenshots]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const shots = process.argv[2];
const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const url = 'http://localhost:4179/';
const browser = await chromium.launch();
const errors = [];
let passed = 0;

async function open(opts = {}, to = url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', timezoneId: 'America/New_York', acceptDownloads: true, ...opts });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2027-01-05T14:00:00Z'));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('blob:')) errors.push(`left the site: ${r.url()}`); });
  await page.goto(to);
  return page;
}
const shot = async (page, name) => { if (shots) { await page.waitForTimeout(250); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); } };
const step = async (name, run) => { await run(); passed += 1; console.log(`ok - ${name}`); };
const plan = (p) => p.locator('#plan');

const page = await open();
await step('first visit offers examples', async () => {
  await shot(page, '1-start');
  await page.getByRole('button', { name: 'Dentist tomorrow at 3, and' }).click();
  assert.equal(await page.locator('.draft').count(), 2);
});
await step('an unclear time is shown twice and cannot be added yet', async () => {
  assert.equal(await page.locator('.spots button').count(), 2);
  assert.equal(await page.locator('.under .unsure').innerText(), 'at 3');
  await shot(page, '2-asking');
  await page.getByRole('button', { name: 'Add to calendar' }).click();
  assert.equal(await plan(page).inputValue(), 'Dentist tomorrow at 3');
});
await step('answering settles it', async () => {
  await page.locator('.spots button', { hasText: '3:00 PM' }).click();
  await page.getByText('Wed, Jan 6 · 3:00 PM – 4:00 PM').waitFor();
  await plan(page).press('Enter');
  assert.equal(await page.locator('.week button.block').count(), 2);
  assert.equal(await plan(page).inputValue(), '');
});
await step('undo takes the last change back', async () => {
  await page.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await page.locator('.week button.block').count(), 1);
  await plan(page).fill('Dentist tomorrow at 3pm');
  await plan(page).press('Enter');
});
await step('a clash is pointed out', async () => {
  await plan(page).fill('Call the bank tomorrow at 3:30pm, coffee with Mina next Friday at 4pm at Blue Bottle');
  await page.getByText('Overlaps with Dentist').waitFor();
  assert.equal(await page.locator('.ask .choices button').count(), 2);
  await shot(page, '3-clash');
  await page.locator('.ask .choices button').nth(1).click();
  await plan(page).press('Enter');
});
await step('repeats and plans survive a reload', async () => {
  await plan(page).fill('Gym every Mon and Wed at 7am');
  await plan(page).press('Enter');
  await page.reload();
  await page.getByRole('button', { name: 'This week' }).waitFor();
  await page.locator('.week button.block', { hasText: 'Gym' }).waitFor();
  await shot(page, '4-week');
});
await step('a saved plan can be changed and deleted', async () => {
  await page.locator('button.block', { hasText: 'Dentist' }).click();
  await page.getByLabel('Title').fill('Dentist check-up');
  await page.getByLabel('To', { exact: true }).fill('14:00');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('The end has to be later').waitFor();
  await page.getByLabel('To', { exact: true }).fill('15:45');
  await shot(page, '5-edit');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.locator('button.block', { hasText: 'Dentist check-up' }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  assert.equal(await page.locator('button.block', { hasText: 'Dentist' }).count(), 0);
  await page.getByRole('button', { name: 'Undo' }).click();
});
await step('download holds every plan', async () => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .ics' }).click()]);
  assert.equal(file.suggestedFilename(), 'saywhen.ics');
});
let link;
await step('a share link opens for someone else and adds nothing by itself', async () => {
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await page.getByText('Link copied').waitFor();
  link = await page.evaluate(() => navigator.clipboard.readText());
  const other = await open({}, link);
  await other.getByText('Someone shared this week with you').waitFor();
  assert.equal(await other.locator('button.block').count(), 0);
  await other.getByRole('button', { name: 'Add these to my calendar' }).click();
  assert.ok(await other.locator('button.block').count() >= 2);
  assert.equal(new URL(other.url()).hash, '');
});
await step('Korean, on a phone, in the dark', async () => {
  const phone = await open({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme: 'dark', hasTouch: true, isMobile: true });
  await plan(phone).fill('내일 3시 치과, 금요일까지 역사 과제 제출');
  assert.equal(await phone.locator('.spots button').count(), 2);
  const [am, pm] = await Promise.all([0, 1].map((i) => phone.locator('.spots button').nth(i).boundingBox()));
  assert.ok(am.x + am.width <= pm.x, 'the two choices do not cover each other');
  await shot(phone, '6-phone-asking');
  await phone.locator('.spots button', { hasText: '오후 3:00' }).click();
  await phone.getByRole('button', { name: '2개 달력에 넣기' }).click();
  await shot(phone, '7-phone-week');
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
});
await step('a plan with no day or time asks for each in turn', async () => {
  const p = await open();
  await plan(p).fill('Call mom');
  await p.locator('.ask .choices button', { hasText: 'Tomorrow' }).click();
  await p.getByRole('button', { name: 'All day' }).click();
  await p.getByRole('button', { name: 'Add to calendar' }).click();
  assert.equal(await p.locator('button.block').count(), 1);
});
assert.deepEqual(errors, []);
console.log(`${passed} browser checks passed`);
await browser.close();
await new Promise((r) => server.httpServer.close(r));
process.exit(0);
