import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const ROOT_DIR = path.resolve(import.meta.dirname, '../../..');
const SERVER_ENTRY = path.resolve(ROOT_DIR, 'apps/server/dist/index.js');
const SCREENSHOT_DIR = path.resolve(
  'C:/Users/Dell/.gemini/antigravity/brain/4ab7e3e0-c6d8-4eed-9127-0a8f5bc7c379/scratch/chat-screenshots'
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640, landscape: false },
  { name: '390x844', width: 390, height: 844, landscape: false },
  { name: '844x390', width: 844, height: 390, landscape: true },
  { name: '1366x768', width: 1366, height: 768, landscape: true },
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

function rectsOverlap(a, b) {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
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

    await p1.goto(baseUrl);
    await p2.goto(baseUrl);

    await p1.fill('#player-name', 'Meet');
    await p1.click('button:has-text("Create Private Room")');
    await p1.waitForSelector('text=Private Room Code');
    const roomCode = (await p1.locator('span.font-mono').first().innerText()).trim();

    await p2.fill('#player-name', 'Aarav');
    await p2.fill('input[aria-label="Room Code"]', roomCode);
    await p2.click('button:has-text("Join")');
    await p1.waitForSelector('text=Players (2/6)');

    await p1.locator('select').nth(2).selectOption('fixed');
    await p1.locator('select').nth(3).selectOption('5');
    await p1.click('button:has-text("Start Game")');

    await p1.waitForSelector('[data-testid="player-hand"]');
    await p2.waitForSelector('[data-testid="player-hand"]');

    // Finish bidding
    for (let i = 0; i < 2; i++) {
      await Promise.race([
        p1.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 5000 }),
        p2.locator('text=Select Expected number of hands').waitFor({ state: 'visible', timeout: 5000 }),
      ]);
      const p1B = await p1.locator('text=Select Expected number of hands').isVisible();
      const b = p1B ? p1 : p2;
      await b.locator('button:text-is("0")').click();
      await b.locator('text=Select Expected number of hands').waitFor({ state: 'hidden', timeout: 5000 });
    }

    const p1Turn = await p1.locator('text=YOUR TURN').isVisible();
    const active = p1Turn ? p1 : p2;
    const other = p1Turn ? p2 : p1;

    // 1. Verify NO quick emoji reaction bar exists anywhere
    assert.equal(await active.locator('button[title^="React "]').count(), 0);
    assert.equal(await active.locator('text=👏').count(), 0);

    // 2. Verify YOUR TURN pill is horizontally centered above hand
    const turnCenterCheck = await active.evaluate(() => {
      const pill = document.querySelector('[data-testid="your-turn-pill"]');
      const r = pill.getBoundingClientRect();
      const center = (r.left + r.right) / 2;
      return { delta: Math.abs(center - window.innerWidth / 2), top: r.top, bottom: r.bottom };
    });
    assert.ok(
      turnCenterCheck.delta <= 2,
      `YOUR TURN pill off-center by ${turnCenterCheck.delta}px`
    );

    // 3. Other player opens chat, sends message with keyboard emoji while active's popup is closed
    await other.click('button[aria-label="Open chat"]');
    await other.waitForSelector('[data-testid="chat-popup"]');
    const otherInputFocused = await other.evaluate(
      () => document.activeElement?.tagName === 'INPUT'
    );
    assert.equal(otherInputFocused, true, 'Chat input should auto-focus on open');
    await other.fill('[data-testid="chat-popup"] input', 'Nice lead! 👏');
    await other.press('[data-testid="chat-popup"] input', 'Enter');

    // Verify active sees unread badge "1" AND avatar speech bubble while popup is closed
    await active.waitForSelector('button[aria-label="Open chat"] span:text-is("1")');
    await active.waitForSelector('[role="status"]:has-text("Nice lead! 👏")');
    await active.screenshot({ path: path.join(SCREENSHOT_DIR, 'closed-with-bubble-390x844.png') });

    // 4. Active opens chat popup -> check size, position, non-overlap across all 4 viewports
    await active.click('button[aria-label="Open chat"]');
    await active.waitForSelector('[data-testid="chat-popup"]');
    assert.equal(
      await active.locator('button[aria-label="Open chat"] span').count(),
      0,
      'Unread count should clear on open'
    );

    for (const vp of VIEWPORTS) {
      await active.setViewportSize({ width: vp.width, height: vp.height });
      await active.waitForTimeout(150);

      const layout = await active.evaluate(() => {
        const popup = document.querySelector('[data-testid="chat-popup"]');
        const hand = document.querySelector('[data-testid="player-hand"]');
        const trump = Array.from(
          document.querySelectorAll('[data-testid="round-trump-badge"]')
        ).find((el) => el.getBoundingClientRect().width > 0);
        const turnPill = document.querySelector('[data-testid="your-turn-pill"]');
        const input = popup.querySelector('input');
        const pr = popup.getBoundingClientRect();
        const hr = hand.getBoundingClientRect();
        const tr = trump?.getBoundingClientRect() ?? null;
        const yr = turnPill?.getBoundingClientRect() ?? null;
        return {
          popup: { left: pr.left, right: pr.right, top: pr.top, bottom: pr.bottom, width: pr.width, height: pr.height },
          hand: { left: hr.left, right: hr.right, top: hr.top, bottom: hr.bottom },
          trump: tr ? { left: tr.left, right: tr.right, top: tr.top, bottom: tr.bottom } : null,
          turn: yr ? { left: yr.left, right: yr.right, top: yr.top, bottom: yr.bottom } : null,
          inputFontSize: parseFloat(getComputedStyle(input).fontSize),
          vw: window.innerWidth,
          vh: window.innerHeight,
        };
      });

      assert.ok(layout.inputFontSize >= 16, `Input font-size < 16px: ${layout.inputFontSize}`);
      const maxAllowedH = vp.landscape ? vp.height * 0.56 : vp.height * 0.42;
      assert.ok(
        layout.popup.height <= maxAllowedH + 2,
        `Popup too tall at ${vp.name}: ${layout.popup.height} > ${maxAllowedH}`
      );
      assert.ok(
        !rectsOverlap(layout.popup, layout.hand),
        `Popup overlaps hand at ${vp.name}: ${JSON.stringify(layout)}`
      );
      if (layout.turn) {
        assert.ok(
          !rectsOverlap(layout.popup, layout.turn),
          `Popup overlaps YOUR TURN at ${vp.name}`
        );
      }
      if (layout.trump) {
        assert.ok(
          !rectsOverlap(layout.popup, layout.trump),
          `Popup overlaps TRUMP pill at ${vp.name}`
        );
      }

      await active.screenshot({ path: path.join(SCREENSHOT_DIR, `open-${vp.name}.png`) });
    }

    // 5. Simulate soft keyboard open on phone (390x844 -> visualViewport height 430px)
    await active.setViewportSize({ width: 390, height: 844 });
    await active.evaluate(() => {
      const listeners = [];
      const origAdd = window.visualViewport.addEventListener.bind(window.visualViewport);
      Object.defineProperty(window, 'visualViewport', {
        configurable: true,
        value: {
          height: 430,
          width: 390,
          offsetTop: 0,
          offsetLeft: 0,
          scale: 1,
          addEventListener: (ev, cb) => listeners.push({ ev, cb }),
          removeEventListener: () => {},
        },
      });
      window.dispatchEvent(new Event('resize'));
    });
    await active.waitForTimeout(120);
    const kbRect = await active.evaluate(() => {
      const r = document.querySelector('[data-testid="chat-popup"]').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, height: r.height };
    });
    assert.ok(
      kbRect.bottom <= 430,
      `Popup hidden under keyboard (bottom=${kbRect.bottom}, vvHeight=430)`
    );

    // Send message with Enter, verify focus stays on input and popup stays open
    await active.fill('[data-testid="chat-popup"] input', 'Got it!');
    await active.press('[data-testid="chat-popup"] input', 'Enter');
    await active.waitForSelector('[data-testid="chat-messages"] :text("Got it!")');
    assert.equal(await active.locator('[data-testid="chat-popup"]').isVisible(), true);
    const stillFocused = await active.evaluate(
      () => document.activeElement?.tagName === 'INPUT'
    );
    assert.equal(stillFocused, true, 'Input lost focus after sending (would close mobile keyboard)');
    await active.screenshot({ path: path.join(SCREENSHOT_DIR, 'keyboard-open-390x844.png') });

    // 6. Tap outside closes popup and does NOT select a card
    await active.mouse.click(20, 420);
    await active.locator('[data-testid="chat-popup"]').waitFor({ state: 'hidden' });
    assert.equal(await active.locator('[data-selected="true"]').count(), 0);

    // 7. Escape key closes popup
    await active.click('button[aria-label="Open chat"]');
    await active.waitForSelector('[data-testid="chat-popup"]');
    await active.keyboard.press('Escape');
    await active.locator('[data-testid="chat-popup"]').waitFor({ state: 'hidden' });

    // 8. Android Back button (history.back() / popstate) closes popup without leaving game
    await active.click('button[aria-label="Open chat"]');
    await active.waitForSelector('[data-testid="chat-popup"]');
    await active.goBack();
    await active.locator('[data-testid="chat-popup"]').waitFor({ state: 'hidden' });
    assert.equal(await active.locator('[data-testid="player-hand"]').isVisible(), true);

    console.log('CHAT_VERIFY_OK');
  } finally {
    if (browser) await browser.close();
    serverProc.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
