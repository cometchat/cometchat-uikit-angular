import { test as baseTest, expect, Page, Browser, BrowserContext } from '../fixtures/coverage';
import {
  loginToApp,
  openConversation,
  scrollToLatestMessage,
  getUserName,
  PRIMARY_USER,
  SECONDARY_USER,
  THIRD_USER,
} from '../helpers';
import { expectNothingFor } from '../helpers/wait';

/**
 * E2E: 1:1 calls on the Calls SDK 5.1 ringing flow, which every 1:1 call rings on.
 *
 * Answer, decline, cancel (the callee's card closes from the call's status, read every 3 s), busy
 * during a call, and the caller's own call not ringing on their other device. A call an older app
 * places on today's flow is still answered and declined with today's accept and reject; the
 * sample can no longer place one, so the unit specs cover that.
 *
 * Needs a CometChat test app (E2E_APP_ID, E2E_REGION, E2E_AUTH_KEY, E2E_API_KEY, or
 * projects/sample-app/src/environments/environment.ts) and a Calls SDK 5.1 build that accepts the
 * app. Run after `ng build`/`ng serve sample-app` like the other call specs; Chromium's fake
 * camera and microphone stand in for devices.
 */

/** The app's address from the config, for contexts the tests open on their own browser. */
let appUrl: string | undefined;

/**
 * Each test gets its own browser (and so its own audio service) with Chromium's fake camera and
 * microphone. After a call on the Calls SDK 5.1 ringing flow has been joined and left, the browser
 * the call ran in takes about 20 s to start an audio stream (`AudioContext.resume()` in a new
 * page: 20 s after a ringing call, 2 ms after today's flow), so the app in any new page of that
 * browser takes 20 s to load. A browser shared by the next test would make it fail on its login.
 */
const test = baseTest.extend<{ isolated: { page: Page; browser: Browser } }>({
  isolated: async ({ playwright, baseURL }, use) => {
    appUrl = baseURL;
    const browser = await playwright.chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    });
    const context = await browser.newContext({ baseURL, permissions: ['camera', 'microphone'] });
    const page = await context.newPage();
    try {
      await use({ page, browser });
    } finally {
      await browser.close();
    }
  },
});

const outgoing = (page: Page) => page.locator('cometchat-outgoing-call');
const incoming = (page: Page) => page.locator('.cometchat-incoming-call');
/** The ongoing call screen: today's, or the ringing flow's that joins the session prepared while it rang. */
const ongoing = (page: Page) => page.locator('cometchat-ongoing-call, cometchat-prepared-call').first();
const leaveButton = (page: Page) => page.getByRole('button', { name: 'Leave session' });

/** Log `uid` in, in a separate browser context, and wait for home. */
async function loginInNewContext(browser: Browser, uid: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: appUrl, permissions: ['camera', 'microphone'] });
  const page = await context.newPage();
  await loginToApp(page, { userUid: uid });
  await expect(page.locator('.cometchat-conversations').first()).toBeVisible({ timeout: 30_000 });
  return { context, page };
}

/** Open a 1:1 chat from the Users tab (for users who have no conversation yet). */
async function openChatFromUsers(page: Page, name: string) {
  await page.getByLabel('Navigation tabs').getByRole('tab', { name: 'Users' }).click();
  const users = page.locator('cometchat-users');
  await expect(users.locator('cometchat-user-item').first()).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await users.getByRole('searchbox').fill(name);
    await expect(users.locator('cometchat-user-item').filter({ hasText: name })).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await users.locator('cometchat-user-item').filter({ hasText: name }).click();
  await expect(page.locator('cometchat-message-header')).toContainText(name, { timeout: 15_000 });
}

/**
 * As the primary user, open the chat with the peer and ring them, checking the call went through
 * the Calls SDK (a POST to the calls API) and not the Chat SDK.
 */
async function ringPeer(page: Page, peerName: string): Promise<void> {
  await loginToApp(page);
  await openConversation(page, peerName);
  await scrollToLatestMessage(page);
  const placed = page.waitForRequest(
    request => request.method() === 'POST' && /\.call-[a-z]+\.cometchat\.io\/v3(\.0)?\/calls\b/.test(request.url())
  );
  await page.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' }).click();
  await placed;
  await expect(outgoing(page)).toContainText(peerName, { timeout: 15_000 });
}

async function expectIncoming(callee: Page, callerName: string) {
  await expect(incoming(callee)).toContainText(callerName, { timeout: 30_000 });
  return incoming(callee);
}

