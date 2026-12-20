// Renders each board to a JPG. From the repo root: node plans/archive/32-library-and-projects/mocks/source/shoot.mjs plans/archive/32-library-and-projects/mocks/boards plans/archive/32-library-and-projects/mocks/renders [Name.dc.html ...]
import { chromium } from '@playwright/test';
import fs from 'node:fs'; import path from 'node:path';
const [,, dir, out, ...names] = process.argv;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const files = names.length ? names : fs.readdirSync(dir).filter(f => f.endsWith('.dc.html'));
for (const f of files) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8'); const m = src.match(/"height":(\d+)}}'/); await page.setViewportSize({ width: 1440, height: m ? +m[1] : 900 });
  await page.goto('file://' + path.resolve(dir, f)); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(300);
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path: path.join(out, f.replace('.dc.html', '.jpg')), type: 'jpeg', quality: 88, fullPage: true });
  console.log(f, h);
}
await browser.close();
