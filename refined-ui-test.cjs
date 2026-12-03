const fs = require("fs"),
  assert = require("node:assert/strict");
let pw;
for (const n of [
  "playwright",
  "F:/PROJECTS/ParkirJogja/node_modules/playwright",
  "F:/PROJECTS/Kasana/node_modules/playwright",
  "F:/PROJECTS/absenin-local/node_modules/playwright",
])
  try {
    pw = require(n);
    break;
  } catch {}
if (!pw) throw Error("Playwright unavailable");
const exe = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].find((p) => fs.existsSync(p));
const url = "http://127.0.0.1:4290",
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async () =>
  (await fetch(url + "/api/workspace", { cache: "no-store" })).json();
async function until(fn, msg) {
  for (let i = 0; i < 80; i++) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  throw Error(msg);
}
async function cleanup(id) {
  for (let i = 0; i < 8; i++) {
    const w = await get();
    if (!w.data.some((r) => r.id === id)) return;
    const r = await fetch(url + "/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        revision: w.revision,
        data: w.data.filter((r) => r.id !== id),
      }),
    });
    if (r.status === 409) continue;
    assert.ok(r.ok, await r.text());
    return;
  }
  throw Error("cleanup revision conflict");
}
(async () => {
  const b = await pw.chromium.launch({
    headless: true,
    ...(exe ? { executablePath: exe } : {}),
    args: [
      "--enable-webgl",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  let created;
  const name = "QA form refinement " + Date.now();
  try {
    for (const width of [320, 390, 1280]) {
      const ctx = await b.newContext({
          viewport: {
            width,
            height: width === 320 ? 568 : width === 390 ? 844 : 900,
          },
          serviceWorkers: "block",
        }),
        p = await ctx.newPage(),
        errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(18000);
      await p.goto(url);
      await p.locator(".ctx-resume").waitFor();
      await p.waitForTimeout(250);
      await p.route("**/equipment/folder.webp", (r) => r.abort()); // force error and verify actual fallback
      const fresh = await ctx.newPage();
      await fresh.route("**/equipment/folder.webp", (r) => r.abort());
      await fresh.goto(url);
      await fresh.locator(".ctx-entry-grid [data-asset=folder]").waitFor();
      const folder = fresh.locator(".ctx-entry-grid [data-asset=folder]");
      await folder.locator('img[src$="/other.webp"]').waitFor();
      await until(
        () => folder.locator("img[data-loaded=yes]").count(),
        "asset fallback not loaded",
      );
      await fresh.close();
      const nav = p.locator("nav.dock");
      await nav.getByRole("button", { name: "Pustaka", exact: true }).click();
      await p.locator(".record-page").waitFor();
      assert.ok((await p.locator(".record-page>.record").count()) <= 24);
      if (await p.getByRole("button", { name: /Tampilkan \d+ lagi/ }).count()) {
        await p.getByRole("button", { name: /Tampilkan \d+ lagi/ }).click();
        assert.ok((await p.locator(".record-page>.record").count()) <= 48);
      }
      await nav.getByRole("button", { name: "Beranda", exact: true }).click();
      await p.getByRole("button", { name: "Catat titik", exact: true }).click();
      const ed = p.getByRole("dialog", { name: "Sunting data" });
      await ed.waitFor();
      await ed.locator(".editor-hero").waitFor();
      await p.waitForTimeout(300);
      const radio = (n) => ed.getByRole("radio", { name: n, exact: true });
      await radio("CCTV").click();
      await radio("Kamera").click();
      assert.equal(
        await ed.locator(".editor-hero [data-asset=bullet]").count(),
        1,
      );
      const spec = ed.getByRole("button", { name: /Spesifikasi CCTV/ });
      await spec.click();
      await radio("IP / Network").click();
      await radio("Turret").click();
      await ed.getByLabel("IP address", { exact: true }).fill("999.1.1.1");
      await p.screenshot({ path: "docs/refined-form-" + width + ".png" });
      await ed.locator("input.field").first().fill(name);
      await ed
        .getByRole("button", { name: "Simpan data", exact: true })
        .click();
      await ed
        .getByText("Format IPv4 belum benar, contoh 192.168.1.20.")
        .first()
        .waitFor();
      await radio("Analog HD").click();
      await ed
        .getByRole("button", { name: "Format video", exact: true })
        .click();
      await p
        .getByRole("dialog", { name: "Format video", exact: true })
        .getByRole("option", { name: "HD-TVI", exact: true })
        .click();
      assert.equal(
        await ed.getByLabel("IP address", { exact: true }).count(),
        0,
      );
      await radio("IP / Network").click();
      await ed.getByLabel("IP address", { exact: true }).fill("192.168.88.42");
      await ed.getByRole("button", { name: /Posisi pemasangan/ }).click();
      const height = ed.getByLabel("Tinggi pemasangan (m)", { exact: true });
      await height.fill("2.5");
      await ed
        .getByRole("button", {
          name: "Tambah Tinggi pemasangan (m)",
          exact: true,
        })
        .click();
      assert.equal(await height.inputValue(), "2.6");
      if (width === 390) {
        await ed
          .getByRole("button", { name: "Simpan data", exact: true })
          .click();
        created = await until(
          async () =>
            (await get()).data.find(
              (r) => r.name === name && r.kind === "device",
            ),
          "form save not persisted",
        );
        assert.equal(created.system, "cctv");
        assert.equal(created.role, "Kamera");
        assert.equal(created.formFactor, "Turret");
        assert.equal(created.ip, "192.168.88.42");
        assert.equal(created.height, "2.6");
        console.log("POSTGRES SAVE PASS", created.id);
        await cleanup(created.id);
        created = null;
      } else {
        await ed.getByRole("button", { name: "Tutup", exact: true }).click();
        await p
          .getByRole("dialog", { name: "Buang perubahan" })
          .getByRole("button", { name: "Buang", exact: true })
          .click();
      }
      await p.waitForTimeout(380);
      assert.equal(await p.locator('[data-m-sheet="open"]').count(), 0);
      assert.equal(
        await p.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
      assert.equal(errors.length, 0, errors.join(";"));
      console.log("FORM / ASSET PASS", width);
      await ctx.close();
    }
    const cat = fs
      .readFileSync("src/equipment-catalog.js", "utf8")
      .match(/export const catalog=\[(.*?)\]/s)[1]
      .match(/'[^']+'/g)
      .map((x) => x.slice(1, -1));
    assert.equal(cat.length, 64);
    for (const k of cat) {
      assert.ok(fs.existsSync("public/equipment/" + k + ".webp"), k);
      const r = await fetch(url + "/equipment/" + k + ".webp");
      assert.ok(r.ok && r.headers.get("content-type").includes("image/"), k);
    }
    console.log("CATALOG PASS", cat.length);
  } finally {
    if (created) await cleanup(created.id);
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
