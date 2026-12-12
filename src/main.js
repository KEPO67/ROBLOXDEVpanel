// Roblox Dev Panel — processus principal (Electron)
const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, clipboard } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn, execFile } = require("node:child_process");

let pty = null;
try {
  pty = require("node-pty");
} catch (err) {
  console.error("node-pty indisponible :", err.message);
}

const IS_WIN = process.platform === "win32";
const ROOT = app.isPackaged ? path.join(process.resourcesPath, "app.asar.unpacked") : path.join(__dirname, "..");
const TOOLS_DIR = path.join(ROOT, "tools");
const TEMPLATE_DIR = path.join(ROOT, "template");

let win = null;

// ------------------------------------------------------------------
// Réglages (userData/settings.json). La clé Gemini est chiffrée par Windows.
// ------------------------------------------------------------------
const SETTINGS_FILE = () => path.join(app.getPath("userData"), "settings.json");

function defaultSettings() {
  return {
    gamesDir: path.join(app.getPath("documents"), "RobloxGames"),
    importedGames: [],
    blenderPath: "",
    studioPath: "",
    geminiKeyEnc: "",
    lastGame: "",
    // Apparence
    accent: "#5b8cff",
    fontSize: 14,
    density: "normal",
    // Claude
    claudeModel: "",
    claudePermission: "",
    maxTabs: 6,
    // Comportement
    autoRojo: false,
    notify: true,
    theme: "dark",
  };
}

const PUBLIC_KEYS = ["gamesDir", "blenderPath", "studioPath", "lastGame", "accent", "fontSize", "density", "claudeModel", "claudePermission", "maxTabs", "autoRojo", "notify", "theme"];

function loadSettings() {
  try {
    return { ...defaultSettings(), ...JSON.parse(fs.readFileSync(SETTINGS_FILE(), "utf8")) };
  } catch {
    return defaultSettings();
  }
}

function saveSettings(s) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE()), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE(), JSON.stringify(s, null, 2));
}

function getGeminiKey() {
  const s = loadSettings();
  if (!s.geminiKeyEnc) return "";
  try {
    const buf = Buffer.from(s.geminiKeyEnc, "base64");
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString("utf8");
  } catch {
    return "";
  }
}

function setGeminiKey(key) {
  const s = loadSettings();
  if (!key) s.geminiKeyEnc = "";
  else if (safeStorage.isEncryptionAvailable()) s.geminiKeyEnc = safeStorage.encryptString(key).toString("base64");
  else s.geminiKeyEnc = Buffer.from(key, "utf8").toString("base64");
  saveSettings(s);
}

// ------------------------------------------------------------------
// Commande "nanobanana" : petits lanceurs ajoutés au PATH du terminal
// ------------------------------------------------------------------
const BIN_DIR = () => path.join(app.getPath("userData"), "bin");

function ensureLaunchers() {
  const dir = BIN_DIR();
  fs.mkdirSync(dir, { recursive: true });
  const exe = process.execPath;
  const script = path.join(TOOLS_DIR, "nanobanana.mjs");
  const fwd = (p) => p.replace(/\\/g, "/");

  // PowerShell / cmd
  fs.writeFileSync(
    path.join(dir, "nanobanana.cmd"),
    `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"${exe}" "${script}" %*\r\n`
  );
  // Git Bash (utilisé par Claude Code sous Windows) / macOS / Linux
  const sh = path.join(dir, "nanobanana");
  fs.writeFileSync(sh, `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${fwd(exe)}" "${fwd(script)}" "$@"\n`);
  try {
    fs.chmodSync(sh, 0o755);
  } catch {}
}

