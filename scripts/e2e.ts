// Cinderloom — Playwright end-to-end verification & screenshot capture.
//
//   npm run build && npm run e2e
//   SCREENSHOT_DIR=/abs/dir npm run e2e   # also writes the 10 PNGs
//
// Uses `playwright-core` with an already-cached Chromium headless shell (no
// browser download). Serves the production build with `vite preview` on port
// 4179 and always tears the server down, even on failure.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = 4179;
const BASE_URL = `http://localhost:${PORT}`;
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR?.trim() || '';
const VAELEN = 'Vaelen';
const MAX_PLAYER_TURNS = 60;

const VIEW_1440 = { width: 1440, height: 900 };
const VIEW_1280 = { width: 1280, height: 800 };

// ---------------------------------------------------------------- reporting

const passed: string[] = [];
const observations: string[] = [];
const screenshots: string[] = [];

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
  passed.push(msg);
  console.log(`  ✓ ${msg}`);
}

function observe(msg: string): void {
  observations.push(msg);
  console.log(`  • ${msg}`);
}

function step(title: string): void {
  console.log(`\n▶ ${title}`);
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SCREENSHOT_DIR) return;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const path = join(SCREENSHOT_DIR, name);
  // Let entry animations settle so captures are representative.
  await page.waitForTimeout(450);
  await page.screenshot({ path });
  screenshots.push(path);
  console.log(`  📸 ${path}`);
}

// ---------------------------------------------------------------- browser discovery

function findChromium(): string {
  const override = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (override) {
    if (!existsSync(override)) throw new Error(`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH does not exist: ${override}`);
    return override;
  }
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH?.trim() || join(homedir(), '.cache', 'ms-playwright');
  if (!existsSync(cache)) throw new Error(`No Playwright browser cache at ${cache}. Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.`);

  // Prefer the headless shell, then full Chromium; newest revision first.
  const dirs = readdirSync(cache)
    .filter((d) => /^chromium(_headless_shell)?-\d+$/.test(d))
    .sort((a, b) => {
      const shell = Number(b.includes('headless_shell')) - Number(a.includes('headless_shell'));
      if (shell) return shell;
      return Number(b.split('-').pop()) - Number(a.split('-').pop());
    });
  const names = new Set(['chrome-headless-shell', 'headless_shell', 'chrome']);
  for (const d of dirs) {
    const stack = [join(cache, d)];
    while (stack.length) {
      const dir = stack.pop()!;
      for (const entry of readdirSync(dir)) {
        const p = join(dir, entry);
        const st = statSync(p);
        if (st.isDirectory()) stack.push(p);
        else if (names.has(entry) && st.mode & 0o111) return p;
      }
    }
  }
  throw new Error(
    `No cached Chromium executable (chrome-headless-shell / headless_shell / chrome) found under ${cache}. ` +
      'Set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH to a Chromium binary.',
  );
}

// ---------------------------------------------------------------- server lifecycle

function startServer(): ChildProcess {
  const bin = join(ROOT, 'node_modules', '.bin', 'vite');
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new Error('dist/ is missing — run `npm run build` first.');
  const child = spawn(bin, ['preview', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // own process group, so the whole tree can be killed
  });
  child.stdout?.on('data', () => {});
  child.stderr?.on('data', (d: Buffer) => process.stderr.write(`[vite] ${d}`));
  return child;
}

async function waitForServer(child: ChildProcess, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`vite preview exited early with code ${child.exitCode}`);
    try {
      const res = await fetch(BASE_URL);
      if (res.status === 200) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`vite preview did not answer HTTP 200 at ${BASE_URL} within ${timeoutMs}ms`);
}

async function stopServer(child: ChildProcess | null): Promise<void> {
  if (!child || child.exitCode !== null || child.pid === undefined) return;
  const exited = new Promise<void>((r) => child.once('exit', () => r()));
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
  const timedOut = await Promise.race([exited.then(() => false), new Promise<boolean>((r) => setTimeout(() => r(true), 3000))]);
  if (timedOut) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      child.kill('SIGKILL');
    }
  }
}

// ---------------------------------------------------------------- layout guards

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert(m.sw <= m.iw, `${label}: no horizontal overflow (scrollWidth ${m.sw} ≤ innerWidth ${m.iw})`);
}

async function assertBattlefieldLayout(page: Page, label: string): Promise<void> {
  // NB: no nested function declarations inside evaluate — tsx/esbuild's
  // keepNames would inject a `__name` helper that does not exist in the page.
  type Box = { top: number; bottom: number; left: number; right: number; height: number } | null;
  const m = await page.evaluate(() => {
    const doc = document.documentElement;
    const root = document.querySelector('#root > div') ?? document.body;
    const boxes: Record<string, Box> = {};
    for (const sel of ['header', 'main', 'footer']) {
      const el = root.querySelector(`:scope > ${sel}`);
      const r = el?.getBoundingClientRect();
      boxes[sel] = r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height } : null;
    }
    return {
      sw: doc.scrollWidth,
      sh: doc.scrollHeight,
      iw: window.innerWidth,
      ih: window.innerHeight,
      header: boxes.header ?? null,
      main: boxes.main ?? null,
      footer: boxes.footer ?? null,
    };
  });
  assert(m.sw <= m.iw, `${label}: no horizontal overflow (scrollWidth ${m.sw} ≤ ${m.iw})`);
  assert(m.sh <= m.ih, `${label}: no vertical overflow (scrollHeight ${m.sh} ≤ ${m.ih})`);
  assert(m.header && m.main && m.footer, `${label}: header, main and footer HUD panels render`);
  const { header, main, footer } = m as Required<typeof m> & { header: NonNullable<typeof m.header>; main: NonNullable<typeof m.main>; footer: NonNullable<typeof m.footer> };
  const overlaps = (a: typeof header, b: typeof header) => a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5 && a.left < b.right && b.left < a.right;
  assert(!overlaps(header, main) && !overlaps(main, footer) && !overlaps(header, footer), `${label}: header/main/footer bounding boxes do not overlap`);
  assert(footer.bottom <= m.ih + 0.5, `${label}: player dock fully within viewport (bottom ${Math.round(footer.bottom)} ≤ ${m.ih})`);
  assert(main.height >= 300, `${label}: arena keeps a usable height (${Math.round(main.height)}px)`);
}

/** No element anywhere uses the non-standard CSS `zoom` (Firefox-safe sizing). */
async function assertNoCssZoom(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => {
    const scopes = [...document.querySelectorAll('footer, [data-testid="battle-inspector"]')];
    let checked = 0;
    const bad: string[] = [];
    for (const scope of scopes) {
      for (const el of [scope, ...scope.querySelectorAll('*')]) {
        checked++;
        const inline = (el as HTMLElement).style?.zoom ?? '';
        const computed = getComputedStyle(el).zoom;
        if ((inline && inline !== '1' && inline !== 'normal') || (computed && computed !== '1' && computed !== 'normal')) bad.push(`${el.tagName}.${(el as HTMLElement).className}`.slice(0, 80));
      }
    }
    const anyInline = [...document.querySelectorAll<HTMLElement>('[style]')].filter((el) => /zoom/i.test(el.getAttribute('style') ?? '')).length;
    return { checked, bad, anyInline, scopes: scopes.length };
  });
  assert(m.scopes >= 2, `${label}: hand dock and Card Inspector present for the zoom check`);
  assert(m.bad.length === 0 && m.anyInline === 0, `${label}: zero CSS zoom on ${m.checked} hand/inspector elements (zoom === '1', no inline style.zoom)${m.bad.length ? ` — ${m.bad.join(', ')}` : ''}`);
}

