import { expect, test } from '@playwright/test';

test.use({
  screenshot: 'off',
  video: 'off',
  launchOptions: {
    executablePath: process.env.ZENTRIC_E2E_CHROMIUM_PATH,
  },
});

test('buyer routes contain category gestures and keyboard focus at mobile widths', async ({
  page,
}) => {
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of ['/buyer', '/buyer/catalog']) {
      await page.goto(path);
      const categories = page.getByRole('region', { name: 'Explorar por Categorías' });
      const buttons = categories.getByRole('button', { name: /Filtrar por categoría/i });
      await expect(buttons.first()).toBeVisible();

      const rail = categories.locator('> div').last();
      const railWidth = await rail.evaluate((element) => ({
        client: element.clientWidth,
        scroll: element.scrollWidth,
      }));
      expect(railWidth.scroll).toBeGreaterThan(railWidth.client);

      await rail.hover();
      await page.mouse.wheel(240, 0);
      await expect
        .poll(() => rail.evaluate((element) => element.scrollLeft))
        .toBeGreaterThan(0);
      await expect.poll(() => page.evaluate(() => window.scrollX)).toBe(0);

      await buttons.last().focus();
      await expect(buttons.last()).toBeFocused();
      const documentWidth = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      expect(documentWidth.scroll).toBeLessThanOrEqual(documentWidth.client);
    }
  }
});

test('loading and desktop color schemes retain the document width', async ({ page }) => {
  let releaseCategories: (() => void) | undefined;
  const categoriesReady = new Promise<void>((resolve) => {
    releaseCategories = resolve;
  });
  await page.route('**/api/Catalog/categories', async (route) => {
    await categoriesReady;
    await route.continue();
  });

  try {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/buyer', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('category-circle-skeleton').first()).toBeVisible();
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const documentWidth = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      expect(documentWidth.scroll).toBeLessThanOrEqual(documentWidth.client);
    }
  } finally {
    releaseCategories?.();
  }

  await page.unrouteAll({ behavior: 'wait' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/buyer/catalog');
  await expect(
    page
      .getByRole('region', { name: 'Explorar por Categorías' })
      .getByRole('button')
      .first(),
  ).toBeVisible();
  for (const dark of [false, true]) {
    if (dark) {
      await page.getByRole('button', { name: 'Cambiar a modo oscuro' }).click();
    }
    await expect(page.locator('html')).toHaveClass(dark ? /\bdark\b/ : /^(?!.*\bdark\b)/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(
      await page.evaluate(() => document.documentElement.clientWidth),
    );
  }
});