function terminalEnv() {
  const env = { ...process.env };
  const sep = IS_WIN ? ";" : ":";
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") || "PATH";
  // Dossiers où Claude Code, npm, Rokit et uv s'installent souvent (pas toujours dans le PATH hérité)
  const home = os.homedir();
  const extra = IS_WIN
    ? [
        path.join(home, ".local", "bin"),
        path.join(process.env.APPDATA || "", "npm"),
        path.join(process.env.LOCALAPPDATA || "", "Programs", "claude"),
        path.join(process.env.LOCALAPPDATA || "", "AnthropicClaude"),
        path.join(home, ".rokit", "bin"),
        path.join(home, ".cargo", "bin"),
      ]
    : [path.join(home, ".local", "bin"), path.join(home, ".rokit", "bin"), "/opt/homebrew/bin", "/usr/local/bin"];
  const current = (env[pathKey] || "").split(sep);
  const add = extra.filter((d) => d && exists(d) && !current.includes(d));
  env[pathKey] = [BIN_DIR(), ...add, ...current].join(sep);
  const key = getGeminiKey();
  if (key) env.GEMINI_API_KEY = key;
  env.DEVPANEL = "1";
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

// ------------------------------------------------------------------
// Utilitaires
// ------------------------------------------------------------------
function run(cmd, args = [], opts = {}) {
  return new Promise((resolve) => {
    // Avec shell:true sous Windows, les arguments contenant des espaces doivent être entre guillemets
    const safeArgs = IS_WIN ? args.map((a) => (/[\s&()]/.test(a) ? `"${a}"` : a)) : args;
    execFile(
      cmd,
      safeArgs,
      { cwd: opts.cwd, env: opts.env || terminalEnv(), timeout: opts.timeout || 15000, shell: IS_WIN, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({ ok: !err, code: err ? err.code : 0, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") });
      }
    );
  });
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function exists(p) {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------
// Jeux
// ------------------------------------------------------------------
function describeGame(dir) {
  let files = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const place = files.find((f) => /\.rbxlx?$/i.test(f));
  let link = {};
  try {
    link = JSON.parse(fs.readFileSync(path.join(dir, ".devpanel.json"), "utf8"));
  } catch {}
  return {
    universeId: link.universeId || "",
    placeId: link.placeId || "",
    name: path.basename(dir),
    path: dir,
    place: place ? path.join(dir, place) : "",
    rojo: files.includes("default.project.json"),
    claudeMd: files.includes("CLAUDE.md"),
  };
}

function listGames() {
  const s = loadSettings();
  const games = [];
  const hidden = s.hiddenGames || [];
  if (exists(s.gamesDir)) {
    for (const entry of fs.readdirSync(s.gamesDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith(".") && !hidden.includes(path.join(s.gamesDir, entry.name))) {
        const g = describeGame(path.join(s.gamesDir, entry.name));
        if (g) games.push(g);
      }
    }
  }
  for (const p of s.importedGames) {
    if (exists(p) && !games.some((g) => g.path === p)) {
      const g = describeGame(p);
      if (g) games.push({ ...g, imported: true });
    }
  }
  return games.sort((a, b) => a.name.localeCompare(b.name));
}

function copyTemplate(src, dest, gameName) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyTemplate(from, to, gameName);
    else if (!exists(to)) {
      const content = fs.readFileSync(from, "utf8").replaceAll("{{GAME_NAME}}", gameName);
      fs.writeFileSync(to, content);
    }
  }
}

async function createGame(name) {
  if (!/^[A-Za-z][A-Za-z0-9_]{1,40}$/.test(name || "")) {
    return { ok: false, msg: "Nom invalide : lettres sans accent, chiffres et _ (ex. ChasseAuTresor)." };
  }
  const s = loadSettings();
  const dir = path.join(s.gamesDir, name);
  if (exists(dir)) return { ok: false, msg: "Un jeu avec ce nom existe déjà." };
  copyTemplate(TEMPLATE_DIR, dir, name);
  const rokit = await run("rokit", ["install", "--no-trust-check"], { cwd: dir, timeout: 120000 });
  return {
    ok: true,
    path: dir,
    msg: rokit.ok ? `${name} créé, outils installés.` : `${name} créé. (Rokit : lance « rokit install » dans le dossier si besoin.)`,
  };
}

// Retrouve un jeu Roblox à partir de l'identifiant de l'univers ou du lieu de départ
async function fetchJson(url) {
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

function folderName(name) {
  const clean = (name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_ ]/g, "")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("");
  return clean.slice(0, 40);
}

async function importById({ universeId, placeId, name }) {
  universeId = String(universeId || "").replace(/\D/g, "");
  placeId = String(placeId || "").replace(/\D/g, "");
  if (!/^\d{3,20}$/.test(universeId)) return { ok: false, msg: "Identifiant de l'univers invalide : colle seulement les chiffres." };
  if (!/^\d{3,20}$/.test(placeId)) return { ok: false, msg: "Identifiant de l'emplacement de départ invalide : colle seulement les chiffres." };

  // Déjà importé ?
  const existing = listGames().find((g) => g.universeId === universeId || g.placeId === placeId);
  if (existing) return { ok: true, path: existing.path, msg: `${existing.name} est déjà dans ta liste.` };

  // Le nom est facultatif : s'il est vide, on essaie de le récupérer sur Roblox
  let realName = (name || "").trim();
  if (!realName) {
    try {
      const g = await fetchJson(`https://games.roblox.com/v1/games?universeIds=${universeId}`);
      realName = (g.data && g.data[0] && g.data[0].name) || "";
    } catch (err) {
      console.warn("Roblox API :", err.message);
    }
  }
  const finalName = folderName(realName);
  if (!finalName) return { ok: false, needName: true, msg: "Nom du jeu introuvable sur Roblox : écris-le dans la case « Nom du jeu »." };

  const s = loadSettings();
  let dir = path.join(s.gamesDir, finalName);
  if (exists(dir)) dir = path.join(s.gamesDir, finalName + "_" + placeId);
  copyTemplate(TEMPLATE_DIR, dir, finalName);
  const link = { name: realName, universeId, placeId };
  fs.writeFileSync(path.join(dir, ".devpanel.json"), JSON.stringify(link, null, 2));

  // Ajoute les identifiants dans le CLAUDE.md du jeu
  const md = path.join(dir, "CLAUDE.md");
  try {
    const content = fs.readFileSync(md, "utf8");
    if (!content.includes("Identifiants Roblox")) {
      fs.appendFileSync(md, `\n## Identifiants Roblox\n- Nom : ${realName}\n- Univers : ${universeId}\n- Emplacement de départ : ${placeId}\n`);
    }
  } catch {}
  run("rokit", ["install", "--no-trust-check"], { cwd: dir, timeout: 120000 });
  return { ok: true, path: dir, msg: `${realName} importé.` };
}

async function importGame() {
  const res = await dialog.showOpenDialog(win, { title: "Importer un jeu", properties: ["openDirectory"] });
  if (res.canceled || !res.filePaths[0]) return { ok: false };
  const dir = res.filePaths[0];
  const s = loadSettings();
  if (!s.importedGames.includes(dir)) s.importedGames.push(dir);
  s.hiddenGames = (s.hiddenGames || []).filter((p) => p !== dir);
  saveSettings(s);
  // Ajoute le CLAUDE.md du modèle s'il n'y en a pas (rien n'est écrasé)
  const md = path.join(dir, "CLAUDE.md");
  if (!exists(md)) {
    const content = fs.readFileSync(path.join(TEMPLATE_DIR, "CLAUDE.md"), "utf8").replaceAll("{{GAME_NAME}}", path.basename(dir));
    fs.writeFileSync(md, content);
  }
  return { ok: true, path: dir };
}

// ------------------------------------------------------------------
// Terminaux Claude Code (un par onglet)
// ------------------------------------------------------------------
const terms = new Map();

function claudeCommand() {
  const st = loadSettings();
  const args = ["claude"];
  if (/^[a-z0-9.\-]+$/i.test(st.claudeModel || "")) args.push("--model", st.claudeModel);
  if (["acceptEdits", "plan"].includes(st.claudePermission)) args.push("--permission-mode", st.claudePermission);
  return args.join(" ");
}

function startTerminal(id, cwd, cols, rows) {
  stopTerminal(id);
  if (!pty) {
    send("term:data", { id, data: "\r\n[node-pty n'a pas pu se charger : voir README, section Dépannage]\r\n" });
    return false;
  }
  if (terms.size >= Math.max(1, loadSettings().maxTabs || 6)) {
    send("term:data", { id, data: "\r\n[Nombre maximum de conversations atteint : voir Réglages > Claude]\r\n" });
    return false;
  }
  const cmd = claudeCommand();
  const shellCmd = IS_WIN ? "powershell.exe" : process.env.SHELL || "bash";
  const args = IS_WIN ? ["-NoLogo", "-NoExit", "-Command", cmd] : ["-lc", `${cmd}; exec $SHELL`];
  const t = pty.spawn(shellCmd, args, {
    name: "xterm-256color",
    cols: cols || 100,
    rows: rows || 30,
    cwd: cwd && exists(cwd) ? cwd : os.homedir(),
    env: terminalEnv(),
  });
  terms.set(id, t);
  t.onData((data) => send("term:data", { id, data }));
  t.onExit(({ exitCode }) => {
    if (terms.get(id) === t) {
      terms.delete(id);
      send("term:exit", { id, exitCode });
    }
  });
  return true;
}

function stopTerminal(id) {
  const t = terms.get(id);
  if (t) {
    terms.delete(id);
    try {
      t.kill();
    } catch {}
  }
}

function stopAllTerminals() {
  for (const id of [...terms.keys()]) stopTerminal(id);
}

// ------------------------------------------------------------------
// Supprimer un projet
// ------------------------------------------------------------------
async function deleteGame(dir) {
  const st = loadSettings();
  const inGamesDir = path.resolve(dir).startsWith(path.resolve(st.gamesDir) + path.sep);
  const imported = st.importedGames.includes(dir);
  if (!inGamesDir && !imported) return { ok: false, msg: "Ce dossier n'est pas un projet de l'app." };

  const { response } = await dialog.showMessageBox(win, {
    type: "warning",
    title: "Supprimer le projet",
    message: `Supprimer « ${path.basename(dir)} » ?`,
    detail: "Le jeu publié sur Roblox ne sera pas touché.\n\n• Corbeille : le dossier va dans la corbeille Windows (récupérable).\n• Retirer de la liste : le dossier reste sur ton PC.",
    buttons: ["Mettre à la corbeille", "Retirer de la liste", "Annuler"],
    defaultId: 2,
    cancelId: 2,
    noLink: true,
  });
  if (response === 2) return { ok: false, cancelled: true };

  stopAllTerminals();
  stopRojo();
  st.importedGames = st.importedGames.filter((p) => p !== dir);
  if (st.lastGame === dir) st.lastGame = "";

  if (response === 0) {
    try {
      await shell.trashItem(dir);
    } catch (err) {
      saveSettings(st);
      return { ok: false, msg: "Impossible de mettre à la corbeille : " + err.message };
    }
    saveSettings(st);
    return { ok: true, msg: `${path.basename(dir)} mis à la corbeille.` };
  }
  // Retirer de la liste : un dossier du dossier des jeux est marqué comme masqué
  if (inGamesDir) {
    st.hiddenGames = [...new Set([...(st.hiddenGames || []), dir])];
  }
  saveSettings(st);
  return { ok: true, msg: `${path.basename(dir)} retiré de la liste.` };
}

// ------------------------------------------------------------------
// Studio, Blender, MCP, outils
// ------------------------------------------------------------------
function findStudio() {
  const s = loadSettings();
  if (s.studioPath && exists(s.studioPath)) return s.studioPath;
  if (!IS_WIN) return "";
  const versions = path.join(process.env.LOCALAPPDATA || "", "Roblox", "Versions");
  let best = "";
  let bestTime = 0;
  try {
    for (const v of fs.readdirSync(versions)) {
      const exe = path.join(versions, v, "RobloxStudioBeta.exe");
      if (exists(exe)) {
        const t = fs.statSync(exe).mtimeMs;
        if (t > bestTime) {
          best = exe;
          bestTime = t;
        }
      }
    }
  } catch {}
  return best;
}

function findBlender() {
  const s = loadSettings();
  if (s.blenderPath && exists(s.blenderPath)) return s.blenderPath;
  if (!IS_WIN) return "blender";
  const base = path.join(process.env.ProgramFiles || "C:\\Program Files", "Blender Foundation");
  try {
    const dirs = fs.readdirSync(base).sort().reverse();
    for (const d of dirs) {
      const exe = path.join(base, d, "blender.exe");
      if (exists(exe)) return exe;
    }
  } catch {}
  return "";
}

async function openStudio(game) {
  if (game && game.placeId) {
    const uni = game.universeId ? `+universeId:${game.universeId}` : "";
    await shell.openExternal(`roblox-studio:1+launchmode:edit+task:EditPlace+placeId:${game.placeId}${uni}`);
    return { ok: true, msg: `Ouverture de ${game.name} dans Studio…` };
  }
  if (game && game.place && exists(game.place)) {
    const err = await shell.openPath(game.place);
    return { ok: !err, msg: err || "Ouverture du jeu dans Studio…" };
  }
  const exe = findStudio();
  if (exe) {
    spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
    return { ok: true, msg: "Studio se lance…" };
  }
  await shell.openExternal("roblox-studio:");
  return { ok: true, msg: "Lancement de Studio…" };
}

function openBlender() {
  const exe = findBlender();
  if (!exe) return { ok: false, msg: "Blender introuvable : indique son chemin dans Réglages." };
  spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
  return { ok: true, msg: "Blender se lance…" };
}

async function windowsStatus() {
  if (!IS_WIN) return { studio: false, blender: false, figma: false };
  const r = await run("tasklist", ["/FO", "CSV", "/NH"], { timeout: 8000 });
  const out = r.out.toLowerCase();
  return { studio: out.includes("robloxstudiobeta.exe"), blender: out.includes("blender.exe"), figma: out.includes("figma.exe") };
}

async function mcpStatus(cwd) {
  const r = await run("claude", ["mcp", "list"], { cwd, timeout: 45000 });
  if (!r.ok && !r.out) return { claude: false, roblox: "absent", blender: "absent", raw: r.err };
  const lines = r.out.split(/\r?\n/);
  const state = (re) => {
    const line = lines.find((l) => re.test(l));
    if (!line) return "absent";
    if (/needs auth|authenticat/i.test(line)) return "auth";
    return /✓|✔|connected/i.test(line) && !/✗|failed|not connected/i.test(line) ? "connecté" : "erreur";
  };
  // Plusieurs MCP Figma possibles (« claude.ai Figma », « figma »…) : on garde le meilleur état
  const best = (re) => {
    const states = lines.filter((l) => re.test(l)).map((l) => {
      if (/needs auth|authenticat/i.test(l)) return "auth";
      return /✓|✔|connected/i.test(l) && !/✗|failed|not connected/i.test(l) ? "connecté" : "erreur";
    });
    for (const st of ["connecté", "auth", "erreur"]) if (states.includes(st)) return st;
    return "absent";
  };
  return { claude: true, roblox: best(/roblox/i), blender: best(/blender/i), figma: best(/figma/i), raw: r.out };
}

async function addMcp(which) {
  let args;
  if (which === "roblox") {
    if (IS_WIN) {
      const bat = path.join(process.env.LOCALAPPDATA || "", "Roblox", "mcp.bat");
      args = ["mcp", "add", "--scope", "user", "--transport", "stdio", "Roblox_Studio", "--", "cmd.exe", "/c", bat];
    } else {
      args = ["mcp", "add", "--scope", "user", "--transport", "stdio", "Roblox_Studio", "--", "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP"];
    }
  } else if (which === "blender") {
    args = ["mcp", "add", "--scope", "user", "blender", "--", "uvx", "blender-mcp"];
  } else if (which === "figma") {
    args = ["mcp", "add", "--scope", "user", "--transport", "http", "figma", "https://mcp.figma.com/mcp"];
  } else return { ok: false, msg: "MCP inconnu" };
  const r = await run("claude", args, { timeout: 30000 });
  return { ok: r.ok, msg: r.ok ? "Ajouté. Clique sur Redémarrer pour que Claude le charge." : r.err || r.out };
}

async function toolVersions(cwd) {
  const check = async (cmd) => {
    const r = await run(cmd, ["--version"], { cwd, timeout: 10000 });
    const m = (r.out + " " + r.err).match(/\d+\.\d+\.\d+/);
    return r.ok && m ? m[0] : "";
  };
  const [claude, rokit, rojo, stylua, selene] = await Promise.all(["claude", "rokit", "rojo", "stylua", "selene"].map(check));
  return { claude, rokit, rojo, stylua, selene, blender: findBlender() ? "trouvé" : "", gemini: getGeminiKey() ? "ok" : "" };
}

// ------------------------------------------------------------------
// Rojo serve
// ------------------------------------------------------------------
let rojoProc = null;

function startRojo(cwd) {
  stopRojo();
  if (!exists(path.join(cwd, "default.project.json"))) return { ok: false, msg: "Pas de default.project.json dans ce jeu." };
  rojoProc = spawn("rojo", ["serve"], { cwd, env: terminalEnv(), shell: IS_WIN, windowsHide: true });
  rojoProc.stdout.on("data", (d) => send("rojo:log", String(d)));
  rojoProc.stderr.on("data", (d) => send("rojo:log", String(d)));
  rojoProc.on("exit", (code) => {
    send("rojo:state", false);
    send("rojo:log", `\n[rojo arrêté, code ${code}]\n`);
    rojoProc = null;
  });
  send("rojo:state", true);
  return { ok: true, msg: "Rojo lancé. Dans Studio : plugin Rojo → Connect." };
}

function stopRojo() {
  if (rojoProc) {
    const p = rojoProc;
    rojoProc = null;
    if (IS_WIN) spawn("taskkill", ["/pid", String(p.pid), "/T", "/F"], { windowsHide: true });
    else p.kill();
  }
}

// ------------------------------------------------------------------
// Fenêtre
// ------------------------------------------------------------------
function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 1000,
    minWidth: 1100,
    minHeight: 680,
    backgroundColor: "#0d0f14",
    title: "Roblox Dev Panel",
    icon: path.join(ROOT, "build", "icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: IS_WIN ? { color: "#0d0f14", symbolColor: "#9aa3b5", height: 40 } : false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  win.loadFile(path.join(__dirname, "renderer", "index.html"));
}

// ------------------------------------------------------------------
// Mises à jour automatiques (GitHub Releases)
// ------------------------------------------------------------------
let updater = null;
function setupUpdates() {
  if (!app.isPackaged) return;
  try {
    updater = require("electron-updater").autoUpdater;
  } catch (err) {
    console.error("electron-updater indisponible :", err.message);
    return;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on("checking-for-update", () => send("update:state", { state: "checking" }));
  updater.on("update-available", (i) => send("update:state", { state: "downloading", version: i.version }));
  updater.on("update-not-available", () => send("update:state", { state: "none" }));
  updater.on("download-progress", (p) => send("update:state", { state: "downloading", percent: Math.round(p.percent) }));
  updater.on("update-downloaded", (i) => send("update:state", { state: "ready", version: i.version }));
  updater.on("error", (err) => send("update:state", { state: "error", msg: String(err && err.message ? err.message : err).slice(0, 200) }));
  setTimeout(() => updater.checkForUpdates().catch(() => {}), 5000);
  setInterval(() => updater.checkForUpdates().catch(() => {}), 4 * 60 * 60 * 1000);
}

app.whenReady().then(() => {
  ensureLaunchers();
  const s = loadSettings();
  fs.mkdirSync(s.gamesDir, { recursive: true });

  ipcMain.handle("settings:get", () => {
    const st = loadSettings();
    const out = { hasGeminiKey: !!getGeminiKey(), version: app.getVersion(), platform: process.platform };
    for (const k of PUBLIC_KEYS) out[k] = st[k];
    return out;
  });
  ipcMain.handle("settings:set", (_e, patch) => {
    const st = loadSettings();
    for (const k of PUBLIC_KEYS) if (k in patch) st[k] = patch[k];
    st.fontSize = Math.min(22, Math.max(10, Number(st.fontSize) || 14));
    st.maxTabs = Math.min(12, Math.max(1, Number(st.maxTabs) || 6));
    if (!st.gamesDir) st.gamesDir = defaultSettings().gamesDir;
    fs.mkdirSync(st.gamesDir, { recursive: true });
    saveSettings(st);
    if ("geminiKey" in patch) setGeminiKey(String(patch.geminiKey || "").trim());
    return true;
  });
  ipcMain.handle("settings:reset", () => {
    const st = loadSettings();
    const d = defaultSettings();
    for (const k of ["accent", "fontSize", "density", "claudeModel", "claudePermission", "maxTabs", "autoRojo", "notify", "theme"]) st[k] = d[k];
    saveSettings(st);
    return true;
  });
  ipcMain.handle("dialog:pickFolder", async () => {
    const r = await dialog.showOpenDialog(win, { properties: ["openDirectory"] });
    return r.canceled ? "" : r.filePaths[0];
  });
  ipcMain.handle("dialog:pickFile", async () => {
    const r = await dialog.showOpenDialog(win, { properties: ["openFile"], filters: [{ name: "Programme", extensions: ["exe", "*"] }] });
    return r.canceled ? "" : r.filePaths[0];
  });

  ipcMain.handle("games:list", () => listGames());
  ipcMain.handle("games:create", (_e, name) => createGame(name));
  ipcMain.handle("games:import", () => importGame());
  ipcMain.handle("games:importById", (_e, opts) => importById(opts || {}));
  ipcMain.handle("open:path", (_e, p) => shell.openPath(p));
  ipcMain.handle("open:url", (_e, url) => (/^https:\/\//.test(url) ? shell.openExternal(url) : null));
  ipcMain.handle("open:panelFolder", () => shell.openPath(ROOT));

  ipcMain.handle("term:start", (_e, { id, cwd, cols, rows }) => startTerminal(String(id), cwd, cols, rows));
  ipcMain.handle("term:stop", (_e, id) => stopTerminal(String(id)));
  ipcMain.handle("term:stopAll", () => stopAllTerminals());
  ipcMain.on("term:write", (_e, { id, data }) => {
    const t = terms.get(String(id));
    if (t) t.write(data);
  });
  ipcMain.on("term:resize", (_e, { id, cols, rows }) => {
    const t = terms.get(String(id));
    try {
      t && t.resize(Math.max(cols, 20), Math.max(rows, 5));
    } catch {}
  });
  ipcMain.handle("games:delete", (_e, dir) => deleteGame(dir));

  ipcMain.handle("studio:open", (_e, game) => openStudio(game));
  ipcMain.handle("blender:open", () => openBlender());
  ipcMain.handle("status:windows", () => windowsStatus());
  ipcMain.handle("status:mcp", (_e, cwd) => mcpStatus(cwd));
  ipcMain.handle("mcp:add", (_e, which) => addMcp(which));
  ipcMain.handle("tools:versions", (_e, cwd) => toolVersions(cwd));
  ipcMain.handle("tools:run", async (_e, { cmd, args, cwd }) => {
    if (!["stylua", "selene", "rokit"].includes(cmd)) return { ok: false, err: "Commande non autorisée" };
    return run(cmd, args, { cwd, timeout: 120000 });
  });
  ipcMain.handle("rojo:start", (_e, cwd) => startRojo(cwd));
  ipcMain.handle("rojo:stop", () => {
    stopRojo();
    return true;
  });

  ipcMain.handle("update:check", async () => {
    if (!updater) return { ok: false, msg: app.isPackaged ? "Mises à jour indisponibles." : "Les mises à jour ne marchent que dans l'app installée." };
    try {
      await updater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      return { ok: false, msg: err.message };
    }
  });
  ipcMain.handle("update:install", () => {
    if (!updater) return;
    stopAllTerminals();
    stopRojo();
    setImmediate(() => updater.quitAndInstall(false, true));
  });

  // ---------------- Captures d'écran pour Claude ----------------
  function saveClipboardImage(root) {
    const img = clipboard.readImage();
    if (img.isEmpty()) return null;
    const dir = path.join(root && exists(root) ? root : app.getPath("userData"), ".devpanel", "captures");
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const file = path.join(dir, `capture-${stamp}.png`);
    fs.writeFileSync(file, img.toPNG());
    return file;
  }
  ipcMain.handle("clip:image", (_e, root) => saveClipboardImage(root));
  ipcMain.handle("clip:snip", async (_e, root) => {
    // Ouvre l'outil Capture de Windows, puis attend qu'une nouvelle image arrive dans le presse-papiers
    const before = clipboard.readImage();
    const sig = (im) => (im.isEmpty() ? "" : im.getSize().width + "x" + im.getSize().height + ":" + im.toBitmap().length);
    const start = sig(before);
    if (IS_WIN) await shell.openExternal("ms-screenclip:");
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 400));
      const now = clipboard.readImage();
      if (!now.isEmpty() && sig(now) !== start) {
        if (win && !win.isDestroyed()) win.focus();
        return saveClipboardImage(root);
      }
    }
    return null;
  });

  require("./features").register(ipcMain, { app, run, send, exists, shell, dialog, IS_WIN, getWin: () => win });

  createWindow();
  setupUpdates();
});

app.on("window-all-closed", () => {
  stopAllTerminals();
  stopRojo();
  app.quit();
});