/** Every Warden card on the Hub is fully visible: inside its list, the viewport, and nothing scroll-clipped. */
async function assertHubComposition(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => {
    const list = document.querySelector<HTMLElement>('[data-testid="hub-warden-list"]');
    const deckList = document.querySelector<HTMLElement>('[data-testid="hub-deck-list"]');
    if (!list || !deckList) return null;
    const lr = list.getBoundingClientRect();
    const wardens = [...list.querySelectorAll(':scope > button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, inList: r.top >= lr.top - 0.5 && r.bottom <= lr.bottom + 0.5, inView: r.top >= 0 && r.bottom <= window.innerHeight + 0.5 };
    });
    const decks = [...deckList.querySelectorAll(':scope > div[role="button"]')].map((d) => {
      const r = d.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight + 0.5;
    });
    const ctas = ['Begin Battle', 'Sanctum Draft', 'Deck Workshop'].map((name) => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim().startsWith(name));
      const r = btn?.getBoundingClientRect();
      return { name, bottom: r?.bottom ?? Infinity };
    });
    return {
      wardens,
      decks,
      ctas,
      listClipped: list.scrollHeight > list.clientHeight + 1,
      deckClipped: deckList.scrollHeight > deckList.clientHeight + 1,
      ih: window.innerHeight,
    };
  });
  assert(m, `${label}: Warden and deck lists render`);
  assert(m.wardens.length === 5 && m.wardens.every((w) => w.inList && w.inView) && !m.listClipped, `${label}: all 5 Wardens fully visible — no clipping (list scroll ${m.listClipped ? 'clipped' : 'none'})`);
  assert(m.decks.length === 5 && m.decks.every(Boolean) && !m.deckClipped, `${label}: all 5 Curated Decks fully visible`);
  for (const c of m.ctas) assert(c.bottom <= m.ih + 0.5, `${label}: “${c.name}” sits within the viewport (bottom ${Math.round(c.bottom)} ≤ ${m.ih})`);
}

/** Selected hand card must never overlap the player status bar (Deck / Disc. / Kindled). */
async function assertHandClearance(page: Page, label: string): Promise<void> {
  const m = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="player-status-bar"]')?.getBoundingClientRect();
    const card = document.querySelector('footer div[role="button"].card-selected')?.getBoundingClientRect();
    const piles = [...document.querySelectorAll('[data-testid="player-status-bar"] button')]
      .filter((b) => /^(\d+)(Deck|Disc\.|Kindled)$/i.test((b.textContent ?? '').replace(/\s+/g, '')))
      .map((b) => b.getBoundingClientRect().bottom);
    return bar && card ? { barBottom: bar.bottom, pilesBottom: Math.max(...piles), piles: piles.length, cardTop: card.top, cardBottom: card.bottom, ih: window.innerHeight } : null;
  });
  assert(m, `${label}: a selected hand card and the player status bar are present`);
  assert(m.piles === 3, `${label}: status bar shows Deck / Disc. / Kindled counters`);
  assert(
    m.cardTop >= m.barBottom - 0.5 && m.cardTop >= m.pilesBottom - 0.5,
    `${label}: selected card top ${Math.round(m.cardTop)} clears the status bar bottom ${Math.round(m.barBottom)} (no overlap)`,
  );
  assert(m.cardBottom <= m.ih + 0.5, `${label}: selected card stays inside the viewport (bottom ${Math.round(m.cardBottom)} ≤ ${m.ih})`);
}

// ---------------------------------------------------------------- helpers

const byText = (page: Page | Locator, role: Parameters<Page['getByRole']>[0], name: string | RegExp) => page.getByRole(role, { name });

async function readLoom(page: Page): Promise<{ current: number; max: number }> {
  const title = await page.locator('footer [title^="Loom "]').first().getAttribute('title');
  const m = /Loom (\d+) \/ (\d+)/.exec(title ?? '');
  if (!m) throw new Error(`Could not read Loom from "${title}"`);
  return { current: Number(m[1]), max: Number(m[2]) };
}

async function readRadiance(page: Page): Promise<{ me: number; foe: number }> {
  const read = async (scope: string) => {
    const t = await page.locator(`${scope} [title$=" Radiance"]`).first().getAttribute('title');
    return Number(/^(\d+)/.exec(t ?? '')?.[1] ?? NaN);
  };
  return { me: await read('footer'), foe: await read('header') };
}

/** Unit tiles currently glowing as a legal target (deploy / spell / strike / volley). */
const TARGET_TILE = 'main section div[role="button"]:has(> div.animate-target-pulse)';
const handCards = (page: Page) => page.locator('footer div[role="button"]');
const actionStrip = (page: Page) => page.locator('#root > div > div.h-\\[38px\\]');
const turnBadge = (page: Page) => page.locator('main > aside').first().locator('div.rounded-xl.border').filter({ hasText: /Your Turn|Warden Acting|Mulligan|Match Over/ });
const isGameOver = async (page: Page) => (await turnBadge(page).textContent())?.includes('Match Over') ?? false;

/** Player unit tiles: the last two slot containers of each Shrine column. */
async function playerUnitTiles(page: Page): Promise<Locator[]> {
  const out: Locator[] = [];
  const shrines = page.locator('main > section > div');
  const n = await shrines.count();
  for (let s = 0; s < n; s++) {
    const slots = shrines.nth(s).locator(':scope > div.relative.min-h-0.flex-1');
    const count = await slots.count();
    for (const i of [count - 2, count - 1]) {
      const tile = slots.nth(i).locator(':scope > div[role="button"]');
      if ((await tile.count()) > 0) out.push(tile.first());
    }
  }
  return out;
}

async function waitForPlayerTurn(page: Page, timeoutMs = 60_000): Promise<'player' | 'gameover'> {
  await page.waitForFunction(
    () => {
      const t = document.querySelector('main > aside')?.textContent ?? '';
      return t.includes('Your Turn') || t.includes('Match Over');
    },
    undefined,
    { timeout: timeoutMs, polling: 100 },
  );
  return (await isGameOver(page)) ? 'gameover' : 'player';
}

async function cancelSelection(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(60);
}

/** Try every hand card once; deploy units / cast untargeted or auto-targeted spells. */
async function playHand(page: Page): Promise<number> {
  let played = 0;
  const tried = new Set<string>();
  for (let guard = 0; guard < 20; guard++) {
    if (await isGameOver(page)) return played;
    const cards = handCards(page);
    const n = await cards.count();
    let acted = false;
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      const name = (await card.getAttribute('aria-label')) ?? `#${i}`;
      const isPlayable = (await card.getAttribute('class'))?.includes('card-playable') ?? false;
      if (!isPlayable || tried.has(name)) continue;
      tried.add(name);
      await card.click();
      const deploy = page.locator('main button:not([disabled])', { hasText: /^Deploy (Vanguard|Sanctum)$/ });
      const cast = actionStrip(page).getByRole('button', { name: 'Cast Spell' });
      const nexus = page.locator('main button:not([disabled])', { hasText: /^Target / });
      if ((await deploy.count()) > 0) {
        // Prefer a Vanguard slot so the unit can contest a Shrine.
        const vanguard = page.locator('main button:not([disabled])', { hasText: /^Deploy Vanguard$/ });
        await ((await vanguard.count()) > 0 ? vanguard.first() : deploy.first()).click();
        // A Deploy effect may ask for a target — pick the first glowing unit or bail out.
        if ((await actionStrip(page).textContent())?.includes('Choose target for')) {
          const target = page.locator(TARGET_TILE).first();
          if ((await target.count()) > 0) await target.click();
          else await cancelSelection(page);
        }
      } else if ((await cast.count()) > 0) {
        await cast.click();
      } else if ((await nexus.count()) > 0) {
        await nexus.first().click();
      } else {
        await cancelSelection(page);
        continue;
      }
      await page.waitForTimeout(120);
      const stillThere = (await handCards(page).count()) < n;
      if (stillThere) {
        played++;
        acted = true;
        tried.delete(name); // duplicates of this card may still be playable
        break;
      }
      await cancelSelection(page);
    }
    if (!acted) break;
  }
  return played;
}

