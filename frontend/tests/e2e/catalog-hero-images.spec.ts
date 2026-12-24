import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test.use({
  screenshot: 'off',
  video: 'off',
  launchOptions: { executablePath: process.env.ZENTRIC_E2E_CHROMIUM_PATH },
});

const imageBody = readFileSync(
  new URL(
    '../../public/brandkit/boards/07-image-direction-atmosphere.jpg',
    import.meta.url,
  ),
);

test('measures initial hero image traffic with a fixed local response', async ({
  browser,
}) => {
  const apiBase = process.env.E2E_API_BASE_URL ?? 'http://localhost:15433';
  const response = await fetch(`${apiBase}/api/Catalog/products/paged?page=1&size=6`);
  expect(response.ok).toBe(true);
  const paged = (await response.json()) as { items: Array<{ imageUrl: string }> };
  expect(paged.items).toHaveLength(6);
  const heroBody = JSON.stringify(paged.items);
  const fixtureHash = createHash('sha256').update(heroBody).digest('hex');
  const runs: Array<{
    mainImageMs: number;
    imageBytes: number;
    imageRequests: number;
    lcpMs: number;
    imagesInHero: number;
  }> = [];

  for (let pass = 0; pass < 3; pass++) {
    const context = await browser.newContext({
      baseURL: 'http://localhost:15434',
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    });
    try {
      await context.addInitScript(() => {
        const measuredWindow = window as Window & { __heroLcp?: number };
        new PerformanceObserver((list) => {
          measuredWindow.__heroLcp = list.getEntries().at(-1)?.startTime ?? 0;
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      await context.route('**/api/Catalog/products/hero**', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: heroBody }),
      );
      await context.route('**/api/Catalog/products/paged**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ...paged, items: [], totalItems: 0, totalPages: 1 }),
        }),
      );
      await context.route('https://images.unsplash.com/**', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'image/jpeg',
          headers: { 'cache-control': 'no-store' },
          body: imageBody,
        }),
      );

      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      let imageRequests = 0;
      page.on('request', (request) => {
        if (request.url().startsWith('https://images.unsplash.com/')) imageRequests++;
      });
      await page.goto('/buyer', { waitUntil: 'domcontentloaded' });
      const mainImage = page.locator('#destacados a img').first();
      await expect
        .poll(() => mainImage.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      const mainImageMs = await page.evaluate(() => performance.now());
      await page.waitForTimeout(500);
      const lcpMs = await page.evaluate(
        () => (window as Window & { __heroLcp?: number }).__heroLcp ?? 0,
      );
      runs.push({
        mainImageMs: Math.round(mainImageMs),
        imageBytes: imageRequests * imageBody.byteLength,
        imageRequests,
        lcpMs: Math.round(lcpMs),
        imagesInHero: await page.locator('#destacados img').count(),
      });
    } finally {
      await context.close();
    }
  }

  console.info(JSON.stringify({ fixtureHash, imageSize: imageBody.byteLength, runs }));
});

test('loads the lead photo first and activates distant cards on gesture, focus, and resize', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: imageBody }),
  );
  await page.goto('/buyer');

  const cards = page.locator('#destacados a[href*="/buyer/catalog/"]');
  await expect(cards).toHaveCount(5);
  await expect(cards.first().locator('img')).toHaveAttribute('fetchpriority', 'high');
  await expect(cards.nth(3).locator('img')).toHaveCount(0);
  await expect(cards.nth(3).getByText('Sin imagen')).toHaveCount(0);

  const rail = page.locator('#destacados .snap-x');
  await rail.hover();
  await page.mouse.wheel(260, 0);
  await expect
    .poll(() => rail.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);
  await expect(cards.nth(2).locator('img')).toHaveCount(1);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);

  await cards.first().focus();
  for (let step = 0; step < 4; step++) await page.keyboard.press('Tab');
  await expect(cards.last()).toBeFocused();
  await expect(cards.last().locator('img')).toHaveCount(1);
});

test('reveals the remaining cards when the mobile rail becomes a desktop grid', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/jpeg', body: imageBody }),
  );
  await page.goto('/buyer');
  const cards = page.locator('#destacados a[href*="/buyer/catalog/"]');
  await expect(cards).toHaveCount(5);
  await expect(cards.nth(3).locator('img')).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('#destacados img')).toHaveCount(5);
});

test('loads secondary photos without IntersectionObserver and retains image errors', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'IntersectionObserver', { value: undefined });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto('/buyer');
  const cards = page.locator('#destacados a[href*="/buyer/catalog/"]');
  await expect(cards).toHaveCount(5);
  await expect(cards.last().getByText('Sin imagen')).toBeVisible();
});
