import path from 'path';
import { statSync } from 'fs';
import { test, expect, Page, Locator } from '../fixtures/coverage';
import {
  loginToApp,
  openConversation,
  scrollToLatestMessage,
  getUserName,
  sendTextAs,
  sendMessageAs,
  PRIMARY_USER,
  SECONDARY_USER,
  uniqueTag,
} from '../helpers';

/**
 * E2E — right-to-left layout (RTL plan, NG5.1 / ENG-41298).
 *
 * The same chat is checked in three setups:
 * - page left to right, kit on its default (`auto`): the baseline, which also proves the
 *   measurements below tell the two directions apart;
 * - the app switched to Arabic (the sample app's "Language" menu), so the app sets
 *   `<html dir="rtl">` and the kit, on `auto`, follows it: the path a customer's app takes;
 * - page left to right, the kit's own setting on `rtl` (the sample app's "Kit direction" menu,
 *   which passes `UIKitSettingsBuilder.setLayoutDirection('rtl')`): must not touch `<html dir>`.
 *
 * In RTL: outgoing bubbles sit on the left and incoming on the right, the composer runs right to
 * left (attachment button on the right, send on the left), menus opened from a bubble stay on
 * screen, and the audio player still reads left to right (play button, then the waveform).
 */

type Mode = 'ltr-baseline' | 'page-rtl' | 'kit-rtl';

const MODES: { mode: Mode; title: string; rtl: boolean }[] = [
  { mode: 'ltr-baseline', title: 'page LTR, kit auto', rtl: false },
  { mode: 'page-rtl', title: 'app language Arabic (<html dir="rtl">), kit auto', rtl: true },
  { mode: 'kit-rtl', title: 'page LTR, kit setting RTL', rtl: true },
];

const LIST = 'cometchat-messages cometchat-message-list';
const COMPOSER = 'cometchat-messages cometchat-message-composer';
const ARABIC = 'العربية'; // "العربية", Arabic listed by its own name

/**
 * The audio message points at a host that never resolves (`.invalid` is reserved), and the test
 * serves the repo's own fixture for it, so the player never depends on a third-party site.
 */
const AUDIO_FIXTURE = path.resolve(__dirname, '..', 'fixtures', 'test-audio.wav');
const MEDIA_AUDIO = {
  url: 'https://e2e-fixtures.invalid/rtl/test-audio.wav',
  name: 'e2e-rtl-audio.wav',
  extension: 'wav',
  mimeType: 'audio/wav',
  size: statSync(AUDIO_FIXTURE).size,
};

async function box(locator: Locator) {
  await expect(locator).toBeVisible({ timeout: 15_000 });
  const b = await locator.boundingBox();
  if (!b) throw new Error('element has no box');
  return { left: b.x, right: b.x + b.width, center: b.x + b.width / 2, width: b.width };
}

/**
 * Picks an entry from a submenu of the sample app's chats header menu ("Kit direction",
 * "Language"). The choice is stored and the app reloads to apply it, as a customer's app would.
 */
async function pickFromHeaderMenu(page: Page, submenu: RegExp, choice: string | RegExp) {
  await page.locator('.cometchat-selector__menu-button').first().click();
  const item = page.getByRole('menuitem', { name: submenu });
  await expect(item).toBeVisible({ timeout: 5_000 });
  await item.click();
  const option = page.getByRole('menuitemradio', { name: choice });
  await expect(option).toBeVisible({ timeout: 5_000 });
  await Promise.all([page.waitForEvent('load', { timeout: 30_000 }), option.click()]);
  await expect(page.locator('cometchat-conversations')).toBeVisible({ timeout: 30_000 });
}