/** Give every ready friendly unit a Claim / Strike / Channel action. */
async function actWithUnits(page: Page): Promise<number> {
  let actions = 0;
  for (let guard = 0; guard < 12; guard++) {
    if (await isGameOver(page)) return actions;
    let acted = false;
    for (const tile of await playerUnitTiles(page)) {
      if (!(await tile.isVisible())) continue;
      await tile.click();
      const strip = actionStrip(page);
      if (!(await strip.getByRole('button', { name: 'Cancel (Esc)' }).count())) {
        await cancelSelection(page);
        continue; // no actions for this unit (or it is not ready)
      }
      const claim = strip.getByRole('button', { name: /^Claim/ });
      const strike = strip.getByRole('button', { name: /^Strike/ });
      const channel = strip.getByRole('button', { name: /^Channel:/ });
      const target = page.locator(TARGET_TILE);
      if (await claim.count()) await claim.first().click();
      else if ((await strike.count()) && (await strike.first().textContent())?.trim() !== 'Strike') await strike.first().click();
      else if (await target.count()) await target.first().click();
      else if (await channel.count()) await channel.first().click();
      else {
        await cancelSelection(page);
        continue;
      }
      await page.waitForTimeout(150);
      actions++;
      acted = true;
      break;
    }
    if (!acted) break;
  }
  return actions;
}

async function kindleOne(page: Page, preferUnplayable = true): Promise<boolean> {
  const btn = page.locator('footer button', { hasText: /^\s*Kindle$/ });
  if ((await btn.count()) === 0 || (await btn.isDisabled())) return false;
  const cards = handCards(page);
  const n = await cards.count();
  if (n === 0) return false;
  let idx = n - 1;
  if (preferUnplayable) {
    for (let i = n - 1; i >= 0; i--) {
      if (!((await cards.nth(i).getAttribute('class')) ?? '').includes('card-playable')) {
        idx = i;
        break;
      }
    }
  }
  await btn.click();
  await cards.nth(idx).click();
  await page.waitForTimeout(100);
  return true;
}

async function endTurn(page: Page): Promise<void> {
  await page.locator('footer button', { hasText: /^End Turn/ }).click();
}

// ---------------------------------------------------------------- journeys

async function journeyHub(page: Page): Promise<void> {
  step('Journey 1 — Title Hub & Field Guide');
  await page.setViewportSize(VIEW_1440);
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).waitFor();
  assert(true, 'Hub renders the CINDERLOOM title at 1440×900');
  assert(await byText(page, 'button', 'Begin Battle').isEnabled(), 'Hub: Begin Battle CTA is enabled for the default deck');
  const curated = page.locator('div[role="button"][aria-pressed]');
  assert((await curated.count()) >= 2, `Hub: curated deck list shows ${await curated.count()} decks`);
  const wardens = page.locator('section').first().locator('button[aria-pressed]');
  assert((await wardens.count()) >= 4, `Hub: Warden list shows ${await wardens.count()} Wardens`);
  await assertNoHorizontalOverflow(page, 'Hub 1440×900');
  await assertHubComposition(page, 'Hub 1440×900');
  await shot(page, '01-hub-1440.png');

  await page.setViewportSize(VIEW_1280);
  await curated.nth(1).click();
  assert((await curated.nth(1).getAttribute('aria-pressed')) === 'true', 'Hub: switching to the 2nd curated deck marks it selected');
  await curated.nth(0).click();
  assert((await curated.nth(0).getAttribute('aria-pressed')) === 'true', 'Hub: switching back to the 1st curated deck works');
  await wardens.nth(1).click();
  assert((await wardens.nth(1).getAttribute('aria-pressed')) === 'true', 'Hub: selecting the 2nd Warden marks it pressed');
  await wardens.filter({ hasText: VAELEN }).first().click();
  assert((await wardens.filter({ hasText: VAELEN }).first().getAttribute('aria-pressed')) === 'true', 'Hub: Vaelen can be re-selected');
  await assertNoHorizontalOverflow(page, 'Hub 1280×800');
  await assertHubComposition(page, 'Hub 1280×800');
  await shot(page, '02-hub-1280.png');

  await page.getByRole('button', { name: 'Field Guide', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Cinderloom Field Guide' });
  await dialog.waitFor();
  assert(true, 'Field Guide dialog opens from the Hub');
  for (const label of ['Objective & Shrines', 'Loom & Kindling', 'The Sundial', 'Combat & Keywords']) {
    const tab = dialog.getByRole('button', { name: label });
    await tab.click();
    assert((await tab.getAttribute('data-active')) === 'true', `Field Guide tab "${label}" activates`);
  }
  observe('Field Guide 4th tab is labelled "Combat & Keywords" (spec referred to it as "Combat, Positioning & Keywords").');
  await shot(page, '03-rules-modal.png');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert(true, 'Field Guide closes with Escape');
}

async function journeyDraft(page: Page): Promise<void> {
  step('Journey 2 — Sanctum Draft');
  await page.setViewportSize(VIEW_1440);
  await page.getByRole('button', { name: /Sanctum Draft/ }).first().click();
  await page.getByRole('heading', { name: 'Choose your Orders' }).waitFor();
  assert(true, 'Sanctum Draft opens on the Order selection stage');
  await assertNoHorizontalOverflow(page, 'Draft orders 1440×900');
  await shot(page, '04-draft-orders.png');

  const presets = page.locator('div.grid > button').filter({ has: page.locator('p.font-lore') });
  assert((await presets.count()) >= 3, `Draft offers ${await presets.count()} Order presets`);
  const presetName = (await presets.first().locator('div.font-display').textContent())?.trim();
  await presets.first().click();

  const roundLabel = page.locator('span.font-display.text-lg', { hasText: /^Round \d+/ });
  for (let r = 1; r <= 12; r++) {
    await roundLabel.filter({ hasText: new RegExp(`^Round ${r}\\b`) }).waitFor();
    const pairs = page.getByRole('button', { name: 'Choose Pair' });
    assert((await pairs.count()) === 3, `Draft round ${r}: three pedestals offered`);
    const mythic = page.getByText(`Mythic Convergence — Round ${r} / 12`);
    if (r === 1 || r === 6) {
      await page.waitForTimeout(400); // let the pedestal rise-in animation settle
      const ped = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll('[data-testid="draft-pedestals"] > div')].map((d) => d.getBoundingClientRect());
        return {
          tops: boxes.map((b) => Math.round(b.top)),
          lefts: boxes.map((b) => Math.round(b.left)),
          bottoms: boxes.map((b) => Math.round(b.bottom)),
          sh: document.documentElement.scrollHeight,
          ih: window.innerHeight,
        };
      });
      const spread = Math.max(...ped.tops) - Math.min(...ped.tops);
      assert(
        ped.tops.length === 3 && spread <= 3 && ped.lefts[0]! < ped.lefts[1]! && ped.lefts[1]! < ped.lefts[2]!,
        `Draft round ${r} @1440×900: all 3 Pedestals side-by-side on one row (tops ${ped.tops.join('/')}, lefts ${ped.lefts.join('/')})`,
      );
      assert(Math.max(...ped.bottoms) <= ped.ih && ped.sh <= ped.ih, `Draft round ${r} @1440×900: pedestals fit without page scroll (scrollHeight ${ped.sh} ≤ ${ped.ih})`);
    }
    if (r === 6) {
      await mythic.waitFor();
      assert(true, 'Draft round 6: Mythic Convergence banner appears');
      await shot(page, '05-draft-mythic-round.png');
    } else if (r !== 12) {
      assert((await mythic.count()) === 0, `Draft round ${r}: no Mythic banner`);
    }
    await pairs.nth(r % 3).click();
  }
  await page.getByRole('heading', { name: 'Draft Complete' }).waitFor();
  const summary = await page.locator('h2:has-text("Draft Complete") + p').textContent();
  assert(/^24 cards/.test(summary?.trim() ?? ''), `Draft Summary reports a full deck (“${summary?.trim()}”)`);
  await assertNoHorizontalOverflow(page, 'Draft summary 1440×900');

  const deckName = `E2E ${presetName ?? 'Sanctum'} Draft`;
  const nameInput = page.getByRole('textbox', { name: 'Deck name' });
  await nameInput.fill(deckName);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('✓ Saved — find it under').waitFor();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('cinderloom.customDecks.v1') ?? '[]') as Array<{ name: string; cards: string[] }>);
  assert(stored.some((d) => d.name === deckName && d.cards.length === 24), `Drafted deck “${deckName}” saved to localStorage with 24 cards`);

  await page.getByRole('button', { name: 'Enter Battle with Drafted Deck' }).click();
  const mull = page.getByRole('dialog', { name: 'Mulligan' });
  await mull.waitFor();
  assert(true, 'Draft Battle launches and shows the Mulligan overlay');
  await mull.getByRole('button', { name: 'Keep All' }).click();
  await mull.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Leave match' }).click();
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).waitFor();
  assert(true, 'Leaving the Draft Battle returns to the Hub');
}

