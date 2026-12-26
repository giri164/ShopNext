/**
 * Test helper: serves a built site from a folder on a random local port and opens it
 * in headless Chrome (puppeteer-core). No dev server and no backend are needed because
 * the tests run against the DEMO build (npm run build:demo).
 *
 * Chrome is found through the CHROME_PATH environment variable, otherwise the usual
 * install locations on Windows, macOS and Linux are tried.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

// Where to find Chrome on this machine.
function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("Chrome not found. Set CHROME_PATH to your chrome executable.");
  return found;
}

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".json": "application/json", ".webmanifest": "application/manifest+json" };

export async function launch(siteDir, viewport = { width: 1280, height: 800, deviceScaleFactor: 1 }, init = {}) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = path.join(siteDir, p);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory() && fs.existsSync(path.join(file, "index.html"))) file = path.join(file, "index.html");
    else if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(siteDir, "index.html");
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true, args: ["--hide-scrollbars"] });
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text()));
  await page.evaluateOnNewDocument((init) => { for (const [k, v] of Object.entries(init)) if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, init);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const go = async (h, wait = 1500) => { await page.goto(base + "#" + h, { waitUntil: "networkidle0" }); await sleep(wait); };
  const close = async () => { await browser.close(); server.close(); };
  return { page, base, go, sleep, errors, close };
}