test.describe('Ringing flow', () => {
  test('the callee answers: both join the call, and leaving ends it for both', async ({ isolated: { page, browser } }) => {
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);

      const popup = await expectIncoming(callee.page, callerName);
      await popup.getByRole('button', { name: 'Accept' }).click();

      for (const p of [page, callee.page]) {
        await expect(ongoing(p)).toBeVisible({ timeout: 30_000 });
        await expect(leaveButton(p)).toBeVisible({ timeout: 30_000 });
      }
      await expect(outgoing(page)).toBeHidden();
      await expect(incoming(callee.page)).toBeHidden();

      await leaveButton(page).click();
      await expect(ongoing(page)).toBeHidden({ timeout: 30_000 });
      await expect(ongoing(callee.page)).toBeHidden({ timeout: 30_000 });
      // Back to normal: the call buttons work again.
      await expect(
        page.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' })
      ).toBeEnabled({ timeout: 15_000 });
    } finally {
      await callee.context.close();
    }
  });

  test('the callee declines: both sides close the call screens', async ({ isolated: { page, browser } }) => {
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);

      const popup = await expectIncoming(callee.page, callerName);
      await popup.getByRole('button', { name: 'Decline' }).click();

      await expect(incoming(callee.page)).toBeHidden({ timeout: 15_000 });
      // The caller learns it from the call's status, read every 3 s.
      await expect(outgoing(page)).toBeHidden({ timeout: 15_000 });
      await expect(ongoing(page)).toBeHidden();
      await expect(
        page.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' })
      ).toBeEnabled({ timeout: 15_000 });
    } finally {
      await callee.context.close();
    }
  });

  test('the caller cancels: the callee\'s card closes within a few seconds, and the ring tone stops', async ({
    isolated: { page, browser },
  }) => {
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      // The callee has the caller's chat open, so they can call back once the call is over.
      await openChatFromUsers(callee.page, callerName);
      const calleeVoiceButton = callee.page
        .locator('cometchat-message-header cometchat-call-buttons')
        .getByRole('button', { name: 'Voice call' });
      await ringPeer(page, calleeName);
      await expectIncoming(callee.page, callerName);
      await expect(calleeVoiceButton).toBeDisabled();

      const ended = page.waitForRequest(
        request => request.method() === 'PUT' && /cometchat\.io\/v3(\.0)?\/calls\//.test(request.url())
      );
      await outgoing(page).getByRole('button').first().click();

      // The caller's screen closes at once; the callee hears it from the status poll (3 s).
      await expect(outgoing(page)).toBeHidden({ timeout: 5_000 });
      await ended;
      await expect(incoming(callee.page)).toBeHidden({ timeout: 10_000 });
      // The Chat SDK reports no cancel, so the buttons follow the ring, which ended with the card.
      await expect(calleeVoiceButton).toBeEnabled();
    } finally {
      await callee.context.close();
    }
  });

  test("the callee's logout while it rings ends the call as unanswered, and their other device stops ringing", async ({
    isolated: { page, browser },
  }) => {
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    const calleeOtherDevice = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      await expectIncoming(callee.page, callerName);
      await expectIncoming(calleeOtherDevice.page, callerName);
      const endedUnanswered = page.waitForRequest(
        request =>
          request.method() === 'PUT' &&
          /cometchat\.io\/v3(\.0)?\/calls\//.test(request.url()) &&
          (request.postData() ?? '').includes('"unanswered"'),
        { timeout: 20_000 }
      );

      // The ring card may cover the menu, so the clicks go to the elements themselves.
      await callee.page.locator('.cometchat-selector__menu-button').dispatchEvent('click');
      await callee.page
        .locator('.cometchat-selector__context-menu')
        .getByRole('menuitem', { name: 'Log Out' })
        .dispatchEvent('click');
      await expect(callee.page.locator('.cometchat-login__container')).toBeVisible({ timeout: 30_000 });

      // Leaving the prepared session at logout closes the room; the caller then ends the call.
      await expect(outgoing(page)).toBeHidden({ timeout: 15_000 });
      await endedUnanswered;
      await expect(incoming(calleeOtherDevice.page)).toBeHidden({ timeout: 10_000 });
    } finally {
      await calleeOtherDevice.context.close();
      await callee.context.close();
    }
  });

  test('an answered call stays up once the caller joins, past the time the callee waits for them', async ({
    isolated: { page, browser },
  }) => {
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      const popup = await expectIncoming(callee.page, callerName);
      await popup.getByRole('button', { name: 'Accept' }).click();
      for (const p of [page, callee.page]) await expect(leaveButton(p)).toBeVisible({ timeout: 30_000 });

      // The callee's tab ends a call the caller never joins after 15 s.
      await expectNothingFor(page, 18_000, "past the callee's 15 s wait for the caller, which would end the call");
      await expect(ongoing(callee.page)).toBeVisible();
      await expect(ongoing(page)).toBeVisible();
      await leaveButton(page).click();
      await expect(ongoing(callee.page)).toBeHidden({ timeout: 30_000 });
    } finally {
      await callee.context.close();
    }
  });

  test("an answer that crosses the caller's cancel doesn't leave the callee in the call", async ({
    isolated: { page, browser },
  }) => {
    test.setTimeout(150_000);
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      const popup = await expectIncoming(callee.page, callerName);

      // The status read just before the answer doesn't show the cancel yet, as when the two cross.
      const statusRead = /cometchat\.io\/v3(\.0)?\/calls\/[^/?]+(\?|$)/;
      let stale = true;
      await callee.page.route(statusRead, async route => {
        if (!stale || route.request().method() !== 'GET') return route.fallback();
        stale = false;
        await route.fulfill({ json: { data: [{ status: 'initiated' }] } });
      });
      await Promise.all([
        outgoing(page).getByRole('button').first().click(),
        popup.getByRole('button', { name: 'Accept' }).click(),
      ]);

      await expect(outgoing(page)).toBeHidden({ timeout: 5_000 });
      await callee.page.unroute(statusRead);
      // The callee's tab joins an empty room. The backend then reports the call ongoing, not
      // cancelled, so it is the 15 s wait for the caller that ends it.
      await expect(ongoing(callee.page)).toBeVisible({ timeout: 15_000 });
      await expect(ongoing(callee.page)).toBeHidden({ timeout: 20_000 });

      // The callee isn't left busy: the next call rings for them.
      const voice = page.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' });
      await expect(voice).toBeEnabled({ timeout: 15_000 });
      await voice.click();
      await expectIncoming(callee.page, callerName);
      await outgoing(page).getByRole('button').first().click();
    } finally {
      await callee.context.close();
    }
  });

  test('a call placed again right after a cancel rings, rather than being answered busy', async ({
    isolated: { page, browser },
  }) => {
    test.setTimeout(120_000);
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      await expectIncoming(callee.page, callerName);

      // The callee's status reads don't show the cancel yet, as when the caller calls again within a second.
      const statusRead = /cometchat\.io\/v3(\.0)?\/calls\/[^/?]+(\?|$)/;
      await callee.page.route(statusRead, route =>
        route.request().method() === 'GET'
          ? route.fulfill({ json: { data: [{ status: 'initiated' }] } })
          : route.fallback()
      );
      await outgoing(page).getByRole('button').first().click();
      await expect(outgoing(page)).toBeHidden({ timeout: 5_000 });
      await page.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' }).click();

      // The callee's device rings for the new call, which tells the caller's screen.
      await expect(outgoing(page)).toContainText('Ringing...', { timeout: 15_000 });
      await callee.page.unroute(statusRead);
      const popup = await expectIncoming(callee.page, callerName);
      await popup.getByRole('button', { name: 'Accept' }).click();
      for (const p of [page, callee.page]) await expect(leaveButton(p)).toBeVisible({ timeout: 30_000 });

      await leaveButton(page).click();
      await expect(ongoing(callee.page)).toBeHidden({ timeout: 30_000 });
    } finally {
      await callee.context.close();
    }
  });

  test('a third caller gets "busy" while the callee is on a call, and the callee is not interrupted', async ({
    isolated: { page, browser },
  }) => {
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    const third = await loginInNewContext(browser, THIRD_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      await (await expectIncoming(callee.page, callerName)).getByRole('button', { name: 'Accept' }).click();
      await expect(ongoing(callee.page)).toBeVisible({ timeout: 30_000 });

      await openChatFromUsers(third.page, calleeName);
      await third.page
        .locator('cometchat-message-header cometchat-call-buttons')
        .getByRole('button', { name: 'Voice call' })
        .click();

      // The busy callee never sees the card; the third caller's calling screen closes.
      await expect(incoming(callee.page)).toBeHidden();
      await expect(outgoing(third.page)).toBeHidden({ timeout: 30_000 });
      await expect(ongoing(callee.page)).toBeVisible();
      // The caller's own screen can take longer than the callee's to join (peer connection set-up).
      await expect(leaveButton(page)).toBeVisible({ timeout: 45_000 });
      await leaveButton(page).click();
    } finally {
      await third.context.close();
      await callee.context.close();
    }
  });

  test('a call you make does not ring on your other device', async ({ isolated: { page, browser } }) => {
    const otherDevice = await loginInNewContext(browser, PRIMARY_USER);
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      // The Chat SDK reports the call to its caller as incoming too: the new flow ignores it.
      await expect(incoming(otherDevice.page)).toBeHidden({ timeout: 5_000 });

      await (await expectIncoming(callee.page, callerName)).getByRole('button', { name: 'Accept' }).click();
      await expect(leaveButton(page)).toBeVisible({ timeout: 45_000 });
      await expect(incoming(otherDevice.page)).toBeHidden();
      await leaveButton(page).click();
      await expect(ongoing(callee.page)).toBeHidden({ timeout: 30_000 });
    } finally {
      await otherDevice.context.close();
      await callee.context.close();
    }
  });

  test('a background tab places calls as whoever another tab logged in last', async ({
    isolated: { page, browser },
  }) => {
    // The Calls SDK reads the Chat SDK's stored login whenever it needs the user, so a tab follows
    // another tab's logout and login with no Calls setup of its own. The kit there still holds the
    // old user, so it must know its own call by its session, or it would answer it busy.
    await loginToApp(page, { userUid: THIRD_USER });
    const background = await page.context().newPage();
    // Playwright reports every page as focused; a real background tab isn't.
    await background.addInitScript(() => {
      document.hasFocus = () => false;
    });
    await background.goto('/home');
    await expect(background.locator('.cometchat-conversations').first()).toBeVisible({ timeout: 30_000 });

    // The first tab logs out, and logs in as another user.
    await page.locator('.cometchat-selector__menu-button').click();
    await page.locator('.cometchat-selector__context-menu').getByRole('menuitem', { name: 'Log Out' }).click();
    await expect(page.locator('.cometchat-login__container')).toBeVisible({ timeout: 30_000 });
    await page.locator('#customUid').fill(PRIMARY_USER);
    await page.locator('.cometchat-login__submit-button').click();
    await expect(page.locator('.cometchat-conversations').first()).toBeVisible({ timeout: 60_000 });

    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await openChatFromUsers(background, calleeName);
      const placed = background.waitForRequest(
        request => request.method() === 'POST' && /\.call-[a-z]+\.cometchat\.io\/v3(\.0)?\/calls\b/.test(request.url())
      );
      await background.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' }).click();
      await placed;
      // The call keeps ringing: the tab doesn't answer its own call busy.
      await expect(outgoing(background)).toContainText(calleeName, { timeout: 15_000 });
      // The callee is called by the user the other tab logged in as.
      await expectIncoming(callee.page, callerName);
      await expect(outgoing(background)).toBeVisible();

      await outgoing(background).getByRole('button').first().click();
      await expect(outgoing(background)).toBeHidden({ timeout: 5_000 });
      await expect(incoming(callee.page)).toBeHidden({ timeout: 10_000 });
    } finally {
      await callee.context.close();
    }
  });

  test('a second call right after the first connects', async ({ isolated: { page, browser } }) => {
    // Not run yet. In the headless Chromium this suite runs on, the second ringing call from the same
    // browser never connects: the caller's calling screen stays up with the call 'initiated' until the
    // prepared session's connection closes and the call drops (Jingle session-initiate timeouts in the
    // console; 6 of 7 runs, also with a 90 s wait). The browser's audio service takes about 20 s to
    // start a stream after a call's session has closed (today's flow on the base too: its second call
    // shows Leave 20 s late), which the Jingle timers don't wait for. Needs a run on a real device, or
    // the Calls SDK team's view, before this can pass or be called a kit defect.
    test.fixme(true, 'second ringing call from the same browser does not connect in headless Chromium');
    test.setTimeout(240_000);
    const callee = await loginInNewContext(browser, SECONDARY_USER);
    try {
      const [calleeName, callerName] = await Promise.all([getUserName(SECONDARY_USER), getUserName(PRIMARY_USER)]);
      await ringPeer(page, calleeName);
      await (await expectIncoming(callee.page, callerName)).getByRole('button', { name: 'Accept' }).click();
      await expect(leaveButton(page)).toBeVisible({ timeout: 45_000 });
      await leaveButton(page).click();
      await expect(ongoing(callee.page)).toBeHidden({ timeout: 30_000 });

      // The back-to-back guard waits for the first session to close before the second prepares.
      await page.locator('cometchat-message-header cometchat-call-buttons').getByRole('button', { name: 'Voice call' }).click();
      await (await expectIncoming(callee.page, callerName)).getByRole('button', { name: 'Accept' }).click();
      await expect(leaveButton(page)).toBeVisible({ timeout: 90_000 });
      await leaveButton(page).click();
    } finally {
      await callee.context.close();
    }
  });
});