async function journeyWorkshop(page: Page): Promise<void> {
  step('Journey 3 — Deck Workshop');
  await page.setViewportSize(VIEW_1440);
  await page.getByRole('button', { name: /Deck Workshop/ }).first().click();
  await page.getByRole('heading', { name: 'Deck Workshop', level: 1 }).waitFor();
  assert(true, 'Deck Workshop opens from the Hub');

  const select = page.getByRole('combobox', { name: 'Switch deck' });
  const starterValue = await select.locator('optgroup[label="Copy a Starter Deck"] option').first().getAttribute('value');
  await select.selectOption(starterValue!);
  const count = page.locator('aside span.font-display.text-xl');
  await page.waitForFunction(() => /24\s*\/\s*24/.test(document.querySelector('aside span.font-display.text-xl')?.textContent ?? ''));
  assert(true, 'Workshop: cloning a starter deck loads 24 / 24 cards');
  const nameBox = page.getByRole('textbox', { name: 'Deck name' });
  assert(((await nameBox.inputValue()) ?? '').endsWith('(Tuned)'), `Workshop: clone is named “${await nameBox.inputValue()}”`);

  const libCount = page.locator('section span', { hasText: /^\d+ \/ \d+ cards$/ });
  const parse = async () => Number(/^(\d+)/.exec((await libCount.textContent()) ?? '')?.[1]);
  const total = await parse();
  const orderRow = page.locator('section div.flex-wrap', { has: page.locator(':scope > span', { hasText: /^Order$/ }) });
  await orderRow.getByRole('button').nth(1).click();
  const byOrder = await parse();
  assert(byOrder > 0 && byOrder < total, `Workshop: Order filter narrows library ${total} → ${byOrder}`);
  const typeRow = page.locator('section div.flex-wrap', { has: page.locator(':scope > span', { hasText: /^Type$/ }) });
  await typeRow.getByRole('button', { name: 'Unit', exact: true }).click();
  const byType = await parse();
  assert(byType > 0 && byType <= byOrder, `Workshop: Type=Unit filter narrows library ${byOrder} → ${byType}`);
  await orderRow.getByRole('button', { name: 'All', exact: true }).click();
  await typeRow.getByRole('button', { name: 'All', exact: true }).click();
  assert((await parse()) === total, 'Workshop: resetting Order/Type filters restores the full library');
  const search = page.getByRole('textbox', { name: 'Search cards' });
  const firstLib = await page.locator('section div.grid div[role="button"][aria-label]').first().getAttribute('aria-label');
  await search.fill(firstLib!);
  const bySearch = await parse();
  assert(bySearch >= 1 && bySearch < total, `Workshop: search “${firstLib}” narrows library to ${bySearch}`);
  await search.fill('zzzz-no-such-card');
  await page.getByText('No cards match these filters.').waitFor();
  assert(true, 'Workshop: empty search result shows the “No cards match” notice');
  await search.fill('');
  assert((await parse()) === total, 'Workshop: clearing the search restores the full library');

  const removeBtn = page.locator('aside button[aria-label^="Remove "]').first();
  const removedName = ((await removeBtn.getAttribute('aria-label')) ?? '').replace(/^Remove /, '');
  await removeBtn.click();
  await page.waitForFunction(() => /23\s*\/\s*24/.test(document.querySelector('aside span.font-display.text-xl')?.textContent ?? ''));
  assert(true, `Workshop: removing “${removedName}” drops the deck to 23 / 24`);
  await page.locator(`section div.grid div[role="button"][aria-label="${removedName.replace(/"/g, '\\"')}"]`).first().click();
  await page.waitForFunction(() => /24\s*\/\s*24/.test(document.querySelector('aside span.font-display.text-xl')?.textContent ?? ''));
  assert(true, `Workshop: adding “${removedName}” back restores 24 / 24`);
  assert(await page.getByText('✓ Deck is legal and ready for battle.').isVisible(), 'Workshop: deck validates as legal');
  void count;

  await page.getByRole('button', { name: '⇅ Import / Export' }).click();
  const codeDialog = page.getByRole('dialog').filter({ hasText: 'Deck Code' });
  await codeDialog.waitFor();
  const code = await codeDialog.locator('input[readonly]').inputValue();
  assert(code.startsWith('CL1-'), `Workshop: export produces a CL1- deck code (${code.slice(0, 18)}…)`);
  await codeDialog.getByRole('button', { name: 'Close' }).click();
  await codeDialog.waitFor({ state: 'detached' });

  const customName = `E2E Workshop ${Date.now().toString(36)}`;
  await nameBox.fill(customName);
  await page.getByRole('button', { name: /Save Deck/ }).click();
  await page.getByText('✓ Deck saved.').waitFor();
  assert(true, 'Workshop: Save Deck shows the “Deck saved.” toast');
  await assertNoHorizontalOverflow(page, 'Workshop 1440×900');
  await page.mouse.move(2, 2); // drop any hover inspector so the rail shows its resting layout
  for (const vp of [VIEW_1280, VIEW_1440]) {
    await page.setViewportSize(vp);
    await page.waitForTimeout(250);
    const cb = await page.evaluate(() => {
      const rail = document.querySelector('[data-testid="workshop-rail"]')?.getBoundingClientRect();
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === 'Clear deck');
      const r = btn?.getBoundingClientRect();
      if (!rail || !r) return null;
      // Topmost element at the button centre must be the button itself (not covered/clipped).
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { w: r.width, h: r.height, top: r.top, bottom: r.bottom, railTop: rail.top, railBottom: rail.bottom, ih: window.innerHeight, hit: !!hit && (hit === btn || btn!.contains(hit)) };
    });
    assert(cb, `Workshop ${vp.width}×${vp.height}: “Clear deck” button and right rail exist`);
    assert(
      cb.w > 0 && cb.h > 0 && cb.top >= cb.railTop - 0.5 && cb.bottom <= cb.railBottom + 0.5 && cb.bottom <= cb.ih + 0.5 && cb.hit,
      `Workshop ${vp.width}×${vp.height}: “Clear deck” is unclipped inside the right rail (y ${Math.round(cb.top)}–${Math.round(cb.bottom)} within ${Math.round(cb.railTop)}–${Math.round(cb.railBottom)})`,
    );
  }
  const nameFont = await nameBox.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { family: cs.fontFamily, transform: cs.textTransform, variant: cs.fontVariantCaps };
  });
  assert(!/Cinzel/i.test(nameFont.family) && nameFont.transform === 'none', `Workshop: Deck name input uses mixed-case sans (${nameFont.family.split(',')[0]}, text-transform ${nameFont.transform})`);
  await shot(page, '06-workshop.png');

  await page.getByRole('button', { name: '‹ Hub' }).click();
  await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).waitFor();
  await page.getByRole('button', { name: /^Saved Decks \(\d+\)$/ }).click();
  const saved = page.locator('div[role="button"][aria-pressed]', { hasText: customName });
  await saved.waitFor();
  assert(true, `Hub: saved custom deck “${customName}” appears under Saved Decks`);
  await page.getByRole('button', { name: 'Curated Decks' }).click();
}

