import { test, expect } from '@playwright/test';

/**
 * Orbit smoke suite — 4 groups:
 *  1. zero page errors + hash navigation
 *  2. note creation & persistence
 *  3. delete-folder confirmation dialog
 *  4. digital garden privacy
 */

async function waitForShell(page) {
  await expect(page.locator('header.orbit-topbar')).toBeVisible({ timeout: 20_000 });
}

test.describe('Orbit smoke', () => {
  test('1. loads with zero page errors and hash navigation works', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/#focus');
    await waitForShell(page);
    const topbar = page.locator('header.orbit-topbar');
    await expect(topbar).toHaveAttribute('data-active-view', 'focus');
    await expect(topbar).toContainText('今日执行台');

    const views = ['notes', 'tasks', 'bookmarks', 'stickies', 'graph', 'contacts', 'assets', 'insights', 'settings'];
    for (const hash of views) {
      await page.evaluate((h) => {
        window.location.hash = `#${h}`;
      }, hash);
      await expect(topbar).toHaveAttribute('data-active-view', hash, { timeout: 10_000 });
    }
    expect(errors).toEqual([]);

    // direct deep link (fresh load) must restore the requested view
    await page.goto('/#tasks');
    await waitForShell(page);
    await expect(page.locator('header.orbit-topbar')).toHaveAttribute('data-active-view', 'tasks');
  });

  test('2. creates a note through the UI, autosaves and survives reload', async ({ page }) => {
    await page.goto('/#notes');
    await waitForShell(page);
    const title = `E2E Persisted ${Date.now()}`;
    // Top bar quick-add: “笔记” creates a draft note and opens it in the studio.
    await page.locator('header.orbit-topbar').getByRole('button', { name: '笔记', exact: true }).click();
    const titleInput = page.locator('input[aria-label="笔记标题"]').first();
    await expect(titleInput).toBeVisible({ timeout: 15_000 });
    await titleInput.fill(title);
    await expect(page.locator('.cm-content').first()).toBeVisible({ timeout: 10_000 });
    await page.locator('.cm-content').first().click();
    await page.keyboard.type('Persisted body written by Playwright.');
    // autosave (600ms in the E2E config) persists through the API
    await expect
      .poll(
        async () =>
          page.evaluate(async (wanted) => {
            const res = await fetch('/api/workbench?full=1');
            const data = await res.json();
            return data.notes.find((n) => n.title === wanted) || null;
          }, title),
        { timeout: 15_000 },
      )
      .toBeTruthy();
    await expect(page.locator('text=已同步').first()).toBeVisible({ timeout: 12_000 });
    await page.waitForTimeout(500);

    await page.reload();
    await waitForShell(page);
    await expect(page.locator('input[aria-label="笔记标题"]').first()).toHaveValue(title, { timeout: 15_000 });
    await expect(page.locator('.cm-content').first()).toContainText('Persisted body written by Playwright.');
  });

  test('3. delete-folder confirmation dialog opens centred and can be cancelled', async ({ page }) => {
    await page.goto('/#notes');
    await waitForShell(page);
    const rail = page.locator('.orbit-notes-rail');
    const folderLabel = rail.getByText('E2E Folder', { exact: true }).first();
    await expect(folderLabel).toBeVisible({ timeout: 10_000 });
    await folderLabel.click({ button: 'right' });
    await page.getByRole('button', { name: '删除目录', exact: true }).click();
    const dialog = page.getByRole('alertdialog', { name: '删除目录' });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    const viewport = page.viewportSize();
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(4);
    expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(4);
    await page.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toBeHidden();
    // folder still exists
    await folderLabel.waitFor({ state: 'visible' });
  });

  test('4. digital garden never exposes private notes, tasks or contacts', async ({ page }) => {
    await page.goto('/showcase');
    await expect(page.getByText('Orbit Garden').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('E2E Public Note').first()).toBeVisible({ timeout: 10_000 });
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('This must never leak');
    expect(bodyText).not.toContain('E2E Task');
    expect(bodyText).not.toContain('E2E Contact');

    // the API itself enforces the filter as well
    const apiText = await page.evaluate(async () => {
      const res = await fetch('/api/showcase');
      return res.text();
    });
    expect(apiText).toContain('E2E Public Note');
    expect(apiText).not.toContain('This must never leak');
    expect(apiText).not.toContain('E2E Task');
    expect(apiText).not.toContain('E2E Contact');
  });

  test('5. command palette searches across modules and opens a note', async ({ page }) => {
    await page.goto('/#focus');
    await waitForShell(page);
    await page.keyboard.press('Control+K');
    const palette = page.getByRole('dialog', { name: '全局命令面板' });
    await expect(palette).toBeVisible();
    await page.keyboard.type('E2E Public');
    await expect(palette.getByRole('option').first()).toBeVisible({ timeout: 10_000 });
    await palette.getByRole('option').first().click();
    await expect(page.locator('header.orbit-topbar')).toHaveAttribute('data-active-view', 'notes');
    await expect(page.locator('input[aria-label="笔记标题"]').first()).toHaveValue('E2E Public Note', { timeout: 15_000 });
  });

  test('6. notes studio: collapsed tree, 6×6 table picker insert and silent theme switch', async ({ page }) => {
    await page.goto('/#notes');
    await waitForShell(page);
    const rail = page.locator('.orbit-notes-rail');
    await expect(rail).toBeVisible();
    // Default state: every folder is collapsed, so nested notes are not rendered.
    await expect(rail.getByText('E2E Public Note', { exact: true })).toHaveCount(0);
    const folderLabel = rail.getByText('E2E Folder', { exact: true }).first();
    await expect(folderLabel).toBeVisible();
    await folderLabel.dblclick();
    const noteLabel = rail.getByText('E2E Public Note', { exact: true }).first();
    await expect(noteLabel).toBeVisible({ timeout: 10_000 });
    await noteLabel.click();
    await expect(page.locator('input[aria-label="笔记标题"]').first()).toHaveValue('E2E Public Note', { timeout: 15_000 });

    // 6×6 table picker inserts a 3×4 GFM table at the cursor.
    await page.getByRole('button', { name: '插入 GFM 表格（6×6 网格）' }).click();
    const grid = page.getByRole('grid', { name: '表格大小选择器' });
    await expect(grid).toBeVisible();
    await expect(grid.getByRole('button')).toHaveCount(36);
    await grid.getByRole('button', { name: '插入 3 行 4 列表格' }).click();
    await expect(page.locator('.cm-content').first()).toContainText('列 1');
    await expect(page.locator('.cm-content').first()).toContainText('| --- |');
    await page.waitForTimeout(900);

    // Silent theme switching: HTML data-theme changes, no success toast for theming.
    await page.locator('header.orbit-topbar').getByRole('button', { name: '切换主题' }).click();
    await page.getByRole('menuitemradio', { name: 'Linear Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'linear-light');
    await expect(page.locator('text=主题已切换')).toHaveCount(0);
    await page.waitForTimeout(300);
    await page.locator('header.orbit-topbar').getByRole('button', { name: '切换主题' }).click();
    await page.getByRole('menuitemradio', { name: 'Linear Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'linear-dark');
  });
});
