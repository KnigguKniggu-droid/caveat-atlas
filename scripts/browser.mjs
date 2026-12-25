// A headless Chrome page that can run one real check through the app's own code.
import puppeteer from 'puppeteer-core';
export const chrome = () => puppeteer.launch({ channel: 'chrome', headless: true, args: ['--no-first-run'] });
export async function open(browser, base) {
  const page = await browser.newPage();
  await page.goto(`${base}/lab`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.checkLive, { timeout: 30_000 });
  return page;
}