async function journeyBattle(page: Page): Promise<void> {
  step('Journey 4 — Complete Live Battle vs Vaelen');
  await page.setViewportSize(VIEW_1280);
  const curated = page.locator('div[role="button"][aria-pressed]');
  await curated.first().click();
  const wardens = page.locator('section').first().locator('button[aria-pressed]');
  await wardens.filter({ hasText: VAELEN }).first().click();
  const historyBefore = await page.evaluate(() => (JSON.parse(localStorage.getItem('cinderloom.matchHistory.v1') ?? '[]') as unknown[]).length);

  // Opening hands are random (the App seeds each match from the clock). If a
  // hand cannot deploy any unit on turn 1 even after Kindling, leave (no match
  // is recorded for an abandoned battle) and deal again so the turn-1 checks
  // are deterministic.
  const playableCard = () => page.locator('footer div[role="button"].card-playable');
  const selectPlayableUnit = async (): Promise<boolean> => {
    for (let i = 0; i < (await playableCard().count()); i++) {
      await playableCard().nth(i).click();
      if ((await page.locator('main button:not([disabled])', { hasText: /^Deploy / }).count()) > 0) return true;
      await cancelSelection(page);
    }
    return false;
  };
  const speedBtn = page.getByRole('button', { name: /^AI speed \dx/ });
  let loom = { current: 0, max: 0 };
  let kindledFirst = false;
  for (let attempt = 1; ; attempt++) {
    if (attempt > 8) throw new Error('No opening hand allowed a turn-1 deploy in 8 deals');
    await page.getByRole('button', { name: 'Begin Battle' }).click();
    const mull = page.getByRole('dialog', { name: 'Mulligan' });
    await mull.waitFor();
    const opening = mull.locator('div[role="button"]');
    // Opening-hand size is a balance number owned by the engine — only require a sane hand.
    const openingCount = await opening.count();
    assert(openingCount >= 3 && openingCount <= 7, `Mulligan overlay shows ${openingCount} opening cards`);
    await assertBattlefieldLayout(page, 'Battlefield (mulligan) 1280×800');
    await shot(page, '07-battle-mulligan.png');
    // Redraw the most expensive opening card.
    let worst = 0;
    let worstCost = -1;
    for (let i = 0; i < openingCount; i++) {
      const t = await opening.nth(i).locator('[title^="Loom cost "]').first().getAttribute('title');
      const cost = Number(/Loom cost (\d+)/.exec(t ?? '')?.[1] ?? 0);
      if (cost > worstCost) [worst, worstCost] = [i, cost];
    }
    await opening.nth(worst).click();
    const confirmBtn = mull.getByRole('button', { name: 'Confirm Mulligan (1)' });
    assert(await confirmBtn.isVisible(), `Mulligan: toggling one card (cost ${worstCost}) marks it for Swap (“Confirm Mulligan (1)”)`);
    await confirmBtn.click();
    await mull.waitFor({ state: 'detached' });
    assert(true, 'Mulligan confirmed and overlay dismissed');

    // Speed up the Warden before it might act first.
    await speedBtn.click();
    assert((await speedBtn.textContent())?.trim() === '2x', 'AI speed toggles to 2x');

    assert((await waitForPlayerTurn(page)) === 'player', 'Turn passes to the player after the mulligan');
    await assertBattlefieldLayout(page, 'Battlefield 1280×800');
    assert((await handCards(page).count()) >= 4, `Player hand holds ${await handCards(page).count()} cards on turn 1`);

    loom = await readLoom(page);
    kindledFirst = false;
    if (await selectPlayableUnit()) break;
    // No 1-Loom unit: Kindle an unplayable card first, then look again.
    assert(await kindleOne(page), 'Turn 1: Kindle succeeds');
    kindledFirst = true;
    if (await selectPlayableUnit()) {
      observe(`Turn 1 (deal ${attempt}): no 1-Loom unit in hand — Kindled first to afford a deploy.`);
      break;
    }
    observe(`Deal ${attempt}: no unit deployable on turn 1 even after Kindle — left the match and re-dealt.`);
    await page.getByRole('button', { name: 'Leave match' }).click();
    await page.getByRole('button', { name: 'Yes', exact: true }).click();
    await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).waitFor();
  }

  // ---- Turn 1: a playable unit is selected → glowing slots + inspector.
  const glowing = await page.locator('main button.animate-target-pulse', { hasText: /^Deploy / }).count();
  assert(glowing > 0, `Turn 1: selecting a playable unit lights ${glowing} glowing deploy slots`);
  const inspector = page.locator('main > aside').last().locator('.panel-brass').first();
  const inspected = (await inspector.locator('[aria-label]').first().getAttribute('aria-label')) ?? '';
  const selectedName = (await page.locator('footer div[role="button"].card-selected').getAttribute('aria-label')) ?? '';
  assert(inspected.length > 0 && inspected === selectedName, `Turn 1: Card Inspector shows the selected hand card (“${inspected}”)`);
  await assertBattlefieldLayout(page, 'Battlefield turn 1 (selection) 1280×800');
  await assertHandClearance(page, 'Battlefield 1280×800 (selected)');
  await page.locator('footer div[role="button"].card-selected').hover();
  await page.waitForTimeout(250);
  await assertHandClearance(page, 'Battlefield 1280×800 (selected + hover)');
  await assertNoCssZoom(page, 'Battlefield 1280×800');
  await shot(page, '08-battle-turn1-1280.png');
  await cancelSelection(page);

  if (!kindledFirst) {
    loom = await readLoom(page);
    assert(await kindleOne(page), 'Turn 1: Kindle succeeds');
  }
  const after = await readLoom(page);
  assert(after.max === loom.max + 1, `Turn 1: Kindle raises max Loom ${loom.max} → ${after.max}`);
  assert(await page.locator('footer button', { hasText: 'Kindled ✓' }).isVisible(), 'Turn 1: Kindle button reads “Kindled ✓”');

  const unitsBefore = (await playerUnitTiles(page)).length;
  await playHand(page);
  const unitsAfter = (await playerUnitTiles(page)).length;
  assert(unitsAfter > unitsBefore, `Turn 1: deployed a unit onto a glowing slot (${unitsBefore} → ${unitsAfter} units)`);

  // ---- End-of-turn forecast: every Shrine says what it would score, and the End Turn readout sums it.
  const forecasts = page.locator('[data-testid="shrine-forecast"]');
  assert((await forecasts.count()) === 3, 'Turn 1: each of the 3 Shrines shows an end-of-turn forecast line');
  const forecastTexts = (await forecasts.allTextContents()).map((t) => t.trim());
  const shrineSum = forecastTexts.reduce((n, t) => n + Number(/^You score \+(\d+)/i.exec(t)?.[1] ?? 0), 0);
  const endForecast = ((await page.locator('[data-testid="end-turn-forecast"]').textContent()) ?? '').replace(/\s+/g, ' ').trim();
  const endTotal = Number(/\+(\d+)/.exec(endForecast)?.[1] ?? 0);
  assert(/End turn now/i.test(endForecast) && endTotal >= shrineSum, `Turn 1: End Turn readout (“${endForecast}”) covers the Shrine forecasts (${forecastTexts.join(' | ')})`);
  const rBefore = await readRadiance(page);

  // ---- First-match coach: a dismissible tip is showing, and dismissing it is remembered.
  const tip = page.locator('[data-testid="coach-tip"]');
  if (await tip.count()) {
    const tipName = (await tip.getAttribute('aria-label')) ?? '';
    await tip.getByRole('button', { name: 'Got it' }).click();
    await page.waitForTimeout(120);
    const seen = await page.evaluate(() => (JSON.parse(localStorage.getItem('cinderloom.coach.v1') ?? '{}') as { seen?: string[] }).seen ?? []);
    assert(seen.length > 0 && (await page.locator('[data-testid="coach-tip"]', { hasText: tipName.replace(/^Tip: /, '') }).count()) === 0, `Coach: “${tipName}” dismissed with Got it and remembered in localStorage (${seen.join(', ')})`);
  } else {
    assert(await page.getByRole('button', { name: /first-match tips/ }).isVisible(), 'Coach: tips toggle is available in the battle header');
  }

  const chronicleCount = async () => Number(/(\d+) entries/.exec((await page.getByText(/\d+ entries/).textContent()) ?? '')?.[1] ?? 0);
  const chronicleBefore = await chronicleCount();
  await endTurn(page);
  // ---- Warden turn: the action strip narrates its moves and offers Skip.
  const narration = page.locator('[data-testid="ai-narration"]');
  await narration.waitFor({ timeout: 5_000 });
  assert((await narration.textContent())?.includes(`${VAELEN}'s turn`), 'Warden turn: the action strip announces “Vaelen\'s turn”');
  await page.waitForFunction(() => (document.querySelector('[data-testid="ai-narration"]')?.textContent ?? '').includes('—'), undefined, { timeout: 8_000 }).catch(() => undefined);
  const narrated = (await narration.count()) ? ((await narration.textContent()) ?? '') : '';
  if (narrated.includes('—')) assert(true, `Warden turn: the strip narrates its latest move (“${narrated.replace(/\s+/g, ' ').slice(0, 80)}”)`);
  const rAfter = await readRadiance(page);
  assert(rAfter.me - rBefore.me === endTotal, `End Turn scored exactly the forecast +${endTotal} Radiance (${rBefore.me} → ${rAfter.me})`);
  const skip = actionStrip(page).getByRole('button', { name: /^Skip/ });
  if ((await skip.count()) && (await skip.isEnabled())) {
    await skip.click();
    assert(true, 'Warden turn: Skip fast-forwards the rest of its turn');
  }
  const reveal = page.locator('main > aside').first().locator('.panel-brass', { hasText: 'Enemy Reveal' });
  let revealSeen = false;
  const checkReveal = async (): Promise<void> => {
    if (revealSeen || (await reveal.getByText('No cards revealed yet.').count())) return;
    revealSeen = true;
    assert(true, `Enemy Reveal shows the Warden's latest card (“${(await reveal.textContent())?.replace('Enemy Reveal', '').trim().slice(0, 60)}”)`);
  };
  const t2 = await waitForPlayerTurn(page);
  if (t2 === 'player') {
    assert((await chronicleCount()) > chronicleBefore, `Battle Chronicle grew during the Warden's turn (${chronicleBefore} → ${await chronicleCount()} entries)`);
  }
  await checkReveal();

  // ---- Play legal turns until the match ends.
  let midgameShot = false;
  let playerTurns = 1;
  let unitActionsTotal = 0;
  let cardsPlayed = unitsAfter - unitsBefore;
  while (!(await isGameOver(page))) {
    if (++playerTurns > MAX_PLAYER_TURNS) throw new Error(`Match did not finish within ${MAX_PLAYER_TURNS} player turns`);
    // Play what we can first, then Kindle a spare (preferably unplayable) card
    // while the Loom is still growing, then spend the new Loom.
    cardsPlayed += await playHand(page);
    if ((await readLoom(page)).max < 6 && (await handCards(page).count()) >= 2) {
      await kindleOne(page);
      cardsPlayed += await playHand(page);
    }

    if (!midgameShot && !(await isGameOver(page))) {
      // Find a ready friendly unit with actions and show its action strip at 1440×900.
      await page.setViewportSize(VIEW_1440);
      await page.waitForTimeout(150);
      for (const tile of await playerUnitTiles(page)) {
        await tile.click();
        if (await actionStrip(page).getByRole('button', { name: 'Cancel (Esc)' }).count()) {
          const strip = (await actionStrip(page).textContent()) ?? '';
          assert(/Strike|Claim|March|Channel|Volley/.test(strip), `Midgame: ready unit shows its action strip (“${strip.replace(/\s+/g, ' ').trim().slice(0, 90)}”)`);
          await assertBattlefieldLayout(page, 'Battlefield midgame 1440×900');
          await assertNoCssZoom(page, 'Battlefield midgame 1440×900');
          await shot(page, '09-battle-midgame-1440.png');
          midgameShot = true;
          await cancelSelection(page);
          break;
        }
        await cancelSelection(page);
      }
      if (!midgameShot) await page.setViewportSize(VIEW_1280);
    }

    const ua = await actWithUnits(page);
    const late = await playHand(page);
    unitActionsTotal += ua;
    cardsPlayed += late;
    const r = await readRadiance(page);
    const l = await readLoom(page);
    console.log(`  … turn ${playerTurns}: loom ${l.current}/${l.max}, hand ${await handCards(page).count()}, units ${(await playerUnitTiles(page)).length}, unit actions ${ua}, Radiance ${r.me}–${r.foe}`);
    if (await isGameOver(page)) break;
    await endTurn(page);
    const next = await waitForPlayerTurn(page, 90_000);
    await checkReveal();
    if (next === 'gameover') break;
  }
  assert(midgameShot, 'Midgame: a ready friendly unit with Strike/Claim/March actions was shown at 1440×900');
  assert(revealSeen, 'Enemy Reveal updated with a Warden card during the match');
  const rad = await readRadiance(page);
  console.log(`  … match over after ${playerTurns} player turns, ${cardsPlayed} cards played, ${unitActionsTotal} unit actions; Radiance ${rad.me}–${rad.foe}`);

  // ---- Match summary.
  const summary = page.getByRole('dialog', { name: /^(Victory|Defeat)$/ });
  await summary.waitFor({ timeout: 10_000 });
  const outcome = (await summary.getAttribute('aria-label')) as 'Victory' | 'Defeat';
  assert(true, `Match Summary modal appears (${outcome})`);
  for (const stat of ['Turns', 'Kindled', 'Units Slain', 'Dial Turns']) {
    const tile = summary.locator('div.grid > div').filter({ has: page.getByText(stat, { exact: true }) });
    assert((await tile.count()) === 1 && /\d/.test((await tile.textContent()) ?? ''), `Match Summary stat “${stat}” renders a value`);
  }
  assert(await summary.getByText('Your Radiance').isVisible(), 'Match Summary Radiance breakdown renders');
  await assertBattlefieldLayout(page, `Battlefield summary ${page.viewportSize()?.width}×${page.viewportSize()?.height}`);
  await shot(page, '10-battle-summary.png');

  await summary.getByRole('button', { name: 'Return to Sanctum' }).click();
  await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).waitFor();
  assert(true, 'Return to Sanctum goes back to the Hub');
  const history = await page.evaluate(
    () => JSON.parse(localStorage.getItem('cinderloom.matchHistory.v1') ?? '[]') as Array<{ wardenId: string; won: boolean; turns: number; playerRadiance: number; aiRadiance: number; mode: string }>,
  );
  assert(history.length === historyBefore + 1, `matchHistory.v1 grew by one record (${historyBefore} → ${history.length})`);
  const rec = history[0]!;
  assert(rec.wardenId === 'vaelen' && rec.mode === 'quick', `Latest match record is a quick battle vs Vaelen`);
  assert(rec.won === (outcome === 'Victory'), `Match record outcome (${rec.won ? 'won' : 'lost'}) matches the summary (${outcome})`);
  assert(Math.max(rec.playerRadiance, rec.aiRadiance) >= 18 || rec.turns > 0, `Match record stats: ${rec.playerRadiance}–${rec.aiRadiance} Radiance in ${rec.turns} turns`);
  assert(await page.getByText('Recent Chronicle').isVisible(), 'Hub shows the Recent Chronicle strip after the match');
}

