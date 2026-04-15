// post-craigslist.js

// 1. Load environment variables from .env
import dotenv from 'dotenv';
dotenv.config({ debug: true });

// 2. Import Playwright
import { chromium } from 'playwright';
import fs from 'fs';

// Duration to keep browser open (ms); override via PAUSE_MS env var
const pauseMs = parseInt(process.env.PAUSE_MS, 10) || 10000;

// Test navigation to Craigslist homepage
async function testNavigation() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  console.log('Testing navigation to', `https://${process.env.AREA}.craigslist.org/`);
  await page.goto(`https://${process.env.AREA}.craigslist.org/`);
  console.log('Navigation successful, URL:', page.url());
  await browser.close();
}

// 3. Define the posting function
async function postToCraigslist({ title, description, price, imagePaths }) {
  const browser = await chromium.launch({ headless: true });
  const context = fs.existsSync('auth.json')
    ? await browser.newContext({ storageState: 'auth.json' })
    : await browser.newContext();
  const page = await context.newPage();

  // Perform login only if no stored session
  if (!fs.existsSync('auth.json')) {
    await page.goto('https://accounts.craigslist.org/login');
    await page.fill('input[name="inputEmailHandle"]', process.env.CRAIGS_USER);
    await page.click('button[type="submit"]');
    // wait for password input if it appears
    try {
      await page.waitForSelector('input[name="inputPassword"]', { timeout: 5000 });
      await page.fill('input[name="inputPassword"]', process.env.CRAIGS_PASS);
      await page.click('button[type="submit"]');
      await page.waitForNavigation();
    } catch {
      console.log('Password step skipped, using magic link flow or session state.');
    }
    // Save the authenticated state for future runs
    await context.storageState({ path: 'auth.json' });
  }

  // Navigate to Craigslist homepage
  await page.goto(`https://${process.env.AREA}.craigslist.org/`);
  // click the left-sidebar "post an ad" link
  await page.waitForSelector('a:has-text("post an ad")', { timeout: 30000 });
  await Promise.all([
    page.waitForNavigation(),
    page.click('a:has-text("post an ad")'),
  ]);



  // category selection: choose "general" and continue
  await page.waitForSelector('label:has-text("general")', { timeout: 30000 });
  await page.click('label:has-text("general")');
  await Promise.all([
    page.waitForNavigation(),
    page.click('button:has-text("continue")'),
  ]);

  // wait for the posting form to load
  await page.waitForSelector('input[name="PostingTitle"], #PostingTitle', { timeout: 30000 });
  // Fill details
  await page.fill('#PostingTitle', title);
  await page.waitForSelector('input[name="price"], #price', { timeout: 30000 });
  await page.fill('input[name="price"], #price', price.toString());
  await page.waitForSelector('textarea[name="PostingBody"], #PostingBody', { timeout: 30000 });
  await page.fill('textarea[name="PostingBody"], #PostingBody', description);

  // Upload images
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.click('input[type="file"]'),
  ]);
  await chooser.setFiles(imagePaths);

  // Submit
  await page.click('button.button.submit');
  await page.waitForNavigation();

  // Output URL
  console.log('Posted at:', page.url());
  // pause to keep the browser open for inspection
  console.log(`Browser will close automatically in ${pauseMs / 5000} seconds...`);
  await page.waitForTimeout(pauseMs);
  await browser.close();
}

// 4. Example invocation with error logging
(async () => {
  try {
    await postToCraigslist({
      title: 'Wooden Dining Chair – Good Condition',
      description: `Sturdy solid oak dining chair.\nDimensions: 18"W x 20"D x 32"H.\nPickup in LA. No scratches.`,
      price: 45,
      imagePaths: ['./chair1.jpg', './chair2.jpg']
    });
  } catch (err) {
    console.error('Error posting to Craigslist:', err);
    process.exit(1);
  }
})();