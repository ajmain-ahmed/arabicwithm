import { test, expect } from '@playwright/test';
for (const role of ['free', 'admin'])
    for (const width of [320, 390, 1440])
        test(`reader settings and chapter boundaries ${role} ${width}`, async ({ page, context, request }) => {
            await request.post('https://localhost:4347/fixture/reader-pagination', { data: { blocks: 40 } });
            const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
            const id = role === 'admin' ? '44444444-4444-4444-8444-444444444444' : '11111111-1111-4111-8111-111111111111', expires = Math.floor(Date.now() / 1000) + 3600;
            const user = { id, aud: 'authenticated', role: 'authenticated', email: 'premium@fixture.example', app_metadata: { provider: 'email' }, user_metadata: {} };
            const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`;
            await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }]);
            await page.setViewportSize({ width, height: 900 });
            await page.goto('/books/test-book/chapter-1?lang=ar');
            await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated', 'true');
            await page.getByRole('button', { name: 'Settings', exact: true }).click();
            const dialog = page.getByRole('dialog');
            await expect(dialog).toBeVisible();
            await page.screenshot({ path: `artifacts/reader-improvements/after-${test.info().project.name}-${width}.png` });
            const sentence = 'أَبْجَد';
            const cards = await dialog.locator('[data-reader-font]').evaluateAll(elements => elements.map(element => {
                const bounds = element.getBoundingClientRect();
                return {top: bounds.top, width: bounds.width, overflow: element.scrollWidth > element.clientWidth};
            }));
            expect(cards).toHaveLength(3);
            expect(Math.max(...cards.map(card => card.top)) - Math.min(...cards.map(card => card.top))).toBeLessThan(1);
            expect(Math.max(...cards.map(card => card.width)) - Math.min(...cards.map(card => card.width))).toBeLessThan(1);
            expect(cards.every(card => !card.overflow)).toBe(true);
            await expect(dialog.locator('[data-reader-view-settings]').getByRole('button', {name: 'English', exact: true})).toBeVisible();
            expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
            const families = ['AWM Naskh', 'AWM Arabic Sans', 'AWM Amiri'];
            for (const [index, font] of ['naskh', 'sans', 'amiri'].entries()) {
                const preview = dialog.locator(`[data-font-preview="${font}"]`);
                await expect(preview).toHaveText(sentence);
                expect(await preview.evaluate(el => getComputedStyle(el).fontFamily)).toContain(families[index]);
                expect(await page.evaluate(async ({ family, sentence }) => (await document.fonts.load(`24px "${family}"`, sentence)).length, { family: families[index], sentence })).toBeGreaterThan(0);
                await dialog.locator(`[data-reader-font="${font}"]`).click();
                await expect(dialog.locator(`[data-reader-font="${font}"]`)).toHaveAttribute('aria-pressed', 'true');
                expect(await page.locator('#reader-content [lang="ar"]').first().evaluate(el => getComputedStyle(el).fontFamily)).toContain(families[index]);
            }
            await page.keyboard.press('Escape');
            for (const mode of ['Line by line', 'Book view']) {
                await page.getByRole('button', { name: 'Settings', exact: true }).click();
                await dialog.getByRole('button', { name: mode, exact: true }).click();
                await page.keyboard.press('Escape');
                const nav = page.getByRole('navigation', { name: 'Chapter pages', exact: true });
                const chooseChapter = async (slug: string) => {
                    await page.getByRole('button', { name: 'Chapters', exact: true }).click();
                    await page.locator(`#reader-chapters-list a[href*="/${slug}?"]`).click();
                };
                await expect(nav.getByRole('button', { name: 'Previous Page', exact: true })).toBeDisabled();
                while (await nav.getByRole('button', { name: 'Next Page', exact: true }).count())
                    await nav.getByRole('button', { name: 'Next Page', exact: true }).click();
                await expect(nav.getByRole('link', { name: 'Next Chapter', exact: true })).toHaveCount(0);
                await chooseChapter('chapter-3');
                await expect(page).toHaveURL(/chapter-3\?lang=ar(?:&block=0)?$/);
                await page.getByRole('button', { name: 'Settings', exact: true }).click();
                await expect(dialog.locator('.MuiCollapse-root')).toHaveCount(0);
                if (width === 390 && role === 'free' && mode === 'Line by line' && test.info().project.name === 'chrome') {
                    await page.screenshot({ path: 'artifacts/reader-improvements/after-no-audio-390.png' });
                }
                await page.keyboard.press('Escape');
                await expect(nav.getByRole('link', { name: 'Previous Chapter', exact: true })).toHaveCount(0);
                while (await nav.getByRole('button', { name: 'Next Page', exact: true }).count())
                    await nav.getByRole('button', { name: 'Next Page', exact: true }).click();
                await chooseChapter('chapter-6');
                await expect(page).toHaveURL(/chapter-6\?lang=ar(?:&block=0)?$/);
                await expect(nav).toContainText('Page 1 of');
                await expect(nav.getByRole('link', { name: 'Previous Chapter', exact: true })).toHaveCount(0);
                expect(await page.evaluate(() => localStorage.getItem('awm-book-reader-font'))).toBe('amiri');
                while (await nav.getByRole('button', { name: 'Next Page', exact: true }).count())
                    await nav.getByRole('button', { name: 'Next Page', exact: true }).click();
                await expect(nav.getByRole('link', { name: 'Next Chapter', exact: true })).toHaveCount(0);
                await page.goto('/books/test-book/chapter-3?lang=ar');
                await chooseChapter('chapter-1');
                await expect(page).toHaveURL(/chapter-1\?lang=ar(?:&block=0)?$/);
                await expect(nav).toContainText('Page 1 of');
            }
            await page.reload();
            await expect(page.locator('html')).toHaveAttribute('data-awm-hydrated', 'true');
            await page.getByRole('button', { name: 'Settings', exact: true }).click();
            await expect(dialog.locator('[data-reader-font="amiri"]')).toHaveAttribute('aria-pressed', 'true');
        });