const VIEW_720 = { width: 1280, height: 720 };
type TrialWindow = Window & { __cinderloomTrialForce?: (won: boolean) => void };

/** Read the persisted Trial run (or null) straight from localStorage. */
async function readTrialRun(page: Page): Promise<{ boutIndex: number; stage: string; relics: string[]; deck: string[]; embers: number; boutInProgress?: boolean } | null> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('cinderloom.trialRun.v1') ?? 'null'));
}

/** Start the current Trial bout, check the battle chrome, then resolve it through the `?trialDebug` hook. */
async function forceTrialBout(page: Page, won: boolean, label: string): Promise<void> {
  await page.getByTestId('trial-begin-bout').click();
  await page.getByTestId('battle-trial-chip').waitFor();
  await page.waitForFunction(() => typeof (window as TrialWindow).__cinderloomTrialForce === 'function');
  assert(true, `${label}: Trial bout opens the battlefield with the Trial chip`);
  await page.evaluate((w) => (window as TrialWindow).__cinderloomTrialForce!(w), won);
}

/** Start the current Trial bout and keep the opening hand (the mulligan overlay covers the battle header). */
async function openTrialBout(page: Page, label: string, viewport: { width: number; height: number }): Promise<void> {
  await page.getByTestId('trial-begin-bout').click();
  await page.getByTestId('battle-trial-chip').waitFor();
  const mull = page.getByRole('dialog', { name: 'Mulligan' });
  await mull.waitFor();
  const keep = mull.getByRole('button', { name: 'Keep All' });
  const box = await keep.boundingBox();
  const cards = await mull.locator('div[role="button"]').count();
  assert(box !== null && box.y + box.height <= viewport.height, `${label}: Opening Hand (${cards} cards) fits at ${viewport.width}×${viewport.height} — Keep All is on screen`);
  await keep.click();
  await mull.waitFor({ state: 'detached' });
}

