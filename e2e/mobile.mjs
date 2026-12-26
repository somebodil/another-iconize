// Runs another-iconize inside Obsidian on the Android emulator, on a vault made for the test.
// usage: node e2e/mobile.mjs <work dir> <folder with main.js, manifest.json, styles.css> <label> <vault name>
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [work, pluginDir, label, vaultName] = process.argv.slice(2);
const SERIAL = process.env.SERIAL ?? "emulator-5554";
const VPATH = `/storage/emulated/0/Documents/${vaultName}`;
const CDP_PORT = 9256;
const adb = (...args) => execFileSync("adb", ["-s", SERIAL, ...args], { encoding: "utf8" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...parts) => console.log(`[${label}]`, ...parts);
const dir = ".obsidian/plugins/another-iconize";

rmSync(work, { recursive: true, force: true });
const local = join(work, vaultName);
const write = (file, content) => {
  mkdirSync(join(local, file, ".."), { recursive: true });
  writeFileSync(join(local, file), content);
};
for (const file of ["A/X/note.md", "A/keep.md", "B/note.md", "2026/d.md", "메모/data/f.md", "README.md"]) {
  write(file, `${file}\n`);
}
write("media/pic.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
write(".obsidian/community-plugins.json", JSON.stringify(["another-iconize"]));
for (const file of ["main.js", "manifest.json", "styles.css"]) {
  write(`${dir}/${file}`, readFileSync(join(pluginDir, file)));
}
const asObsidianWrites = (data) => JSON.stringify(data, undefined, 2);
write(`${dir}/data.json`, asObsidianWrites({ icons: { "README.md": "📘", B: "lucide-star" }, rules: [{ pattern: "data", target: "folders", icon: "lucide-database" }] }));
adb("shell", "rm", "-rf", VPATH);
adb("push", local, "/storage/emulated/0/Documents/");

async function connect() {
  for (let i = 0; i < 120; i++) {
    try {
      const pid = adb("shell", "pidof", "md.obsidian").trim().split(/\s+/)[0];
      if (pid) {
        adb("forward", `tcp:${CDP_PORT}`, `localabstract:webview_devtools_remote_${pid}`);
        const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
        const page = list.find((t) => t.type === "page" && /localhost/.test(t.url));
        if (page?.webSocketDebuggerUrl) {
          return await new Promise((resolve, reject) => {
            const ws = new WebSocket(page.webSocketDebuggerUrl.replace("localhost", "127.0.0.1"));
            let id = 0;
            const waiting = new Map();
            ws.onmessage = (event) => {
              const msg = JSON.parse(event.data);
              if (msg.id !== undefined && waiting.has(msg.id)) {
                waiting.get(msg.id)(msg);
                waiting.delete(msg.id);
              }
            };
            ws.onerror = reject;
            ws.onopen = () =>
              resolve({
                async eval(expression) {
                  const n = ++id;
                  const answer = new Promise((r) => waiting.set(n, r));
                  ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
                  const msg = await answer;
                  if (msg.error) throw new Error(JSON.stringify(msg.error));
                  if (msg.result.exceptionDetails) throw new Error(msg.result.exceptionDetails.exception?.description ?? JSON.stringify(msg.result.exceptionDetails));
                  return msg.result.result.value;
                },
                close: () => ws.close(),
              });
          });
        }
      }
    } catch {
      // not yet
    }
    await sleep(1000);
  }
  throw new Error("no Obsidian page on the emulator");
}

const failures = [];
const check = (what, ok, detail) => {
  log(ok ? "ok  " : "FAIL", what, ok ? "" : JSON.stringify(detail));
  if (!ok) failures.push(what);
};
const screenshot = (name) => writeFileSync(join(work, name), execFileSync("adb", ["-s", SERIAL, "exec-out", "screencap", "-p"]));
let page;
const fileText = () => page.eval(`app.vault.adapter.read(${JSON.stringify(`${dir}/data.json`)})`);
const data = async () => JSON.parse(await fileText());

try {
  adb("shell", "am", "start", "-n", "md.obsidian/.MainActivity");
  page = await connect();
  log("connected");
  await page.eval(`(() => { const k = "mobile-external-vaults"; const v = JSON.parse(localStorage.getItem(k) || "[]"); const p = ${JSON.stringify(VPATH)}; if (!v.includes(p)) v.push(p); localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem("enable-plugin-" + p, "true"); localStorage.setItem("mobile-selected-vault", p); setTimeout(() => location.reload(), 200); return true; })()`);
  page.close();
  await sleep(3000);
  for (let i = 0; ; i++) {
    page = await connect();
    const name = await page.eval(`typeof app !== "undefined" && app.vault && app.workspace ? app.vault.getName() : null`).catch(() => null);
    if (name === vaultName) break;
    // A vault that did not finish opening last time (the emulator was stopped while it was open) opens from a screen that asks first
    await page.eval(`(() => { const open = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Open vault"); open?.click(); return !!open; })()`).catch(() => false);
    page.close();
    if (i > 40) throw new Error(`the vault did not open (${name})`);
    await sleep(1000);
  }
  await page.eval(`(async () => { const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await new Promise((r) => app.workspace.onLayoutReady(r)); await sleep(1500); document.querySelectorAll(".modal-container .modal-header-button").forEach((b) => b.click()); return true; })()`);
  const on = await page.eval(`(async () => {
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    if (!app.plugins.plugins["another-iconize"]) await app.plugins.enablePlugin("another-iconize");
    await new Promise((r) => setTimeout(r, 800));
    document.querySelectorAll(".modal-container .modal-header-button").forEach((b) => b.click());
    return { on: Object.keys(app.plugins.plugins), phone: document.body.hasClass("is-phone"), tablet: document.body.hasClass("is-tablet"), version: navigator.userAgent.match(/obsidian\\/([\\d.]+)/i)?.[1] ?? navigator.userAgent.slice(-40) };
  })()`);
  log("running:", JSON.stringify(on));
  check("the plugin runs", on.on.includes("another-iconize"), on);

  // The file explorer may not be made until its sidebar is shown
  await page.eval(`(async () => {
    app.workspace.leftSplit.expand?.();
    const leaf = app.workspace.getLeavesOfType("file-explorer")[0];
    if (leaf) { await leaf.loadIfDeferred?.(); app.workspace.revealLeaf?.(leaf); }
    await new Promise((r) => setTimeout(r, 800));
    return true;
  })()`);
  const shown = () =>
    page.eval(`(() => {
      const view = app.workspace.getLeavesOfType("file-explorer")[0]?.view;
      const out = {};
      for (const [path, item] of Object.entries(view?.fileItems ?? {})) {
        if (path === "/") continue;
        const el = item.selfEl.querySelector(":scope > .another-iconize-icon");
        out[path] = el === null ? null : el.getAttribute("data-icon") + (el.querySelector("svg") ? "" : " (text)");
      }
      return out;
    })()`);
  const wait = async (test, ms = 4000) => {
    const until = Date.now() + ms;
    let last;
    while (Date.now() < until) {
      last = await shown();
      if (test(last)) return last;
      await sleep(150);
    }
    return last;
  };
  let icons = await shown();
  log("shown:", JSON.stringify(icons));
  check("folders and files show the icons of their kinds, a rule comes before those, and own icons first", icons.A === "lucide-folder" && icons["메모/data"] === "lucide-database" && icons.B === "lucide-star" && icons["README.md"] === "📘 (text)" && icons["A/keep.md"] === "lucide-file-text" && icons["media/pic.png"] === "lucide-image", icons);
  const first = await fileText();
  screenshot("1-loaded.png");

  await page.eval(`app.vault.createFolder("New").then(() => true)`);
  icons = await wait((s) => s.New === "lucide-folder");
  check("a new folder shows the icon of folders without a reload", icons.New === "lucide-folder", icons.New);
  await page.eval(`app.fileManager.renameFile(app.vault.getAbstractFileByPath("B"), "B2").then(() => true)`);
  icons = await wait((s) => s.B2 === "lucide-star");
  await sleep(500);
  check("a renamed folder keeps its own icon, in the file too", icons.B2 === "lucide-star" && (await data()).icons.B2 === "lucide-star", (await data()).icons);
  check("nothing else was written", JSON.stringify(JSON.parse(first).rules) === JSON.stringify((await data()).rules), await fileText());

  // A write through the adapter of Obsidian, as Piecemeal Git does it
  const viaAdapter = asObsidianWrites({ ...(await data()), icons: { ...(await data()).icons, "2026": "lucide-calendar" } });
  await page.eval(`app.vault.adapter.write(${JSON.stringify(`${dir}/data.json`)}, ${JSON.stringify(viaAdapter)}).then(() => true)`);
  icons = await wait((s) => s["2026"] === "lucide-calendar", 5000);
  log("after a write through the adapter, 2026 shows", icons["2026"]);
  // A write from outside the app, as a program with access to the folder does it
  const outside = join(work, "data.json");
  writeFileSync(outside, asObsidianWrites({ ...JSON.parse(viaAdapter), icons: { ...JSON.parse(viaAdapter).icons, A: "lucide-anchor" } }));
  adb("push", outside, `${VPATH}/${dir}/data.json`);
  icons = await wait((s) => s.A === "lucide-anchor", 5000);
  log("after a write from outside the app, A shows", icons.A);

  // Whatever Obsidian told or did not: a change made here keeps what the file holds
  writeFileSync(outside, asObsidianWrites({ ...JSON.parse(readFileSync(outside, "utf8")), icons: { ...JSON.parse(readFileSync(outside, "utf8")).icons, 메모: "lucide-wallet" } }));
  adb("push", outside, `${VPATH}/${dir}/data.json`);
  adb("shell", "touch", "-t", "202001010000", `${VPATH}/${dir}/data.json`);
  await sleep(1000);
  const picked = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const item = app.workspace.getLeavesOfType("file-explorer")[0].view.fileItems["2026"];
    const rect = item.selfEl.getBoundingClientRect();
    item.selfEl.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: rect.left + 20, clientY: rect.top + 5 }));
    await sleep(600);
    const items = [...document.querySelectorAll(".menu .menu-item")];
    const titles = items.map((el) => el.textContent);
    const change = items.find((el) => el.textContent === "Change icon");
    if (!change) return { titles };
    change.click();
    let input = null;
    for (let i = 0; i < 30 && !input; i++) { await sleep(100); input = document.querySelector(".another-iconize-picker .prompt-input"); }
    if (!input) return { titles, noPicker: true };
    input.value = "archive";
    input.dispatchEvent(new Event("input"));
    await sleep(500);
    const first = document.querySelector(".another-iconize-picker .suggestion-item.is-selected");
    const firstText = first?.textContent;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
    await sleep(1200);
    return { titles, firstText };
  })()`);
  log("menu:", JSON.stringify(picked));
  check("the menu has Change icon, and the list finds by name", picked.titles.includes("Change icon") && picked.firstText === "archive", picked);
  icons = await wait((s) => s["2026"] === "lucide-archive" && s["메모"] === "lucide-wallet");
  const after = await data();
  check("the change keeps what came from outside", after.icons["2026"] === "lucide-archive" && after.icons["메모"] === "lucide-wallet" && after.icons.A === "lucide-anchor" && after.icons.B2 === "lucide-star", after.icons);
  check("and all of it shows", icons["2026"] === "lucide-archive" && icons["메모"] === "lucide-wallet" && icons.A === "lucide-anchor", icons);
  screenshot("2-changed.png");

  // The settings tab
  const tab = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    app.setting.open();
    app.setting.openTabById("another-iconize");
    await sleep(1200);
    const doc = app.setting.popout?.win?.document ?? document;
    return [...doc.querySelectorAll(".setting-item-name")].map((e) => e.textContent).filter((t) => t);
  })()`);
  check("the settings tab shows the icons of the kinds, and the rules", ["How icons are chosen", "Folders", "Notes", "Other files", "Rule 1"].every((name) => tab.includes(name)), tab);
  screenshot("3-settings.png");
  await page.eval(`(() => { app.setting.close(); return true; })()`);

  const off = await page.eval(`(async () => { await app.plugins.disablePlugin("another-iconize"); await new Promise((r) => setTimeout(r, 400)); return document.querySelectorAll(".another-iconize-icon").length; })()`);
  check("turned off, no icon stays", off === 0, off);
  const before = await fileText();
  await page.eval(`(async () => { await app.plugins.enablePlugin("another-iconize"); await new Promise((r) => setTimeout(r, 1000)); return true; })()`);
  icons = await shown();
  check("turned on again, the icons are back, and nothing is written", icons.A === "lucide-anchor" && icons["2026"] === "lucide-archive" && (await fileText()) === before, icons);
} catch (error) {
  failures.push(String(error));
  log("ERROR", error);
} finally {
  page?.close();
}
log(failures.length === 0 ? "ALL OK" : `FAILED: ${failures.join("; ")}`);
process.exit(failures.length === 0 ? 0 : 1);
