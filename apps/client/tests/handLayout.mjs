import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const DIST_DIR = path.resolve(ROOT_DIR, 'apps/client/dist');
const SERVER_ENTRY = path.resolve(ROOT_DIR, 'apps/server/dist/index.js');
const SCREENSHOT_DIR = path.resolve(
  'C:/Users/Dell/.gemini/antigravity/brain/4ab7e3e0-c6d8-4eed-9127-0a8f5bc7c379/scratch/screenshots'
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '844x390', width: 844, height: 390 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '2400x1080', width: 2400, height: 1080 },
];

const TARGET_CARD_COUNTS = [8, 5, 3, 1];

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

async function measureHandAndAssert(page, viewport, expectedCount, expectRaised) {
  await page.waitForTimeout(320); // wait for 250ms tuck/raise transition & ResizeObserver
  const metrics = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('[data-hand-card="true"]'));
    return cards.map((el) => {
      const r = el.getBoundingClientRect();
      const img = el.querySelector('img');
      return {
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
        imgComplete: Boolean(img?.complete),
        naturalWidth: img?.naturalWidth ?? 0,
        naturalHeight: img?.naturalHeight ?? 0,
        alt: img?.alt ?? '',
      };
    });
  });

  assert.equal(
    metrics.length,
    expectedCount,
    `Expected ${expectedCount} cards at ${viewport.name}, found ${metrics.length}`
  );

  // Verify every card image loaded with 179x249 dimensions and alt text
  for (const card of metrics) {
    assert.equal(card.imgComplete, true, `Card image not loaded: ${card.alt}`);
    assert.equal(card.naturalWidth, 179, `Unexpected naturalWidth for ${card.alt}`);
    assert.equal(card.naturalHeight, 249, `Unexpected naturalHeight for ${card.alt}`);
    assert.ok(card.alt.length > 0, 'Missing alt text');
  }

  // Verify uniform size & baseline
  const first = metrics[0];
  const last = metrics[metrics.length - 1];
  for (const card of metrics) {
    assert.ok(
      Math.abs(card.width - first.width) <= 1.5,
      `Card width mismatch at ${viewport.name}: ${card.width} vs ${first.width}`
    );
    assert.ok(
      Math.abs(card.height - first.height) <= 1.5,
      `Card height mismatch at ${viewport.name}: ${card.height} vs ${first.height}`
    );
    assert.ok(
      Math.abs(card.bottom - first.bottom) <= 1.5,
      `Baseline mismatch at ${viewport.name}: ${card.bottom} vs ${first.bottom}`
    );
    // Horizontal bounds for both raised and tucked
    assert.ok(
      card.x >= -0.5,
      `Card clipped on left at ${viewport.name} (n=${expectedCount}): x=${card.x}`
    );
    assert.ok(
      card.right <= viewport.width + 0.5,
      `Card clipped on right at ${viewport.name} (n=${expectedCount}): right=${card.right}, vw=${viewport.width}`
    );
  }

  if (expectRaised) {
    for (const card of metrics) {
      assert.ok(
        card.y >= 0,
        `Card clipped on top at ${viewport.name} (n=${expectedCount}): y=${card.y}`
      );
      assert.ok(
        card.bottom <= viewport.height + 0.5,
        `Card clipped on bottom at ${viewport.name} (n=${expectedCount}): bottom=${card.bottom}, vh=${viewport.height}`
      );
    }
  } else {
    // Tucked: top corner visible inside viewport, bottom tucked below viewport bottom
    assert.ok(first.y >= 0 && first.y < viewport.height - 20, `Tucked top corner not visible: y=${first.y}`);
  }

  const handLeft = first.x;
  const handRight = last.right;
  const handCenter = (handLeft + handRight) / 2;
  const viewportCenter = viewport.width / 2;
  const centerDelta = Math.abs(handCenter - viewportCenter);

  assert.ok(
    centerDelta <= 4,
    `Hand not centered at ${viewport.name} (n=${expectedCount}): handCenter=${handCenter.toFixed(
      1
    )}, viewportCenter=${viewportCenter.toFixed(1)}, delta=${centerDelta.toFixed(1)}`
  );

  return {
    viewport: viewport.name,
    cards: expectedCount,
    raised: expectRaised,
    cardW: Number(first.width.toFixed(1)),
    cardH: Number(first.height.toFixed(1)),
    handLeft: Number(handLeft.toFixed(1)),
    handRight: Number(handRight.toFixed(1)),
    handTop: Number(first.y.toFixed(1)),
    handBottom: Number(first.bottom.toFixed(1)),
    centerDeltaPx: Number(centerDelta.toFixed(2)),
  };
}