for (const { mode, title, rtl } of MODES) {
  test.describe(`RTL layout: ${title}`, () => {
    test.afterEach(async ({ page }) => {
      // Both choices live in localStorage; clear them so nothing after this test inherits them.
      if (!page.isClosed()) {
        await page
          .evaluate(() => {
            localStorage.removeItem('cometchat-kit-direction');
            localStorage.removeItem('cometchat-language');
          })
          .catch(() => {});
      }
    });

    test(`bubbles, composer, menus and the audio player (${mode})`, async ({ page }) => {
      test.slow();
      const tag = uniqueTag();
      const incoming = `rtl incoming ${mode} ${tag}`;
      await page.route(`${new URL(MEDIA_AUDIO.url).origin}/**`, (route) => route.fulfill({ path: AUDIO_FIXTURE, contentType: MEDIA_AUDIO.mimeType }));
      // An incoming text and an incoming audio message, so the list has both sides and a player.
      await sendTextAs(SECONDARY_USER, PRIMARY_USER, incoming);
      if (rtl) {
        await sendMessageAs(SECONDARY_USER, PRIMARY_USER, {
          category: 'message',
          type: 'audio',
          data: { attachments: [MEDIA_AUDIO] },
        });
      }

      await loginToApp(page);
      if (mode === 'kit-rtl') await pickFromHeaderMenu(page, /Kit direction/, /Right to left/);
      // Once Arabic is picked the labels are Arabic, so from here on elements are found by class.
      if (mode === 'page-rtl') await pickFromHeaderMenu(page, /Language/, ARABIC);

      await openConversation(page, await getUserName(SECONDARY_USER));
      await scrollToLatestMessage(page);
      const list = page.locator(LIST).first();

      await test.step('direction', async () => {
        const html = page.locator('html');
        if (mode === 'page-rtl') {
          await expect(html).toHaveAttribute('dir', 'rtl');
          await expect(html).toHaveAttribute('lang', /^ar/);
        } else {
          // The kit's own setting never touches the page's direction.
          await expect(html).not.toHaveAttribute('dir', 'rtl');
        }
        await expect.poll(() => list.evaluate((el) => getComputedStyle(el).direction)).toBe(rtl ? 'rtl' : 'ltr');
      });

      await test.step('outgoing bubbles on the sender side, incoming opposite', async () => {
        const text = `rtl outgoing ${mode} ${tag}`;
        const input = page.locator(`${COMPOSER} [contenteditable="true"]`).first();
        await input.click();
        await input.fill(text);
        await input.press('Enter');

        const listBox = await box(list);
        const mine = list
          .locator('.cometchat-message-bubble__wrapper--outgoing')
          .filter({ hasText: text })
          .last()
          .locator('.cometchat-message-bubble__body')
          .first();
        const mineBox = await box(mine);
        if (rtl) expect(mineBox.center, 'outgoing bubble should sit on the left').toBeLessThan(listBox.center);
        else expect(mineBox.center, 'outgoing bubble should sit on the right').toBeGreaterThan(listBox.center);

        const theirs = list
          .locator('.cometchat-message-bubble__wrapper:not(.cometchat-message-bubble__wrapper--outgoing)')
          .filter({ hasText: incoming })
          .last()
          .locator('.cometchat-message-bubble__body')
          .first();
        const theirsBox = await box(theirs);
        if (rtl) expect(theirsBox.center, 'incoming bubble should sit on the right').toBeGreaterThan(listBox.center);
        else expect(theirsBox.center, 'incoming bubble should sit on the left').toBeLessThan(listBox.center);
      });

      await test.step('composer runs in the layout direction', async () => {
        const composer = page.locator(COMPOSER).first();
        const attach = await box(composer.locator('.cometchat-message-composer__attachment-button-wrapper').first());
        const input = await box(composer.locator('[contenteditable="true"]').first());
        const send = await box(composer.locator('.cometchat-message-composer__send-button-wrapper').first());
        if (rtl) {
          expect(attach.center, 'attachment button should be right of the input').toBeGreaterThan(input.center);
          expect(send.center, 'send button should be left of the input').toBeLessThan(input.center);
        } else {
          expect(attach.center).toBeLessThan(input.center);
          expect(send.center).toBeGreaterThan(input.center);
        }
      });

      await test.step('a menu opened from a bubble stays on screen', async () => {
        const viewport = page.viewportSize();
        if (!viewport) throw new Error('no viewport');
        const row = list.locator('.cometchat-message-bubble__wrapper--outgoing').last();
        await row.locator('.cometchat-message-bubble__body').first().hover();
        // By class, not by label: labels are translated in the Arabic run.
        const more = row.locator('.cometchat-menu-list__sub-menu').first();
        await expect(more).toBeVisible({ timeout: 5_000 });
        await more.click();
        const menu = page.locator('.cometchat-menu-list__sub-menu-list').filter({ visible: true }).last();
        const menuBox = await box(menu);
        expect(menuBox.left, 'menu should not overflow the left edge').toBeGreaterThanOrEqual(0);
        expect(menuBox.right, 'menu should not overflow the right edge').toBeLessThanOrEqual(viewport.width);
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden({ timeout: 5_000 });
      });

      await test.step('the page does not grow sideways', async () => {
        // The composer's screen-reader region used to sit at left: -10000px, which in RTL made
        // every page with a composer ~10,000px wide.
        const { sw, cw } = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
        }));
        expect(sw, 'no horizontal page overflow').toBeLessThanOrEqual(cw + 1);
      });

      await test.step('the audio player still reads left to right', async () => {
        // The baseline needs no audio message: the player is LTR in every direction, which the
        // two RTL setups are there to show.
        if (!rtl) return;
        const player = list
          .locator('cometchat-audio-bubble .cometchat-audio-bubble__audio-item, cometchat-audios-bubble .cometchat-audios-bubble__item')
          .last();
        await expect(player).toBeVisible({ timeout: 30_000 });
        expect(await player.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
        const play = await box(
          player
            .locator('.cometchat-audio-bubble__play-button, .cometchat-audios-bubble__play')
            .first()
        );
        const track = await box(
          player.locator('.cometchat-audio-bubble__waveform, .cometchat-audios-bubble__slider').first()
        );
        expect(play.center, 'play button should be left of the waveform').toBeLessThan(track.center);
      });
    });
  });
}