async function journeyTrial(page: Page): Promise<void> {
  step('Journey 5 — Sanctum Trial');
  await page.setViewportSize(VIEW_1440);
  await page.goto(`${BASE_URL}/?trialDebug`, { waitUntil: 'networkidle' });
  await page.getByTestId('hub-trial').click();
  await page.getByTestId('trial-setup').waitFor();
  const deckOptions = await page.getByTestId('trial-deck-option').count();
  assert(deckOptions >= 4, `Trial setup lists ${deckOptions} starter/saved decks`);
  assert(await page.getByTestId('trial-draft-deck').isVisible(), 'Trial setup offers “Draft a fresh deck”');

  // ---- Start a run and inspect the map.
  await page.getByTestId('trial-begin-run').click();
  await page.getByTestId('trial-map').waitFor();
  const states = await Promise.all([0, 1, 2, 3, 4].map((i) => page.getByTestId(`trial-node-${i}`).getAttribute('data-state')));
  assert(states.join(',') === 'current,locked,locked,locked,locked', `Trial map shows 5 ladder nodes, the first current (${states.join(',')})`);
  assert((await page.getByTestId('trial-node-4').textContent())?.includes('Ascendant') ?? false, 'Trial map marks the 5th bout as Ascendant');
  assert((await page.getByTestId('trial-deck-size').textContent()) === '24', 'Trial map shows a 24-card starting deck');
  assert((await page.getByTestId('trial-relic').count()) === 0, 'Trial map starts with no Relics');
  const fresh = await readTrialRun(page);
  assert(fresh?.stage === 'map' && fresh.boutIndex === 0 && fresh.embers === 1, 'Trial run is persisted to localStorage at bout 1 with 1 Ember');
  await assertNoHorizontalOverflow(page, 'Trial map 1440×900');
  const ladderBox = await page.getByTestId('trial-ladder').boundingBox();
  const mapBox = await page.getByTestId('trial-map').boundingBox();
  assert(ladderBox !== null && ladderBox.height >= 320, `Trial map: the journey backdrop fills the ladder panel (${Math.round(ladderBox?.height ?? 0)}px tall)`);
  assert(mapBox !== null && mapBox.y + mapBox.height >= VIEW_1440.height - 80, 'Trial map: the ladder panel reaches the bottom of the 1440×900 viewport (no empty void)');
  assert(((await page.getByTestId('trial-next-orders').textContent()) ?? '').length > 'Deck'.length, 'Next-bout card lists the Warden deck’s Orders');
  assert(await page.getByTestId('trial-next-tier').isVisible(), 'Next-bout card shows the Warden tier');
  await shot(page, '11-trial-map-1440.png');

  // ---- Win bout 1 → take the Relic boon.
  await forceTrialBout(page, true, 'Bout 1');
  await page.getByTestId('trial-boons').waitFor();
  const options = page.getByTestId('trial-boon-option');
  assert((await options.count()) === 3, 'Winning a bout offers 3 Boons');
  const relicOption = page.locator('[data-testid="trial-boon-option"][data-kind="relic"]').first();
  assert((await relicOption.count()) === 1, 'The Boon offer includes a Relic');
  await assertNoHorizontalOverflow(page, 'Trial boons 1440×900');
  assert(await page.getByTestId('trial-deck-glance').isVisible(), 'Boon screen previews the current deck (curve, Orders, list)');
  await shot(page, '12-trial-boons-1440.png');
  await relicOption.click();
  await page.getByTestId('trial-map').waitFor();
  assert((await page.getByTestId('trial-relic').count()) === 1, 'The chosen Relic appears in the Relic tray');
  assert((await page.getByTestId('trial-node-0').getAttribute('data-state')) === 'won', 'Bout 1 node is marked won on the map');
  assert((await page.getByTestId('trial-node-1').getAttribute('data-state')) === 'current', 'Bout 2 node is now current');

  // ---- Win bout 2 → take a deck Boon (add / remove / Gild) and see the deck change.
  await forceTrialBout(page, true, 'Bout 2');
  await page.getByTestId('trial-boons').waitFor();
  const deckBoon = page.locator('[data-testid="trial-boon-option"]:not([data-kind="relic"])').first();
  if ((await deckBoon.count()) === 0) {
    observe('Bout 2 Boon offer had only Relics; took a second Relic instead of a deck Boon.');
    await options.first().click();
    await page.getByTestId('trial-map').waitFor();
    assert((await page.getByTestId('trial-relic').count()) === 2, 'A second Relic appears in the Relic tray');
  } else {
    const kind = (await deckBoon.getAttribute('data-kind'))!;
    await deckBoon.click();
    if (kind === 'add') await page.getByTestId('trial-add-pick').locator('[role="button"]').first().click();
    else await page.getByTestId('trial-deck-grid').locator('[role="button"]').first().click();
    await page.getByTestId('trial-map').waitFor();
    const size = Number(await page.getByTestId('trial-deck-size').textContent());
    if (kind === 'add') assert(size === 25, `Recruit Boon adds a card (deck ${size})`);
    if (kind === 'remove') assert(size === 23, `Remove Boon removes a card (deck ${size})`);
    if (kind === 'gild') {
      assert((await page.getByTestId('trial-gilded-count').textContent())?.startsWith('1') ?? false, 'Gild Boon shows 1 Gilded card in the deck panel');
      await page.getByTestId('trial-view-deck').click();
      await page.getByTestId('trial-deck-viewer').waitFor();
      assert((await page.getByTestId('trial-deck-viewer').locator('[data-gilded="true"], .card-gilded').count()) >= 1, 'Deck viewer renders the Gilded card with its gilded frame');
      await page.getByTestId('trial-deck-viewer').getByRole('button', { name: 'Close' }).click();
      await page.getByTestId('trial-deck-viewer').waitFor({ state: 'detached' });
    }
  }
  const beforeReload = await readTrialRun(page);
  assert(beforeReload?.boutIndex === 2 && beforeReload.stage === 'map', 'After two wins the persisted run sits at bout 3');

  // ---- Reload and resume from the Hub.
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).waitFor();
  const status = (await page.getByTestId('hub-trial-status').textContent()) ?? '';
  assert(/Resume · Bout 3 of 5/.test(status), `Hub offers to resume the Trial (“${status}”)`);
  await page.getByTestId('hub-trial').click();
  await page.getByTestId('trial-map').waitFor();
  assert((await page.getByTestId('trial-node-2').getAttribute('data-state')) === 'current', 'Resumed run is at bout 3');
  const afterReload = await readTrialRun(page);
  assert(
    JSON.stringify(afterReload?.deck) === JSON.stringify(beforeReload.deck) && afterReload?.relics.length === beforeReload.relics.length,
    'Resumed run keeps its deck and Relics',
  );

  // ---- 1280×720: lose, spend the Ember, lose again → run end.
  await page.setViewportSize(VIEW_720);
  await assertNoHorizontalOverflow(page, 'Trial map 1280×720');
  const beginBox = await page.getByTestId('trial-begin-bout').boundingBox();
  assert(beginBox !== null && beginBox.y + beginBox.height <= VIEW_720.height, 'Trial map: Begin Bout is above the fold at 1280×720');
  await shot(page, '13-trial-map-1280x720.png');
  await forceTrialBout(page, false, 'Bout 3 (loss)');
  await page.getByTestId('trial-ember-choice').waitFor();
  assert(true, 'Losing with an Ember offers the Ember of Second Chance');
  await page.getByTestId('trial-ember-use').click();
  await page.getByTestId('trial-map').waitFor();
  const embered = await readTrialRun(page);
  assert(embered?.embers === 0 && embered.boutIndex === 2, 'Spending the Ember returns to the same bout with 0 Embers');

  // ---- Reloading mid-bout forfeits it (anti save-scum); with no Ember left the run ends.
  await openTrialBout(page, 'Bout 3 replay', VIEW_720);
  const midBout = await readTrialRun(page);
  assert(midBout?.boutInProgress === true, 'Starting a Trial bout persists boutInProgress in the run');
  await page.reload({ waitUntil: 'networkidle' });
  const afterForfeit = await readTrialRun(page);
  assert(afterForfeit?.stage === 'defeat' && afterForfeit.boutInProgress === false, `Reloading mid-bout with no Ember forfeits it and ends the run (${afterForfeit?.stage})`);
  await page.getByTestId('hub-trial').click();
  const end = page.getByTestId('trial-end');
  await end.waitFor();
  assert((await end.getAttribute('data-result')) === 'defeat', 'A loss without an Ember ends the run on the defeat screen');
  assert(await page.getByTestId('trial-forfeit-notice').isVisible(), 'Run-end screen shows the “Bout forfeited” notice');
  assert((await end.textContent())?.includes('2 / 5') ?? false, 'Run-end stats show 2 / 5 bouts won');
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('cinderloom.trialBest.v1') ?? 'null') as { boutsWon: number; runs: number } | null);
  assert(best?.boutsWon === 2, `Best Trial record saved (${best?.boutsWon} bouts)`);
  await assertNoHorizontalOverflow(page, 'Trial end 1280×720');
  await shot(page, '14-trial-end-1280x720.png');

  // ---- New run: leaving a bout from the battle screen forfeits it (Ember auto-spent → replay), then abandon.
  await page.getByTestId('trial-new-run').click();
  await page.getByTestId('trial-setup').waitFor();
  assert((await page.getByTestId('trial-best').count()) >= 1, 'Trial setup shows the best record');
  await page.getByTestId('trial-begin-run').click();
  await page.getByTestId('trial-map').waitFor();
  await page.setViewportSize({ width: 1366, height: 768 });
  await openTrialBout(page, 'Bout 1', { width: 1366, height: 768 });
  await page.getByRole('button', { name: 'Leave match' }).click();
  const forfeitDialog = page.getByTestId('battle-forfeit-dialog');
  await forfeitDialog.waitFor();
  assert((await forfeitDialog.textContent())?.includes('Leaving forfeits this bout') ?? false, 'Leaving a Trial bout asks for confirmation in-page (“Leaving forfeits this bout”)');
  await page.getByTestId('battle-forfeit-cancel').click();
  await forfeitDialog.waitFor({ state: 'detached' });
  assert(await page.getByTestId('battle-trial-chip').isVisible(), '“Stay and fight” keeps the bout going');
  await page.getByRole('button', { name: 'Leave match' }).click();
  await page.getByTestId('battle-forfeit-confirm').click();
  await page.getByTestId('trial-map').waitFor();
  assert(await page.getByTestId('trial-forfeit-notice').isVisible(), 'Back on the Trial map, a “Bout forfeited” notice is shown');
  const forfeited = await readTrialRun(page);
  assert(
    forfeited?.stage === 'map' && forfeited.boutIndex === 0 && forfeited.embers === 0 && forfeited.boutInProgress === false,
    'A forfeit with an unspent Ember spends it and offers the same bout again',
  );
  assert((await page.getByTestId('trial-begin-bout').textContent())?.includes('Replay') ?? false, 'The map offers “Replay Bout” after the forfeit');
  await page.setViewportSize(VIEW_720);
  await page.getByTestId('trial-abandon').click();
  await page.getByTestId('trial-confirm-abandon').click();
  await page.waitForFunction(() => localStorage.getItem('cinderloom.trialRun.v1') === null);
  assert(true, 'Abandoning the run clears cinderloom.trialRun.v1');
  await page.getByRole('heading', { name: 'CINDERLOOM', level: 1 }).or(page.getByTestId('trial-setup')).first().waitFor();
  assert(true, 'Abandon leaves the Trial run screen');
}

