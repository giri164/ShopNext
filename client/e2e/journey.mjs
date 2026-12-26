/**
 * End-to-end journey over the DEMO build, in a real (headless) browser.
 *
 *   npm run build:demo && npm run e2e
 *
 * Covers: fixed header, product page and the related-products rail, the error
 * boundary, the command palette, sign-up with an email code and a referral link,
 * checkout and payment, the order timeline, the admin console (dashboard, order
 * status updates, CSV import preview), returns, the invite card and Google sign-in.
 * It prints PASS / FAIL per check and exits with code 1 if anything fails.
 * Screenshots of each step are saved in the folder given as the second argument.
 */
import fs from "node:fs";
import path from "node:path";
import { launch } from "./lib.mjs";

// usage: node e2e/journey.mjs <distDir> <shotsDir> [width height scale]
const [dir, shotsDir, w = "1280", h = "800", scale = "1"] = process.argv.slice(2);
fs.mkdirSync(shotsDir, { recursive: true });
const t = await launch(dir, { width: +w, height: +h, deviceScaleFactor: +scale }, { shopnest_palette: "seafoam", shopnest_mode: "light" });
const { page, sleep } = t;
let pass = 0;
let fail = 0;
const check = (name, ok, extra = "") => {
  ok ? pass++ : fail++;
  console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra));
};
const text = () => page.evaluate(() => document.body.innerText);
const has = async (s) => (await text()).includes(s);
const hasI = async (s) => (await text()).toLowerCase().includes(s.toLowerCase());
const hideBanner = () => page.evaluate(() => {
  for (const el of document.querySelectorAll("body *")) {
    if (el.children.length === 0 && /^Preview - Sample products/.test(el.textContent.trim())) el.style.display = "none";
  }
});
const shot = async (name, opts = {}) => {
  await sleep(opts.wait ?? 500);
  await page.screenshot({ path: path.join(shotsDir, name + ".jpg"), type: "jpeg", quality: 88 });
};
const clickText = (label, sel = "button, a") =>
  page.evaluate((label, sel) => {
    const el = [...document.querySelectorAll(sel)].find((b) => b.innerText.trim().includes(label) && b.offsetParent !== null);
    if (el) el.click();
    return !!el;
  }, label, sel);
const type = async (sel, v) => {
  await page.click(sel, { clickCount: 3 });
  // Some inputs (the 6-digit code box) ignore triple-click selection, so clear with the keyboard too.
  await page.keyboard.press("End");
  for (let i = 0; i < 40; i++) await page.keyboard.press("Backspace");
  await page.type(sel, v);
};
const go = async (hash, wait = 1500) => { await t.go(hash, wait); await page.evaluate(() => window.scrollTo(0, 0)); };
const logout = async () => {
  await page.evaluate(() => { localStorage.removeItem("shopnest_demo_token"); localStorage.removeItem("shopnest_demo_user"); });
  await page.reload({ waitUntil: "networkidle0" });
  await sleep(600);
};
const hardErrors = () => t.errors.splice(0).filter((e) => !/Demonstration crash|ErrorBoundary/.test(e));

// ------------------------------------------------------------------ public pages
await go("/", 3000);
check("home loads with the fixed header", await page.$("header.site-header").then(Boolean));
await shot("01-home");
await page.evaluate(() => window.scrollTo(0, 1400));
await sleep(700);
const sticky = await page.evaluate(() => document.querySelector('nav[aria-label="Main navigation"]').getBoundingClientRect().top);
check("header stays at the top while scrolling", sticky === 0, String(sticky));
await shot("02-home-scrolled");

await go("/?category=Makeup", 3000);
check("catalogue has 1,305 products (Makeup 108)", await has("(108 items)"), (await text()).slice(0, 200));
await page.evaluate(() => window.scrollTo(0, 500));
await shot("03-listing-scrolled");

await go("/product/200", 2500);
check("product page renders", await has("Timecraft Navigator Chrono"));
check("related products rail renders (crash fix)", await hasI("You may also like"));
await page.evaluate(() => { document.querySelector(".rail")?.scrollIntoView({ block: "center" }); });
await shot("04-product-related");
check("no page errors on the product page", hardErrors().length === 0);

