import { createRequire } from "node:module"; const { chromium } = createRequire(process.cwd() + "/web/package.json")("@playwright/test");
const S = process.argv[2];
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
for (const [name, opt] of [["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ["desk", { viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 }]]) {
  const c = await b.newContext({ ...opt, permissions: ["camera", "microphone"] });
  const p = await c.newPage();
  await p.goto("http://localhost:5199/");
  await p.waitForTimeout(3000);
  await p.screenshot({ path: `${S}/home-${name}.png`, fullPage: true });
}
await b.close();
