// PWA 图标生成脚本：从 src/app/icon.svg 生成 PNG（192/512、maskable、apple-touch-icon）
// 依赖借用 D:/projects/xhs-collector/node_modules 的 playwright-core + 本机 Edge
// 运行：node scripts/gen-icons.mjs
import { createRequire } from "module";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";

const require = createRequire(import.meta.url);
const { chromium } = require("D:/projects/xhs-collector/node_modules/playwright-core");

const ROOT = "D:/projects/myradio";
const OUT = join(ROOT, "public", "icons");
mkdirSync(OUT, { recursive: true });

// 原始内容元素（圆环 + 天线），中心 256,256
const CONTENT = `
  <circle cx="256" cy="256" r="176" fill="none" stroke="url(#g)" stroke-width="28"/>
  <circle cx="256" cy="256" r="104" fill="none" stroke="url(#g)" stroke-width="24" opacity="0.55"/>
  <circle cx="256" cy="256" r="40" fill="url(#g)"/>
  <line x1="368" y1="144" x2="416" y2="96" stroke="#22D3EE" stroke-width="24" stroke-linecap="round"/>`;
const DEFS = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#CB4F3B"/><stop offset="1" stop-color="#22D3EE"/></linearGradient></defs>`;

// any：原样（圆角矩形、四角透明）
const svgAny = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${n}" height="${n}">${DEFS}<rect width="512" height="512" rx="112" fill="#0B0F1A"/>${CONTENT}</svg>`;
// maskable：满幅底 + 内容缩进安全区（天线最远点 226*0.88≈199 < 204.8）
const svgMaskable = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${n}" height="${n}">${DEFS}<rect width="512" height="512" fill="#0B0F1A"/><g transform="translate(256,256) scale(0.88) translate(-256,-256)">${CONTENT}</g></svg>`;
// apple-touch-icon：满幅底、无圆角（iOS 自行裁圆角）
const svgApple = (n) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${n}" height="${n}">${DEFS}<rect width="512" height="512" fill="#0B0F1A"/>${CONTENT}</svg>`;

const variants = [
  ["icon-192.png", svgAny(192), 192],
  ["icon-512.png", svgAny(512), 512],
  ["icon-maskable-192.png", svgMaskable(192), 192],
  ["icon-maskable-512.png", svgMaskable(512), 512],
  ["apple-touch-icon.png", svgApple(180), 180],
];

const html = `<!DOCTYPE html><html><body style="margin:0;background:#fff">${variants
  .map(([name, svg, n]) => `<div id="w-${name.replace(".png", "")}" style="width:${n}px;height:${n}px">${svg}</div>`)
  .join("")}</body></html>`;

// 每个图标独占固定尺寸块，避免 0×0 wrapper 相互重叠污染截图
const tmpHtml = join(OUT, "_gen.html");
writeFileSync(tmpHtml, html);

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage({ viewport: { width: 600, height: 1200 }, deviceScaleFactor: 1 });
await page.goto("file://" + tmpHtml.replace(/\\/g, "/"));
for (const [name] of variants) {
  const el = page.locator("#w-" + name.replace(".png", "") + " > svg");
  await el.screenshot({ path: join(OUT, name), omitBackground: true });
  console.log("generated", name);
}
await browser.close();
execSync(`Remove-Item "${tmpHtml}"`, { shell: "powershell.exe" });
