import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const SERVER_ENTRY = path.resolve(ROOT_DIR, 'apps/server/dist/index.js');
const SCREENSHOT_DIR = path.resolve(
  'C:/Users/Dell/.gemini/antigravity/brain/4ab7e3e0-c6d8-4eed-9127-0a8f5bc7c379/scratch/mobile-minimal-screenshots'
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x640', width: 360, height: 640 },
  { name: '393x852', width: 393, height: 852 },
  { name: '430x932', width: 430, height: 932 },
  { name: '852x393', width: 852, height: 393 },
  { name: '768x1024', width: 768, height: 1024 },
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

async function assertScreenGeometry(page, vp, label) {
  const check = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const back = document.querySelector('[data-testid="floating-back-btn"]');
    const backRect = back ? back.getBoundingClientRect() : null;
    const bar = document.querySelector('[data-testid="lobby-top-bar"]');
    const barRect = bar ? bar.getBoundingClientRect() : null;

    const buttons = Array.from(document.querySelectorAll('button, a'));
    const tooSmall = [];
    for (const btn of buttons) {
      const r = btn.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        tooSmall.push({
          text: btn.textContent?.trim() || btn.getAttribute('aria-label') || 'unknown',
          w: Math.round(r.width),
          h: Math.round(r.height),
        });
      }
    }
    return {
      scrollWidth: sw,
      innerWidth: iw,
      backRect: backRect ? { w: backRect.width, h: backRect.height, top: backRect.top, left: backRect.left } : null,
      barRect: barRect ? { h: barRect.height, top: barRect.top } : null,
      tooSmall,
    };
  });

  assert.ok(
    check.scrollWidth <= check.innerWidth + 1,
    `Horizontal overflow on ${label} at ${vp.name}: ${check.scrollWidth} > ${check.innerWidth}`
  );

  if (check.backRect) {
    assert.ok(check.backRect.w >= 44 && check.backRect.h >= 44, `Back button too small on ${label} at ${vp.name}`);
  }
  if (check.barRect) {
    assert.ok(
      check.barRect.h <= 50,
      `Lobby top bar wrapped or too tall at ${vp.name}: height=${check.barRect.h}`
    );
  }
  assert.equal(
    check.tooSmall.length,
    0,
    `Tap targets < 44px on ${label} at ${vp.name}: ${JSON.stringify(check.tooSmall)}`
  );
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

    const ctx1 = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const ctx2 = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();

    await p1.goto(baseUrl);
    await p2.goto(baseUrl);

    await p1.fill('#player-name', 'Meet');
    await p1.click('button:has-text("Create Private Room")');
    await p1.waitForSelector('[data-testid="lobby-top-bar"]');
    const roomCode = (await p1.locator('[data-testid="lobby-top-bar"] span.font-mono').innerText()).trim();

    await p2.fill('#player-name', 'Aarav');
    await p2.fill('input[aria-label="Room Code"]', roomCode);
    await p2.click('button:has-text("Join")');
    await p1.waitForSelector('text=2/6');
    await p2.waitForSelector('text=Waiting for the host…');

    // Verify Lobby across all 7 viewports (settings collapsed by default!)
    assert.equal(await p1.locator('text=Last Bidder Restriction').count(), 0);
    for (const vp of VIEWPORTS) {
      await p1.setViewportSize({ width: vp.width, height: vp.height });
      await p1.waitForTimeout(80);
      await assertScreenGeometry(p1, vp, 'lobby');
      await p1.screenshot({ path: path.join(SCREENSHOT_DIR, `lobby-${vp.name}.png`) });
    }

    // Configure Fixed 3 cards x 2 rounds so we have enough cards for chat play-through tests
    await p1.setViewportSize({ width: 393, height: 852 });
    await p1.click('[data-testid="settings-accordion-toggle"]');
    await p1.click('button:text-is("Fixed")');
    await p1.locator('select').first().selectOption('3');
    await p1.locator('select').nth(1).selectOption('2');
    await p1.click('button:has-text("Start Game")');

    await p1.waitForSelector('[data-testid="player-hand"]');
    await p2.waitForSelector('[data-testid="player-hand"]');

    // Scenario 4: Second player sends messages while it's bidder's turn -> nothing blocks bid panel!
    await Promise.race([
      p1.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 8000 }),
      p2.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 8000 }),
    ]);
    const p1BiddingFirst = await p1.locator('text=Select Expected number of hands').isVisible();
    const firstBidder = p1BiddingFirst ? p1 : p2;
    const secondBidder = p1BiddingFirst ? p2 : p1;

    await secondBidder.click('button[aria-label="Open chat"]');
    await secondBidder.fill('[data-testid="chat-popup"] input', 'Gl hf!');
    await secondBidder.press('[data-testid="chat-popup"] input', 'Enter');
    await secondBidder.waitForSelector('[data-chat-mode="recent"]');

    // First bidder's bidding panel is completely unblocked (chat collapsed during bidding!)
    assert.equal(await firstBidder.locator('[data-testid="chat-popup"]').count(), 0);
    await firstBidder.locator('button:text-is("0")').click();
    await firstBidder.locator('text=Select Expected number of hands').waitFor({ state: 'hidden' });

    await secondBidder.locator('text=Select Expected number of hands').waitFor({ state: 'visible' });
    await secondBidder.locator('button:text-is("0")').click();
    await secondBidder.locator('text=Select Expected number of hands').waitFor({ state: 'hidden' });

    // Determine who leads Trick 1
    await Promise.race([
      p1.locator('[data-testid="your-turn-pill"]').waitFor({ state: 'visible', timeout: 5000 }),
      p2.locator('[data-testid="your-turn-pill"]').waitFor({ state: 'visible', timeout: 5000 }),
    ]);
    const activeIsP1 = await p1.locator('[data-testid="your-turn-pill"]').isVisible();
    const active = activeIsP1 ? p1 : p2;
    const other = activeIsP1 ? p2 : p1;

    // Verify Game Table across all 7 viewports
    for (const vp of VIEWPORTS) {
      await active.setViewportSize({ width: vp.width, height: vp.height });
      await active.waitForTimeout(100);
      await assertScreenGeometry(active, vp, 'game');
      await active.screenshot({ path: path.join(SCREENSHOT_DIR, `game-${vp.name}.png`) });
    }
    await active.setViewportSize({ width: 393, height: 852 });

    // Scenario 1 & 2: Open chat (compose), type & press Send -> input blurs (keyboard closes),
    // switches to 'recent', then auto-fades after ~5s without pressing X!
    await active.click('button[aria-label="Open chat"]');
    await active.waitForSelector('[data-chat-mode="compose"]');
    await active.screenshot({ path: path.join(SCREENSHOT_DIR, 'chat-compose-393x852.png') });
    await active.fill('[data-testid="chat-popup"] input', 'My turn now!');
    await active.press('[data-testid="chat-popup"] input', 'Enter');
    await active.waitForSelector('[data-chat-mode="recent"]');
    const isInputBlurred = await active.evaluate(() => document.activeElement?.tagName !== 'INPUT');
    assert.equal(isInputBlurred, true, 'Input must blur after sending so keyboard closes');
    await active.screenshot({ path: path.join(SCREENSHOT_DIR, 'chat-recent-393x852.png') });

    // Wait up to 6s for auto-fade without pressing X
    await active.locator('[data-testid="chat-popup"]').waitFor({ state: 'hidden', timeout: 6500 });

    // Scenario 3: Open chat again, and on my turn play a card WITHOUT closing chat first!
    await active.click('button[aria-label="Open chat"]');
    await active.waitForSelector('[data-chat-mode="compose"]');
    // First tap on card selects AND closes chat; second tap plays it (no tap swallowed!)
    const firstCard = active.locator('[data-hand-card="true"] button:not([disabled])').first();
    await firstCard.click();
    await active.locator('[data-testid="chat-popup"]').waitFor({ state: 'hidden' });
    await active.waitForSelector('text=Tap to play');
    await firstCard.click();
    await active.waitForTimeout(200);

    // Other player completes Trick 1, then play Tricks 2 and 3 to reach Round 1 Scoreboard
    await other.locator('[data-hand-card="true"] button:not([disabled])').first().click();
    await other.locator('[data-hand-card="true"] button:not([disabled])').first().click();
    await p1.waitForTimeout(1800);

    for (let t = 2; t <= 3; t++) {
      for (let turn = 0; turn < 2; turn++) {
        await Promise.race([
          p1.locator('[data-testid="your-turn-pill"]').waitFor({ state: 'visible', timeout: 6000 }),
          p2.locator('[data-testid="your-turn-pill"]').waitFor({ state: 'visible', timeout: 6000 }),
        ]);
        const turnP1 = await p1.locator('[data-testid="your-turn-pill"]').isVisible();
        const turnPage = turnP1 ? p1 : p2;
        const card = turnPage.locator('[data-hand-card="true"] button:not([disabled])').first();
        await card.click();
        await card.click();
        await turnPage.waitForTimeout(150);
      }
      if (t === 2) await p1.waitForTimeout(1800);
    }

    // Verify compact Scoreboard across mobile & desktop viewports with bottom progress bar
    await p1.waitForSelector('[data-testid="scoreboard-card"]', { timeout: 6000 });
    await p1.waitForSelector('[data-testid="round-end-progress"]');
    for (const vp of [
      { name: '320x568', width: 320, height: 568 },
      { name: '393x852', width: 393, height: 852 },
      { name: '852x393', width: 852, height: 393 },
      { name: '1366x768', width: 1366, height: 768 },
    ]) {
      await p1.setViewportSize({ width: vp.width, height: vp.height });
      await p1.waitForTimeout(80);
      await assertScreenGeometry(p1, vp, 'scoreboard');
      await p1.screenshot({ path: path.join(SCREENSHOT_DIR, `scoreboard-${vp.name}.png`) });
    }

    // Check History toggle & Leave confirmation
    await p1.setViewportSize({ width: 393, height: 852 });
    await p1.click('button:has-text("History")');
    await p1.waitForSelector('table');
    await p1.click('button[aria-label="Close scoreboard"]');

    // Check Floating Back button opens "Leave game?" confirmation
    await p1.click('[data-testid="floating-back-btn"]');
    await p1.waitForSelector('text=Leave game?');
    await p1.click('button:has-text("Stay")');

    console.log('MOBILE_MINIMAL_VERIFY_OK');
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
