import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const SERVER_ENTRY = path.resolve(ROOT_DIR, 'apps/server/dist/index.js');
const SCREENSHOT_DIR = path.resolve(
  'C:/Users/Dell/.gemini/antigravity/brain/4ab7e3e0-c6d8-4eed-9127-0a8f5bc7c379/scratch/gravitas-screenshots'
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
  { name: '1366x768', width: 1366, height: 768 },
];

async function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close((err) => {
        if (err) reject(err);
        else resolve(addr.port);
      });
    });
  });
}

async function waitForServer(url, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server failed to start');
}

async function assertFixedFullBg(page, viewport, screenLabel) {
  const info = await page.evaluate(() => {
    const bg = document.querySelector('.app-bg');
    const content = document.querySelector('.app-content');
    if (!bg || !content) return null;
    const cs = getComputedStyle(bg);
    const contentCs = getComputedStyle(content);
    const rect = bg.getBoundingClientRect();
    return {
      position: cs.position,
      zIndex: cs.zIndex,
      contentZIndex: contentCs.zIndex,
      backgroundSize: cs.backgroundSize,
      backgroundRepeat: cs.backgroundRepeat,
      backgroundImage: cs.backgroundImage,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      scrollHeight: document.documentElement.scrollHeight,
    };
  });

  assert.ok(info, `Missing .app-bg/.app-content on ${screenLabel} at ${viewport.name}`);
  assert.equal(info.position, 'fixed');
  assert.equal(info.zIndex, '0');
  assert.equal(info.contentZIndex, '1');
  assert.equal(info.backgroundSize, 'cover');
  assert.equal(info.backgroundRepeat, 'no-repeat');
  assert.ok(
    info.backgroundImage.includes('/images/table-bg.png'),
    `Unexpected bg image: ${info.backgroundImage}`
  );
  assert.equal(info.x, 0);
  assert.equal(info.y, 0);
  assert.equal(info.width, viewport.width);
  assert.equal(info.height, viewport.height);
  assert.ok(
    info.scrollWidth <= info.innerWidth + 1,
    `Horizontal overflow on ${screenLabel} at ${viewport.name}: scrollWidth=${info.scrollWidth}, innerWidth=${info.innerWidth}`
  );

  if (info.scrollHeight > viewport.height + 10) {
    await page.evaluate(() => window.scrollTo(0, 120));
    await page.waitForTimeout(80);
    const afterScroll = await page.evaluate(() => {
      const rect = document.querySelector('.app-bg').getBoundingClientRect();
      return { x: rect.x, y: rect.y, scrollY: window.scrollY };
    });
    assert.ok(afterScroll.scrollY > 0);
    assert.equal(afterScroll.x, 0);
    assert.equal(afterScroll.y, 0, '.app-bg scrolled with page');
    await page.evaluate(() => window.scrollTo(0, 0));
  }
}