async function run() {
  assert.ok(fs.existsSync(DIST_DIR), 'Build client first: apps/client/dist missing');
  assert.ok(fs.existsSync(SERVER_ENTRY), 'Build server first: apps/server/dist missing');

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

    const ctx1 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();

    await p1.goto(baseUrl);
    await p2.goto(baseUrl);

    // Create room as Admin (p1)
    await p1.fill('#player-name', 'Meet');
    await p1.click('button:has-text("Create Private Room")');
    await p1.waitForSelector('[data-testid="lobby-top-bar"]');
    const roomCode = (await p1.locator('[data-testid="lobby-top-bar"] span.font-mono').innerText()).trim();

    // Configure Fixed 8 cards via Settings accordion so we test 8 -> 5 -> 3 -> 1 cards
    await p1.click('[data-testid="settings-accordion-toggle"]');
    await p1.click('button:text-is("Fixed")');
    await p1.locator('select').first().selectOption('8'); // 8 Cards
    await p1.locator('select').nth(1).selectOption('2'); // 2 Rounds

    // Join as p2
    await p2.fill('#player-name', 'Aarav');
    await p2.fill('input[aria-label="Room Code"]', roomCode);
    await p2.click('button:has-text("Join")');

    await p1.waitForSelector('text=2/6');
    await p1.click('button:has-text("Start Game")');

    // Wait for both players to enter the game table
    await p1.waitForSelector('[data-testid="player-hand"]');
    await p2.waitForSelector('[data-testid="player-hand"]');
    assert.equal(await p1.locator('[aria-label*="mute" i]').count(), 0, 'Mute button still present');

    // Complete bidding (first bidder bids 0, second bidder bids 0)
    for (let i = 0; i < 2; i++) {
      await Promise.race([
        p1.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 5000 }),
        p2.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 5000 }),
      ]);
      const p1Bidding = await p1.locator('text=Select Expected number of hands').isVisible();
      const activeBidder = p1Bidding ? p1 : p2;
      await activeBidder.locator('button:text-is("0")').click();
      await activeBidder.locator('text=Select Expected number of hands').waitFor({ state: 'hidden', timeout: 5000 });
    }

    const results = [];

    for (let currentCount = 8; currentCount >= 1; currentCount--) {
      if (TARGET_CARD_COUNTS.includes(currentCount)) {
        const p1Turn = await p1.locator('text=YOUR TURN').isVisible();
        const activePage = p1Turn ? p1 : p2;
        const waitingPage = p1Turn ? p2 : p1;

        for (const vp of VIEWPORTS) {
          await activePage.setViewportSize({ width: vp.width, height: vp.height });
          const raisedMetric = await measureHandAndAssert(activePage, vp, currentCount, true);
          results.push(raisedMetric);

          if (currentCount === 8) {
            await activePage.screenshot({
              path: path.join(SCREENSHOT_DIR, `hand-8-raised-${vp.name}.png`),
            });
          }

          await waitingPage.setViewportSize({ width: vp.width, height: vp.height });
          const tuckedMetric = await measureHandAndAssert(waitingPage, vp, currentCount, false);
          results.push(tuckedMetric);

          if (currentCount === 8 && vp.name === '844x390') {
            await waitingPage.screenshot({
              path: path.join(SCREENSHOT_DIR, `hand-8-tucked-${vp.name}.png`),
            });
          }
        }
      }

      // Play one trick (if not last card, or play last card to finish)
      if (currentCount > 1) {
        for (let turn = 0; turn < 2; turn++) {
          const p1Turn = await p1.locator('text=YOUR TURN').isVisible();
          const activePage = p1Turn ? p1 : p2;
          await activePage.setViewportSize({ width: 1366, height: 768 });
          const cardBtn = activePage
            .locator('[data-hand-card="true"] button:not([disabled])')
            .first();
          await cardBtn.click(); // first tap selects
          await cardBtn.click(); // second tap plays
          await activePage.waitForTimeout(200);
        }
        // Wait for 1.6s trick_end pause to advance to next trick
        await p1.waitForTimeout(1850);
      }
    }

    console.log('PLAYWRIGHT_LAYOUT_RESULTS_JSON:' + JSON.stringify(results, null, 2));
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
