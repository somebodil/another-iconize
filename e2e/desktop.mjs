// Runs another-iconize inside a real Obsidian (desktop) on a vault made for the test.
// usage: node e2e/desktop.mjs <work dir> <folder with main.js, manifest.json, styles.css> <Obsidian binary> <label> [cdp port]
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [work, pluginDir, obsidian, label, port] = process.argv.slice(2);
const CDP_PORT = Number(port ?? 9341);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...parts) => console.log(`[${label}]`, ...parts);

rmSync(work, { recursive: true, force: true });
const vault = join(work, "vault");
const profile = join(work, "profile");
const write = (file, content) => {
  mkdirSync(join(vault, file, ".."), { recursive: true });
  writeFileSync(join(vault, file), content);
};
const dir = ".obsidian/plugins/another-iconize";
const dataFile = join(vault, dir, "data.json");
for (const file of ["A/X/note.md", "A/keep.md", "B/note.md", "constructor/c.md", "2026/d.md", "notes (old)/e.md", "메모/data/f.md", "README.md"]) {
  write(file, `${file}\n`);
}
mkdirSync(join(vault, "Empty"), { recursive: true });
write(".obsidian/community-plugins.json", JSON.stringify(["another-iconize"]));
// Menus that are drawn in the page, which the test can see and click. On a Mac, Obsidian otherwise uses those of the system.
write(".obsidian/app.json", JSON.stringify({ nativeMenus: false }));
for (const file of ["main.js", "manifest.json", "styles.css"]) {
  write(`${dir}/${file}`, readFileSync(join(pluginDir, file)));
}
const asObsidianWrites = (data) => JSON.stringify(data, undefined, 2);
const first = { icons: { "README.md": "📘", B: "lucide-star" }, rules: [{ pattern: "*", target: "folders", icon: "lucide-folder" }] };
write(`${dir}/data.json`, asObsidianWrites(first));
const firstText = readFileSync(dataFile, "utf8");
mkdirSync(profile, { recursive: true });
writeFileSync(join(profile, "obsidian.json"), JSON.stringify({ vaults: { e2e0000000000002: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }));

const app = spawn(obsidian, [`--user-data-dir=${profile}`, `--remote-debugging-port=${CDP_PORT}`, "--remote-allow-origins=*", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--no-first-run"], { stdio: "ignore", detached: true });

async function connect() {
  for (let i = 0; i < 240; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
      const page = list.find((t) => t.type === "page" && t.url.startsWith("app://obsidian.md/index.html"));
      if (page?.webSocketDebuggerUrl) {
        return await new Promise((resolve, reject) => {
          const ws = new WebSocket(page.webSocketDebuggerUrl);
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
          const send = async (method, params) => {
            const n = ++id;
            const answer = new Promise((r) => waiting.set(n, r));
            ws.send(JSON.stringify({ id: n, method, params }));
            const msg = await answer;
            if (msg.error) throw new Error(JSON.stringify(msg.error));
            return msg.result;
          };
          ws.onopen = () =>
            resolve({
              async eval(expression) {
                const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
                if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
                return result.result.value;
              },
              send,
              async screenshot(file) {
                const result = await send("Page.captureScreenshot", { format: "png" });
                writeFileSync(file, Buffer.from(result.data, "base64"));
              },
              async screenshotOf(title, file) {
                const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
                const target = targets.find((t) => t.type === "page" && t.title.startsWith(title)) ?? page;
                const other = new WebSocket(target.webSocketDebuggerUrl);
                await new Promise((r) => (other.onopen = r));
                other.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png" } }));
                const shot = await new Promise((r) => (other.onmessage = (e) => r(JSON.parse(e.data))));
                writeFileSync(file, Buffer.from(shot.result.data, "base64"));
                other.close();
              },
              close: () => ws.close(),
            });
        });
      }
    } catch {
      // not yet
    }
    await sleep(250);
  }
  throw new Error("Obsidian did not open the vault");
}

const failures = [];
const check = (what, ok, detail) => {
  log(ok ? "ok  " : "FAIL", what, ok ? "" : JSON.stringify(detail));
  if (!ok) failures.push(what);
};
const data = () => JSON.parse(readFileSync(dataFile, "utf8"));
// The same JSON, whatever the order of the keys of objects
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

let page;
try {
  page = await connect();
  await page.eval(`(async () => { const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); while (typeof app === "undefined" || !app.workspace || !app.vault) await sleep(50); await new Promise((r) => app.workspace.onLayoutReady(r)); return true; })()`);
  const version = await page.eval(`(() => { try { return require("obsidian").apiVersion; } catch { return navigator.userAgent; } })()`);
  log("Obsidian", version);
  // The window of the test may never get the focus, and Obsidian puts modals into the window that last had it
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await page.send("Page.bringToFront", {});
  await page.eval(`(() => { window.dispatchEvent(new FocusEvent("focus")); return true; })()`);
  // Obsidian takes the window that last had the focus for the one to put modals into. In a window that never had it, that can be another one.
  log("the window for modals before the test:", await page.eval(`(() => activeWindow === window ? "this one" : "another one, closed: " + activeWindow.closed + ", at " + (() => { try { return activeWindow.location.href; } catch (e) { return String(e); } })())()`));
  const on = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const close = () => document.querySelectorAll(".modal-container .modal-close-button").forEach((b) => b.click());
    // The question whether to trust the author of the vault comes a moment after the vault opens
    for (let i = 0; i < 30; i++) {
      const trust = [...document.querySelectorAll(".modal-container button")].find((b) => b.textContent === "Trust author and enable plugins");
      if (trust) { trust.click(); await sleep(500); break; }
      await sleep(100);
    }
    close();
    await app.plugins.setEnable(true);
    await app.plugins.loadManifests();
    if (!app.plugins.plugins["another-iconize"]) await app.plugins.enablePlugin("another-iconize");
    close();
    await new Promise((r) => setTimeout(r, 500));
    return Object.keys(app.plugins.plugins);
  })()`);
  check("the plugin runs", on.includes("another-iconize"), on);

  // What every item of the file explorer shows: the icon it has, and whether it is drawn as an icon or as text
  const shown = () =>
    page.eval(`(() => {
      const view = app.workspace.getLeavesOfType("file-explorer")[0]?.view;
      const out = {};
      for (const [path, item] of Object.entries(view?.fileItems ?? {})) {
        // Older Obsidian keeps an item for the top of the vault too, which it does not show
        if (path === "/") continue;
        const el = item.selfEl.querySelector(":scope > .another-iconize-icon");
        out[path] = el === null ? null : el.getAttribute("data-icon") + (el.querySelector("svg") ? "" : " (text)") + (el.nextElementSibling === item.innerEl ? "" : " (misplaced)");
      }
      return out;
    })()`);
  const wait = async (what, test, ms = 3000) => {
    const until = Date.now() + ms;
    let last;
    while (Date.now() < until) {
      last = await shown();
      if (test(last)) return last;
      await sleep(100);
    }
    return last;
  };

  let icons = await shown();
  check("folders take the icon of the rule, files have none, and own icons come first", same(icons, {
    "2026": "lucide-folder", A: "lucide-folder", "A/X": "lucide-folder", "A/X/note.md": null, "A/keep.md": null, B: "lucide-star", "B/note.md": null,
    Empty: "lucide-folder", "README.md": "📘 (text)", constructor: "lucide-folder", "constructor/c.md": null, "notes (old)": "lucide-folder", "notes (old)/e.md": null,
    "2026/d.md": null, 메모: "lucide-folder", "메모/data": "lucide-folder", "메모/data/f.md": null,
  }), icons);
  check("loading wrote nothing", readFileSync(dataFile, "utf8") === firstText, readFileSync(dataFile, "utf8"));
  await page.screenshot(join(work, "1-loaded.png"));

  // A new folder gets the icon of the rule at once
  await page.eval(`app.vault.createFolder("New").then(() => true)`);
  icons = await wait("new folder", (s) => s.New === "lucide-folder");
  check("a new folder shows the icon of the rule without a reload", icons.New === "lucide-folder", icons.New);
  await page.eval(`app.vault.create("New/inside.md", "x").then(() => true)`);
  icons = await wait("new file", (s) => "New/inside.md" in s);
  check("a new file in it shows none", icons["New/inside.md"] === null, icons["New/inside.md"]);

  // Renaming a folder that has an icon of its own moves the icon in the file
  await page.eval(`app.fileManager.renameFile(app.vault.getAbstractFileByPath("B"), "B2").then(() => true)`);
  icons = await wait("rename B", (s) => s.B2 === "lucide-star");
  await sleep(300);
  check("a renamed folder keeps its own icon", icons.B2 === "lucide-star" && !("B" in icons), icons);
  check("the file has the icon at the new path", same(data().icons, { "README.md": "📘", B2: "lucide-star" }), data().icons);

  // Renaming one without writes nothing
  const before = readFileSync(dataFile, "utf8");
  const mtime = statSync(dataFile).mtimeMs;
  await page.eval(`app.fileManager.renameFile(app.vault.getAbstractFileByPath("A"), "A1").then(() => true)`);
  icons = await wait("rename A", (s) => s.A1 === "lucide-folder" && s["A1/X"] === "lucide-folder");
  await sleep(500);
  check("a renamed folder without an icon of its own shows the icon of the rule, and so does what is in it", icons.A1 === "lucide-folder" && icons["A1/X"] === "lucide-folder", icons);
  check("and the file is not written", readFileSync(dataFile, "utf8") === before && statSync(dataFile).mtimeMs === mtime, statSync(dataFile).mtimeMs - mtime);

  // A deleted folder with an icon leaves the file alone
  await page.eval(`app.fileManager.renameFile(app.vault.getAbstractFileByPath("README.md"), "B2/README.md").then(() => true)`);
  await sleep(400);
  check("a file moved into a folder takes its icon along", same(data().icons, { B2: "lucide-star", "B2/README.md": "📘" }), data().icons);
  const beforeDelete = readFileSync(dataFile, "utf8");
  await page.eval(`app.vault.delete(app.vault.getAbstractFileByPath("B2"), true).then(() => true)`);
  await sleep(500);
  check("deleting a folder with an icon does not write the file", readFileSync(dataFile, "utf8") === beforeDelete, data());

  // Another program writes the file, as a sync does: Obsidian tells, and the icons follow
  writeFileSync(dataFile, asObsidianWrites({ ...data(), icons: { ...data().icons, "2026": "lucide-calendar" } }));
  icons = await wait("external", (s) => s["2026"] === "lucide-calendar", 5000);
  check("a change from outside shows without a reload", icons["2026"] === "lucide-calendar", icons["2026"]);

  // The same, written with a time in the past: Obsidian does not tell. A change made here then still keeps it.
  writeFileSync(dataFile, asObsidianWrites({ ...data(), icons: { ...data().icons, 메모: "lucide-wallet" } }));
  const past = new Date(Date.now() - 3600_000);
  utimesSync(dataFile, past, past);
  await sleep(1500);
  icons = await shown();
  log("with no word from Obsidian, 메모 shows", icons["메모"]);
  const windows = await page.eval(`(() => { if (activeWindow !== window) { activeWindow = window; activeDocument = document; } return { same: activeWindow === window, focus: document.hasFocus() }; })()`);
  check("modals go into the window of the test", windows.same, windows);
  // Change icon in the menu of a folder, as a person does it
  const picked = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const item = app.workspace.getLeavesOfType("file-explorer")[0].view.fileItems["notes (old)"];
    const rect = item.selfEl.getBoundingClientRect();
    item.selfEl.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: rect.left + 20, clientY: rect.top + 5 }));
    await sleep(300);
    const titles = [...document.querySelectorAll(".menu .menu-item")].map((el) => el.textContent);
    const change = [...document.querySelectorAll(".menu .menu-item")].find((el) => el.textContent === "Change icon");
    if (!change) return { titles };
    change.click();
    let input = null;
    for (let i = 0; i < 30 && !input; i++) { await sleep(100); input = document.querySelector(".another-iconize-picker .prompt-input"); }
    if (!input) return { titles, noPicker: true, modals: [...document.querySelectorAll(".modal-container")].map((m) => m.textContent.slice(0, 60)) };
    input.value = "archive";
    input.dispatchEvent(new Event("input"));
    await sleep(300);
    const first = document.querySelector(".another-iconize-picker .suggestion-item.is-selected");
    const firstText = first?.textContent;
    const hasIcon = !!first?.querySelector(".another-iconize-suggestion-icon svg");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
    await sleep(800);
    return { titles, firstText, hasIcon };
  })()`);
  log("menu:", JSON.stringify(picked));
  check("the menu of a folder has Change icon", picked.titles.includes("Change icon"), picked.titles);
  check("the list of icons finds by name and shows each icon", picked.firstText === "archive" && picked.hasIcon, picked);
  check("the change keeps what the file got while Obsidian said nothing", data().icons["메모"] === "lucide-wallet" && data().icons["notes (old)"] === "lucide-archive", data().icons);
  icons = await wait("both", (s) => s["notes (old)"] === "lucide-archive" && s["메모"] === "lucide-wallet");
  check("and both show", icons["notes (old)"] === "lucide-archive" && icons["메모"] === "lucide-wallet", icons);
  await page.screenshot(join(work, "2-changed.png"));

  // An emoji typed into the list
  const emoji = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const plugin = app.plugins.plugins["another-iconize"];
    plugin.pickIcon((icon) => void plugin.changeIcons((d) => ({ ...d, icons: { ...d.icons, Empty: icon } })));
    let input = null;
    for (let i = 0; i < 30 && !input; i++) { await sleep(100); input = document.querySelector(".another-iconize-picker .prompt-input"); }
    if (!input) return "no picker: " + [...document.querySelectorAll(".modal-container")].map((m) => m.textContent.slice(0, 60)).join(" | ");
    input.value = "🗂️";
    input.dispatchEvent(new Event("input"));
    await sleep(300);
    const first = document.querySelector(".another-iconize-picker .suggestion-item.is-selected")?.textContent;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
    await sleep(600);
    return first;
  })()`);
  icons = await shown();
  check("an emoji that is typed in becomes the icon", emoji === "🗂️🗂️" && icons.Empty === "🗂️ (text)", { emoji, shown: icons.Empty });

  // A file that cannot be read is not written, and Obsidian says so
  const broken = '<<<<<<< ours\n{"icons": {}}\n=======\n{"icons": {"x": "y"}}\n>>>>>>> theirs\n';
  writeFileSync(dataFile, broken);
  await sleep(1200);
  const notices = await page.eval(`(async () => {
    const plugin = app.plugins.plugins["another-iconize"];
    await plugin.change((d) => ({ ...d, icons: { ...d.icons, New: "lucide-x" } }));
    await new Promise((r) => setTimeout(r, 300));
    return [...document.querySelectorAll(".notice")].map((n) => n.textContent);
  })()`);
  check("a file that cannot be read stays as it is", readFileSync(dataFile, "utf8") === broken, readFileSync(dataFile, "utf8").slice(0, 80));
  check("and a notice says why", notices.some((n) => n.startsWith("The change was not saved")), notices);
  icons = await shown();
  check("the icons stay as they were", icons["notes (old)"] === "lucide-archive" && icons.A1 === "lucide-folder", icons);
  writeFileSync(dataFile, asObsidianWrites({ icons: { "notes (old)": "lucide-archive" }, rules: [{ pattern: "*", target: "folders", icon: "lucide-folder" }], later: { kept: 1 } }));
  icons = await wait("fixed", (s) => s["메모"] === "lucide-folder", 5000);
  check("once the file is right again, it is read", icons["메모"] === "lucide-folder", icons["메모"]);

  // Remove icon in the menu
  const removed = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const item = app.workspace.getLeavesOfType("file-explorer")[0].view.fileItems["notes (old)"];
    item.selfEl.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 30, clientY: 30 }));
    await sleep(300);
    const remove = [...document.querySelectorAll(".menu .menu-item")].find((el) => el.textContent === "Remove icon");
    remove?.click();
    await sleep(600);
    return !!remove;
  })()`);
  check("Remove icon takes the own icon away, and the rule shows again", removed && !("notes (old)" in data().icons) && (await shown())["notes (old)"] === "lucide-folder", data());
  check("what the plugin does not know stays in the file", same(data().later, { kept: 1 }), data());

  // The settings tab
  const tab = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    activeWindow = window; activeDocument = document;
    app.setting.open();
    app.setting.openTabById("another-iconize");
    await sleep(800);
    // Newer Obsidian opens the settings in a window of their own
    const doc = app.setting.popout?.win?.document ?? document;
    window.__settingsDoc = doc;
    const text = () => [...doc.querySelectorAll(".mod-settings .setting-item-name")].map((e) => e.textContent);
    const names = text();
    // Add a rule: the + of the list in Obsidian 1.13 and later, the button before
    const add = [...doc.querySelectorAll(".mod-settings button, .mod-settings .clickable-icon")].find((b) => b.textContent === "Add rule" || b.getAttribute("aria-label") === "Add rule");
    add?.click();
    await sleep(600);
    const afterAdd = text();
    // Change the pattern of the new rule
    const inputs = [...doc.querySelectorAll(".mod-settings .another-iconize-rule input[type=text]")];
    const last = inputs[inputs.length - 1];
    if (last) { last.value = "2026"; last.dispatchEvent(new last.ownerDocument.defaultView.Event("input")); }
    await sleep(1000);
    const selects = [...doc.querySelectorAll(".mod-settings .another-iconize-rule select:not(.is-measuring)")];
    const lastSelect = selects[selects.length - 1];
    if (lastSelect) { lastSelect.value = "all"; lastSelect.dispatchEvent(new lastSelect.ownerDocument.defaultView.Event("change")); }
    await sleep(600);
    return { names, afterAdd, inputs: inputs.length, hadAdd: !!add };
  })()`);
  log("settings:", JSON.stringify(tab));
  await page.screenshotOf("Settings", join(work, "3-settings.png"));
  check("the tab shows the rule", tab.names.includes("Rule 1") && tab.names.includes("How rules work"), tab.names);
  check("Add rule adds one", tab.hadAdd && tab.afterAdd.includes("Rule 2"), tab);
  check("its pattern and kind are saved as they are changed", same(data().rules[1], { pattern: "2026", target: "all", icon: "lucide-folder" }), data().rules);
  // The icon of the new rule, with its button and the list of icons
  const ruleIcon = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const doc = window.__settingsDoc;
    const buttons = [...doc.querySelectorAll(".mod-settings .another-iconize-rule button")].filter((b) => b.getAttribute("aria-label") === "Change icon");
    buttons[buttons.length - 1].click();
    let input = null;
    for (let i = 0; i < 30 && !input; i++) { await sleep(100); input = (activeDocument ?? document).querySelector(".another-iconize-picker .prompt-input") ?? document.querySelector(".another-iconize-picker .prompt-input"); }
    if (!input) return "no picker";
    input.value = "calendar";
    input.dispatchEvent(new input.ownerDocument.defaultView.Event("input"));
    await sleep(300);
    input.dispatchEvent(new input.ownerDocument.defaultView.KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
    await sleep(800);
    return buttons[buttons.length - 1].querySelector("svg") ? "drawn" : "not drawn";
  })()`);
  check("the icon of a rule is changed with its button", data().rules[1].icon === "lucide-calendar" && ruleIcon === "drawn", { ruleIcon, rules: data().rules });
  icons = await shown();
  check("a later rule gives way to one before it", icons["2026"] === "lucide-folder", icons["2026"]);
  // Move the new rule up, in the way that each Obsidian has: with a button before 1.13, with onReorder after
  const moved = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const doc = window.__settingsDoc;
    const up = [...doc.querySelectorAll(".mod-settings .clickable-icon")].filter((b) => b.getAttribute("aria-label") === "Move up");
    if (up.length > 0) { up[up.length - 1].click(); await sleep(600); return "button"; }
    const list = app.setting.activeTab.getSettingDefinitions().find((d) => d.type === "list");
    list.onReorder(1, 0);
    await sleep(600);
    return "onReorder";
  })()`);
  check(`a rule moves up (${moved})`, data().rules[0].pattern === "2026" && data().rules[1].pattern === "*", data().rules);
  icons = await wait("moved rule", (s) => s["2026"] === "lucide-calendar");
  check("moved before the other, the rule gives its icon", icons["2026"] === "lucide-calendar" && icons.A1 === "lucide-folder", icons);
  const deleted = await page.eval(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const doc = window.__settingsDoc;
    const del = [...doc.querySelectorAll(".mod-settings .clickable-icon")].filter((b) => b.getAttribute("aria-label") === "Delete rule");
    if (del.length > 0) { del[0].click(); await sleep(600); return "button"; }
    const list = app.setting.activeTab.getSettingDefinitions().find((d) => d.type === "list");
    list.onDelete(0);
    await sleep(600);
    return "onDelete";
  })()`);
  check(`a rule is deleted (${deleted})`, data().rules.length === 1 && data().rules[0].pattern === "*", data().rules);
  // A change from outside while the tab is open shows in it
  writeFileSync(dataFile, asObsidianWrites({ ...data(), rules: [...data().rules, { pattern: "*.md", target: "files", icon: "lucide-file-text" }] }));
  await sleep(2000);
  const afterOutside = await page.eval(`[...window.__settingsDoc.querySelectorAll(".mod-settings .setting-item-name")].map((e) => e.textContent)`);
  check("a rule added outside shows in the open tab", afterOutside.includes("Rule 2"), afterOutside);
  await page.eval(`(() => { app.setting.close(); return true; })()`);
  icons = await wait("md rule", (s) => s["2026/d.md"] === "lucide-file-text");
  check("and gives its icon", icons["2026/d.md"] === "lucide-file-text", icons["2026/d.md"]);

  // Turned off, it takes every icon away; turned on, they are back
  const off = await page.eval(`(async () => { await app.plugins.disablePlugin("another-iconize"); await new Promise((r) => setTimeout(r, 300)); return document.querySelectorAll(".another-iconize-icon").length; })()`);
  check("turned off, no icon stays", off === 0, off);
  const textBeforeOn = readFileSync(dataFile, "utf8");
  await page.eval(`(async () => { await app.plugins.enablePlugin("another-iconize"); await new Promise((r) => setTimeout(r, 600)); return true; })()`);
  icons = await shown();
  check("turned on again, they are back", icons.A1 === "lucide-folder" && icons["2026/d.md"] === "lucide-file-text", icons);
  check("and turning on wrote nothing", readFileSync(dataFile, "utf8") === textBeforeOn, "");

  // An icon that this Obsidian does not have, as one from a newer version, shows nothing and takes no room
  writeFileSync(dataFile, asObsidianWrites({ ...data(), icons: { ...data().icons, "2026/d.md": "lucide-no-such-icon" } }));
  const unknown = await page.eval(`(async () => {
    const view = app.workspace.getLeavesOfType("file-explorer")[0].view;
    // Only an item that is shown has a style: the folder around it is opened
    view.revealInFolder(app.vault.getAbstractFileByPath("2026/d.md"));
    for (let i = 0; i < 40; i++) {
      const el = app.workspace.getLeavesOfType("file-explorer")[0].view.fileItems["2026/d.md"].selfEl.querySelector(":scope > .another-iconize-icon");
      if (el?.getAttribute("data-icon") === "lucide-no-such-icon") if (el.isConnected) return { children: el.childElementCount, text: el.textContent, display: getComputedStyle(el).display };
      await new Promise((r) => setTimeout(r, 100));
    }
    return null;
  })()`);
  check("an icon that Obsidian does not have shows nothing and takes no room", unknown !== null && unknown.children === 0 && unknown.text === "" && unknown.display === "none", unknown);

  // The command
  const command = await page.eval(`(() => Object.keys(app.commands.commands).filter((id) => id.startsWith("another-iconize:")))()`);
  check("the command is there", same(command, ["another-iconize:change-icon-of-current-file"]), command);
  const errors = await page.eval(`(() => (window.__errors ?? []).length)()`);
  log("errors seen:", errors);
} catch (error) {
  failures.push(String(error));
  log("ERROR", error);
} finally {
  page?.close();
  if (process.env.KEEP) {
    log("left running on port", CDP_PORT);
    process.exit(failures.length === 0 ? 0 : 1);
  }
  try {
    process.kill(-app.pid, "SIGTERM");
  } catch {}
  await sleep(1500);
  try {
    process.kill(-app.pid, "SIGKILL");
  } catch {}
}
log(failures.length === 0 ? "ALL OK" : `FAILED: ${failures.join("; ")}`);
process.exit(failures.length === 0 ? 0 : 1);
