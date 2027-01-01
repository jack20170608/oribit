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
  test('display density resizes navigation and reading together and survives reload', async ({ page }) => {
    await page.goto('/#settings');
    await waitForShell(page);
    const picker = page.getByRole('tablist', { name: '显示密度' });
    const nav = page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '个人笔记' });
    const select = async (name) => {
      const saved = page.waitForResponse((r) => r.url().endsWith('/api/settings') && r.request().method() === 'PUT');
      await picker.getByRole('tab', { name }).click();
      expect((await saved).ok()).toBe(true);
      await expect(picker.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
    };
    await expect(picker.getByRole('tab', { name: '舒适' })).toHaveAttribute('aria-selected', 'true');
    await expect(nav).toHaveCSS('font-size', '16px');
    await expect(nav).toHaveCSS('height', '40px');
    try {
      await select('紧凑');
      await expect(nav).toHaveCSS('font-size', '14px');
      await expect(nav).toHaveCSS('height', '36px');
      await select('标准');
      await page.reload();
      await expect(picker.getByRole('tab', { name: '标准' })).toHaveAttribute('aria-selected', 'true');
      await expect(nav).toHaveCSS('font-size', '15px');
      await select('舒适');
      await page.goto('/#focus');
      await page.locator('.resume-row').first().click();
      await page.getByRole('tab', { name: '分屏' }).click();
      const editor = page.locator('.cm-content').first();
      const preview = page.locator('.md-preview').first();
      await expect(editor).toHaveCSS('font-size', '17px');
      await expect(preview).toHaveCSS('font-size', '17px');
      await expect(editor).toHaveCSS('line-height', await preview.evaluate((el) => getComputedStyle(el).lineHeight));
    } finally {
      await page.request.put('/api/settings', { data: { config: { density: 'comfortable' } } });
    }
  });

  test('focus queue, quick entry, grouped navigation and searchable commands', async ({ page }) => {
    const title = `Later ${Date.now()}`;
    await page.request.post('/api/tasks', { data: { title: 'Current task', status: 'in_progress' } });
    await page.goto('/#focus');
    await waitForShell(page);
    await page.getByRole('textbox', { name: '快速添加待办' }).fill(title);
    await page.getByRole('button', { name: '添加', exact: true }).click();
    await expect(page.getByRole('textbox', { name: '快速添加待办' })).toHaveValue('');
    await expect(page.getByText(title, { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '其他未完成' }).click();
    await expect(page.getByText(title, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '更多工具' }).click();
    await page.getByRole('button', { name: '知识图谱' }).click();
    await expect(page.locator('header.orbit-topbar')).toHaveAttribute('data-active-view', 'graph');
    await page.keyboard.press('Control+K');
    await page.getByRole('combobox', { name: '搜索或跳转' }).fill('前往 个人笔记');
    await page.getByRole('option', { name: /前往 个人笔记/ }).click();
    await expect(page.locator('header.orbit-topbar')).toHaveAttribute('data-active-view', 'notes');
  });

  test('stale editor switches to a private copy without overwriting the external edit', async ({ page }) => {
    const title = `Stale ${Date.now()}`;
    const response = await page.request.post('/api/notes', { data: { title, content: 'before' } });
    const { note } = await response.json();
    await page.goto('/#focus');
    await waitForShell(page);
    await page.locator('.resume-row').filter({ hasText: title }).click();
    const editor = page.locator('.cm-content').first();
    await expect(editor).toContainText('before');
    const url = `/api/notes/${note.id}`;
    await page.route(`**${url}`, async (route) => {
      if (route.request().method() === 'PUT') {
        await page.request.put(url, { data: { content: 'external' } });
      }
      await route.continue();
    });
    await editor.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('mine');
    await page.keyboard.press('Control+S');
    await expect(page.getByLabel('笔记标题')).toHaveValue(`冲突副本 · ${title}`);
    await expect(editor).toContainText('mine');
    expect((await (await page.request.get(url)).json()).content).toBe('external');
  });

  test('narrow editor keeps the toolbar compact and the format menu on screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/#focus');
    await waitForShell(page);
    await page.locator('.resume-row').first().click();
    const toolbar = page.locator('.editor-tools');
    await expect(toolbar).toBeVisible();
    expect((await toolbar.boundingBox()).height).toBeLessThan(90);
    await toolbar.getByRole('button', { name: '文本格式' }).click();
    const heading = toolbar.getByRole('button', { name: '一级标题' });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(heading).toBeHidden();
  });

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
    // Notes rail quick-add creates a draft note and opens it in the studio.
    await page.locator('.orbit-notes-rail').getByRole('button', { name: '新建笔记', exact: true }).click();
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

  test('7. bookmarklet install dialog and /clip 480x600 quick clipper flow', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/#bookmarks');
    await waitForShell(page);

    // Resizable group rail and pinned shortcut are present
    await expect(page.getByRole('separator', { name: /拖拽调整书签分组栏宽度/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /常用置顶/ }).first()).toBeVisible();

    // Open Bookmarklet dialog from the primary header action
    await page.getByRole('button', { name: '一键收藏' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const dragLink = dialog.locator('a[draggable="true"]');
    await expect(dragLink).toBeVisible();
    await expect(dragLink).toHaveAttribute('href', /^javascript:\(function\(\)\{.*\/clip\?url=/);
    expect(consoleErrors.filter((t) => /javascript:/i.test(t))).toHaveLength(0);
    await page.keyboard.press('Escape');

    // Create a group for /clip multi-group testing via API
    const groupId = await page.evaluate(async () => {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'E2E Clipper Group' }),
      });
      const json = await res.json();
      return json?.group?.id || '';
    });
    expect(groupId).toBeTruthy();

    // Open /clip in exact 480×600 micro-popup dimensions
    await page.setViewportSize({ width: 480, height: 600 });
    const clipUrl = 'https://clip-e2e.example.com/guide';
    const clipTitle = 'E2E Clipped Guide';
    const clipNote = 'Excerpt captured from browser selection';
    await page.goto(
      `/clip?url=${encodeURIComponent(clipUrl)}&title=${encodeURIComponent(clipTitle)}&note=${encodeURIComponent(clipNote)}`,
    );

    await expect(page.getByLabel('网址（URL）', { exact: true })).toHaveValue(clipUrl);
    await expect(page.getByLabel('标题', { exact: true })).toHaveValue(clipTitle);
    await expect(page.getByLabel('摘录 / 备注（可选）', { exact: true })).toHaveValue(clipNote);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    await page.getByLabel('全局标签（逗号分隔）').fill('clipper, e2e');
    await page.getByRole('button', { name: '常用置顶' }).click();
    await page.getByRole('button', { name: 'E2E Clipper Group' }).click();

    await page.keyboard.press('Control+Enter');
    await expect(page.getByText('已成功收藏到 Orbit!')).toBeVisible({ timeout: 10_000 });

    // Re-opening /clip with the same URL triggers 200ms live duplicate warning with group path
    await page.goto(`/clip?url=${encodeURIComponent(clipUrl)}&title=${encodeURIComponent('Duplicate Check')}`);
    const alert = page.getByRole('alert').filter({ hasText: '该网址已在你的书签库中' });
    await expect(alert).toBeVisible({ timeout: 10_000 });
    await expect(alert).toContainText('E2E Clipped Guide');
    await expect(alert).toContainText('E2E Clipper Group');

    // Verify pinned bookmark appears under 常用置顶 in Bookmarks view
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto('/#bookmarks');
    await waitForShell(page);
    await page.getByRole('button', { name: /常用置顶/ }).first().click();
    await expect(page.getByText(clipTitle)).toBeVisible({ timeout: 10_000 });
  });
});