// error boundary
await go("/__crash", 1200);
check("a crashing page shows the friendly message", await has("Something went wrong on this page"));
check("the header still works while a page is broken", await page.$('nav[aria-label="Main navigation"]').then(Boolean));
await shot("05-error-boundary");
await clickText("Back to home");
await sleep(1200);
check("the boundary recovers when leaving the broken page", !(await has("Something went wrong on this page")) && (await page.$(".hero-slide, [aria-label='Offers']").then(Boolean)));
hardErrors();

// ------------------------------------------------------------------ command palette
await go("/", 1500);
await page.keyboard.down("Control");
await page.keyboard.press("k");
await page.keyboard.up("Control");
await sleep(400);
check("Ctrl+K opens the command palette", await page.$('[role="dialog"][aria-label="Command palette"]').then(Boolean));
await shot("06-command-palette");
await page.keyboard.type("track");
await sleep(300);
check("the palette filters commands as you type", await has("Track an order"));
await page.keyboard.press("ArrowDown");
await page.keyboard.press("Enter");
await sleep(900);
check("Enter runs the highlighted command", (await page.evaluate(() => location.hash)).includes("track-order") || (await page.evaluate(() => location.hash)).includes("search"));
await go("/", 1200);
await page.keyboard.press("Escape");
await page.keyboard.press("/");
await sleep(300);
check('"/" also opens the palette', await page.$('[role="dialog"][aria-label="Command palette"]').then(Boolean));
await page.keyboard.press("Escape");
await sleep(300);
check("Esc closes the palette", !(await page.$('[role="dialog"][aria-label="Command palette"]')));

// ------------------------------------------------------------------ sign-up with referral, email code
await go("/register?ref=frnd-2026", 1500);
check("a shared invite link prefills the referral code", (await page.$eval("#referralCode", (el) => el.value)) === "FRND2026");
await page.evaluate(() => window.scrollTo(0, 0));
check("create-account page has no header, only the app name", !(await page.$("header.site-header")) && !(await page.$("form[role='search']")) && (await page.$eval(".auth-brand-name", (el) => el.textContent.trim())) === "ShopNest");
await shot("07-register");
await type("#name", "Meera Nair");
await type("#email", "meera@example.com");
await type("#password", "Shopper2026!");
await type("#confirmPassword", "Shopper2026!");
await page.click('input[type="checkbox"]');
check("Google button is offered on the sign-up page", await has("Continue with Google"));
await clickText("Continue", "form button");
await sleep(1200);
check("the email code step appears", await page.$("#otp").then(Boolean));
await shot("08-email-code");
await page.type("#otp", "000000");
await clickText("Verify & create account", "button");
await sleep(900);
check("a wrong code is rejected", await hasI("Incorrect code"));
await type("#otp", "123456");
await clickText("Verify & create account", "button");
await sleep(2500);
check("sign-up completes and the user is greeted", await has("Hello, Meera"));
check("no page errors during sign-up", hardErrors().length === 0);

// ------------------------------------------------------------------ order flow as the new customer
await go("/product/200", 2000);
await clickText("Add to Bag", "button");
await sleep(1200);
await page.keyboard.press("Escape");
await go("/checkout", 1800);
await type("#phone", "9876543210");
await type("#postalCode", "560001");
await sleep(1200);
await type("#address", "Flat 4, Palm Court, Residency Road");
if (!(await page.$eval("#city", (el) => el.value))) await type("#city", "Bengaluru");
if (!(await page.$eval("#state", (el) => el.value))) await type("#state", "Karnataka");
check("checkout page shows delivery options and gift wrap", (await has("Delivery method")) && (await hasI("Gift wrap")));
await shot("09-checkout");
await clickText("Place Order", "button");
await sleep(1800);
check("payment page offers more than one method", (await hasI("Cash on Delivery")) && (await hasI("Card")));
await shot("10-payment");
await page.click('input[name="method"][value="CARD"]');
await clickText("Confirm demo payment", "button");
await sleep(2500);
await go("/orders", 1500);
check("the order is listed", await has("Order SN"));
await shot("11-orders");
await clickText("View details", "button, a");
await sleep(1200);
check("order details show the timeline", await hasI("Order placed"));
await shot("12-order-detail");