for (const width of [390, 1440])
    test(`chapter picker and unified settings tabs ${width}`, async ({ page, context }) => {
        const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
        const expires = Math.floor(Date.now() / 1000) + 3600;
        const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 'free@fixture.example', app_metadata: { provider: 'email' }, user_metadata: {} };
        const access_token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', exp: expires, role: 'authenticated' })}.fixture-signature`;
        await context.addCookies([{ name: 'sb-localhost-auth-token', value: `base64-${encode({ access_token, refresh_token: 'fixture-refresh', expires_at: expires, expires_in: 3600, token_type: 'bearer', user })}`, domain: '127.0.0.1', path: '/', sameSite: 'Lax' }]);
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/books/test-book/chapter-1?block=1&lang=ar');
        await expect(page.locator('.MuiAccordion-root')).toHaveCount(0);

        await page.getByRole('button', { name: 'Chapters', exact: true }).click();
        if (width < 900) await expect(page.getByRole('dialog', { name: 'Chapters', exact: true })).toBeVisible();
        else await expect(page.getByRole('menu')).toBeVisible();
        await expect(page.locator('#reader-chapters-list')).toContainText('Sixth Chapter');
        await expect(page.locator('#reader-chapters-list [aria-current="page"]')).toBeVisible();
        await page.keyboard.press('Escape');

        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Reading settings', exact: true });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText('Reading settings', { exact: true })).toHaveCount(0);
        await expect(dialog.locator('.MuiDivider-root')).toHaveCount(0);
        await expect(dialog.getByRole('tab', { name: 'General settings', exact: true })).toHaveAttribute('aria-selected', 'true');
        await expect(dialog.locator('[data-reader-font-options]')).toBeVisible();
        await dialog.getByRole('tab', { name: 'Audio settings', exact: true }).click();
        await expect(dialog.getByRole('slider', { name: 'Audiobook playback speed', exact: true })).toBeVisible();
        await expect(dialog.locator('[data-reader-font-options]')).toHaveCount(0);
    });