// ---------------------------------------------------------------- expansion (Embers of the Long Eclipse)

async function journeyExpansion(page: Page): Promise<void> {
  step('Journey 6 — Expansion cards in the Deck Workshop');
  await page.setViewportSize(VIEW_1440);
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Deck Workshop/ }).first().click();
  await page.getByRole('heading', { name: 'Deck Workshop', level: 1 }).waitFor();
  const libCount = page.locator('section span', { hasText: /^\d+ \/ \d+ cards$/ });
  const parse = async () => Number(/^(\d+)/.exec((await libCount.textContent()) ?? '')?.[1]);
  await page.getByTestId('set-filter-eclipse').click();
  const xp = await parse();
  assert(xp === 18, `Workshop: Set → Embers shows the 18 expansion cards (${xp})`);
  const aurelith = page.locator('section [title="Aurelith, the Last Bell"]').first();
  await aurelith.waitFor();
  assert(await aurelith.isVisible(), 'Workshop: an expansion card (Aurelith, the Last Bell) renders under the Embers filter');
  const marks = await page.locator('section svg[data-set="eclipse"]').count();
  assert(marks >= 18, `Workshop: expansion cards carry the eclipse set mark (${marks})`);
  const setRow = page.locator('section div.flex-wrap', { has: page.locator(':scope > span', { hasText: /^Set$/ }) });
  await setRow.getByRole('button', { name: 'Core', exact: true }).click();
  const core = await parse();
  assert(core === 60 && (await page.locator('section svg[data-set="eclipse"]').count()) === 0, `Workshop: Set → Core shows the 60 Core cards and no expansion marks (${core})`);
}

// ---------------------------------------------------------------- main

async function main(): Promise<void> {
  const executablePath = findChromium();
  console.log(`Chromium: ${executablePath}`);
  console.log(SCREENSHOT_DIR ? `Screenshots → ${SCREENSHOT_DIR}` : 'Screenshots disabled (SCREENSHOT_DIR not set)');

  let server: ChildProcess | null = null;
  let browser: Browser | null = null;
  const errors: string[] = [];
  try {
    server = startServer();
    await waitForServer(server);
    console.log(`vite preview ready at ${BASE_URL}`);

    browser = await chromium.launch({ executablePath, headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
    const context = await browser.newContext({ viewport: VIEW_1440, deviceScaleFactor: 1 });
    // Battle FX in "Reduced" mode (short fades, no flights) keeps the run fast and deterministic.
    await context.addInitScript(() => {
      try {
        if (!localStorage.getItem('cinderloom.fx.animations')) localStorage.setItem('cinderloom.fx.animations', 'reduced');
      } catch {
        /* storage unavailable */
      }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('dialog', (d) => void d.accept());

    await journeyHub(page);
    await journeyDraft(page);
    await journeyWorkshop(page);
    await journeyBattle(page);
    await journeyTrial(page);
    await journeyExpansion(page);

    step('Global guards');
    assert(errors.length === 0, `0 console errors / page errors across the run${errors.length ? `:\n    ${errors.join('\n    ')}` : ''}`);
    if (SCREENSHOT_DIR) assert(screenshots.length === 14, `All 14 screenshots captured (${screenshots.length})`);
  } finally {
    await browser?.close().catch(() => {});
    await stopServer(server);
  }

  console.log(`\n✅ E2E passed — ${passed.length} assertions.`);
  if (observations.length) console.log(`Observations:\n${observations.map((o) => `  • ${o}`).join('\n')}`);
}

main().catch((err: unknown) => {
  console.error(`\n❌ E2E failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
  process.exitCode = 1;
});