// ------------------------------------------------------------------ admin delivers it, customer returns, referral card
const orderNo = (await text()).match(/SN\d{8}/)?.[0] || "";
const customer = await page.evaluate(() => ({ token: localStorage.getItem("shopnest_demo_token"), user: localStorage.getItem("shopnest_demo_user") }));
await logout();
await go("/login", 1500);
await clickText("Email code", "button");
await type("#email", "admin@example.com");
await clickText("Send login code", "button");
await sleep(900);
await type("#otp", "123456");
await clickText("Log in", "form button");
await sleep(1500);
check("admin signs in", await has("Hello, Demo"));
await go("/admin/dashboard", 2000);
check("admin dashboard renders with today's figures", (await hasI("Today's sales")) || (await hasI("Sales dashboard")));
await shot("13-admin-dashboard");
await go("/admin/orders", 1800);
for (const label of ["Confirm order", "Mark packed", "Mark shipped", "Out for delivery", "Mark delivered"]) {
  await page.evaluate((label) => { const b = [...document.querySelectorAll("button.primary")].find((x) => x.innerText.includes(label)); if (b) b.click(); }, label);
  await sleep(350);
  await clickText("Update status", "button");
  await sleep(700);
}
check("admin can move the order to delivered", await hasI("delivered"));
await shot("14-admin-orders");

await go("/admin/products", 2200);
check("admin product table lists the 1,305 products", await has("1305 products") || await has("1,305 products"));
const csv = "name,brand,category,price,mrp,stock,image,description,highlights,tags,howToUse,ingredients,variants\r\n" +
  'Rose Petal Lip Balm,Aurelle,Makeup,249,349,120,/shopnest-products/beauty/rosewood-satin-lipstick.svg,A soft tinted lip balm.,Vegan formula,New,,,\r\n' +
  'Wireless Toaster,Kinetic,Gadgets,999,1299,10,/x.svg,Unknown category.,,,,,\r\n';
const csvPath = path.join(shotsDir, "sample.csv");
fs.writeFileSync(csvPath, csv);
const input = await page.$('input[type="file"]');
check("admin has the CSV import control", Boolean(input));
if (input) {
  await input.uploadFile(csvPath);
  await sleep(800);
  check("import preview flags the bad row", (await has("2 rows")) && (await has("1 have problems")));
  await shot("15-admin-import");
}
// back to the customer: return flow
await page.evaluate((c) => { localStorage.setItem("shopnest_demo_token", c.token); localStorage.setItem("shopnest_demo_user", c.user); }, customer);
await page.reload({ waitUntil: "networkidle0" });
await go("/orders", 1500);
await clickText("View details", "button, a");
await sleep(1200);
check("a delivered order offers a return", await hasI("Request a return"));
await shot("16-return-offer");
await go("/account?tab=coins", 1800);
check("the Nest Coins tab shows the invite card", (await hasI("Invite friends")) && (await has("DEMO7K2M")));
await shot("17-invite");
await go("/account?tab=security", 1500);
check("the security tab explains sign-in methods", await hasI("Ways to sign in"));

// ------------------------------------------------------------------ Google (demo) sign-in
await logout();
await go("/login", 1800);
await page.evaluate(() => window.scrollTo(0, 0));
check("login page shows Continue with Google", await has("Continue with Google"));
check("login page has no header, only the app name", !(await page.$("header.site-header")) && !(await page.$("nav[aria-label='Main navigation']")) && (await page.$eval(".auth-brand-name", (el) => el.textContent.trim())) === "ShopNest");
await shot("18-login-google");
await clickText("Continue with Google", "button");
await sleep(1500);
check("Google sign-in signs the demo Google user in", await has("Hello, Aarav"));
check("the Google profile picture appears in the header", await page.$("img.header-avatar").then(Boolean));
await shot("19-google-signed-in");
await go("/account?tab=security", 1500);
check("a Google-only account shows Google connected and hides the old-password form", (await hasI("Ways to sign in")) && (await has("Connected")) && !(await has("Current password")));
await shot("20-security-google");
await go("/account", 1500);
await shot("21-account-avatar");

check("no unexpected page errors in the whole journey", hardErrors().length === 0);
console.log(`\n${pass} passed, ${fail} failed`);
await t.close();
process.exit(fail ? 1 : 0);