async function run() {
  const { spawn } = await import('node:child_process');
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const serverProc = spawn('node', [SERVER_ENTRY], {
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });

  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch({
      executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      headless: true,
    });

    const ctx1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();

    let pngStatus = null;
    let pngType = null;
    p1.on('response', (res) => {
      if (res.url().endsWith('/images/table-bg.png')) {
        pngStatus = res.status();
        pngType = res.headers()['content-type'] ?? null;
      }
    });

    await p1.goto(baseUrl);
    await p2.goto(baseUrl);
    await p1.waitForSelector('#player-name');

    assert.equal(pngStatus, 200, `Expected 200 for /images/table-bg.png, got ${pngStatus}`);
    assert.ok(pngType?.includes('image/png'), `Expected image/png, got ${pngType}`);

    // 1. Home screen across all 4 viewports
    for (const vp of VIEWPORTS) {
      await p1.setViewportSize({ width: vp.width, height: vp.height });
      await p1.waitForTimeout(80);
      await assertFixedFullBg(p1, vp, 'home');
      await p1.screenshot({ path: path.join(SCREENSHOT_DIR, `home-${vp.name}.png`) });
    }

    // 2. Create room & verify NO Ready button; p2 sees Waiting for host; Share room works
    await p1.setViewportSize({ width: 390, height: 844 });
    await p1.fill('#player-name', 'Meet');
    await p1.click('button:has-text("Create Private Room")');
    await p1.waitForSelector('text=Private Room Code');
    const roomCode = (await p1.locator('span.font-mono').first().innerText()).trim();

    await p2.fill('#player-name', 'Aarav');
    await p2.fill('input[aria-label="Room Code"]', roomCode);
    await p2.click('button:has-text("Join")');
    await p1.waitForSelector('text=Players (2/6)');
    await p2.waitForSelector('text=Waiting for the host to start…');

    assert.equal(await p1.locator('button:has-text("Ready")').count(), 0);
    assert.equal(await p2.locator('button:has-text("Ready")').count(), 0);
    assert.equal(await p1.locator('text=Not Ready').count(), 0);
    assert.equal(await p2.locator('text=Not Ready').count(), 0);
    assert.ok(await p1.locator('button:has-text("Share room")').isVisible());

    // Configure 1-round (1 card) or 2-round (2 cards) match on phone viewport and start
    await p1.locator('select').nth(2).selectOption('fixed');
    await p1.locator('select').nth(3).selectOption('1');
    await p1.locator('select').nth(4).selectOption('2');

    for (const vp of VIEWPORTS) {
      await p1.setViewportSize({ width: vp.width, height: vp.height });
      await p1.waitForTimeout(80);
      await assertFixedFullBg(p1, vp, 'lobby');
      await p1.screenshot({ path: path.join(SCREENSHOT_DIR, `lobby-${vp.name}.png`) });
    }

    // Play full 2-player game on phone viewport (390x844)!
    await p1.setViewportSize({ width: 390, height: 844 });
    await p2.setViewportSize({ width: 390, height: 844 });
    await p1.click('button:has-text("Start Game")');
    await p1.waitForSelector('[data-testid="player-hand"]');
    await p2.waitForSelector('[data-testid="player-hand"]');

    // Play 2 rounds (1 card each) to the end on 390x844
    for (let round = 1; round <= 2; round++) {
      // Bidding
      for (let b = 0; b < 2; b++) {
        await Promise.race([
          p1.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 10000 }),
          p2.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 10000 }),
        ]);
        const p1B = await p1.locator('text=Select Expected number of hands').isVisible();
        const bidder = p1B ? p1 : p2;
        await bidder.locator('button:text-is("0")').click();
        await bidder.locator('text=Select Expected number of hands').waitFor({ state: 'hidden', timeout: 5000 });
      }

      // Check game screen on all 4 viewports in round 1
      if (round === 1) {
        const p1Turn = await p1.locator('text=YOUR TURN').isVisible();
        const active = p1Turn ? p1 : p2;
        for (const vp of VIEWPORTS) {
          await active.setViewportSize({ width: vp.width, height: vp.height });
          await active.waitForTimeout(150);
          await assertFixedFullBg(active, vp, 'game');
          await active.screenshot({ path: path.join(SCREENSHOT_DIR, `game-${vp.name}.png`) });
        }
        await active.setViewportSize({ width: 390, height: 844 });
      }

      // Play 1 trick (2 plays) using tap-to-select + tap-again-to-play!
      for (let turn = 0; turn < 2; turn++) {
        await Promise.race([
          p1.locator('text=YOUR TURN').waitFor({ state: 'visible', timeout: 8000 }),
          p2.locator('text=YOUR TURN').waitFor({ state: 'visible', timeout: 8000 }),
        ]);
        const p1Turn = await p1.locator('text=YOUR TURN').isVisible();
        const active = p1Turn ? p1 : p2;
        const cardBtn = active.locator('[data-hand-card="true"] button:not([disabled])').first();
        await cardBtn.click(); // first tap selects
        await active.waitForSelector('text=Tap to play');
        await cardBtn.click(); // second tap plays
        await active.waitForTimeout(200);
      }

      if (round === 1) {
        // Wait for 1.6s trick_end -> 5s round_end scoreboard modal
        await p1.waitForSelector('text=Round 1 Complete', { timeout: 5000 });
        await assertFixedFullBg(p1, { name: '390x844', width: 390, height: 844 }, 'scoreboard');
        await p1.screenshot({ path: path.join(SCREENSHOT_DIR, 'scoreboard-390x844.png') });
        await p1.setViewportSize({ width: 1366, height: 768 });
        await p1.waitForTimeout(100);
        await p1.screenshot({ path: path.join(SCREENSHOT_DIR, 'scoreboard-1366x768.png') });
        await p1.setViewportSize({ width: 390, height: 844 });
      }
    }

    // Match completes after Round 2 -> EndScreen
    await p1.waitForSelector('text=Match Complete!', { timeout: 10000 });
    await assertFixedFullBg(p1, { name: '390x844', width: 390, height: 844 }, 'end');
    await p1.screenshot({ path: path.join(SCREENSHOT_DIR, 'end-390x844.png') });

    console.log('MOBILE_AND_BG_VERIFY_OK');
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
