// Roblox Dev Panel — interface
// "api" est fourni par preload.js (window.api)
const $ = (id) => document.getElementById(id);

const state = {
  games: [],
  game: null,
  settings: null,
  tabs: [], // { id, name, term, fit, pane, el, running, lastSize }
  active: null,
  rojoRunning: false,
  view: "terminal",
};

const ACCENTS = ["#5b8cff", "#8b7cf6", "#22b8a7", "#3fb950", "#f0883e", "#e5534b", "#d6a12a", "#c8cdd6"];
const MODELS = [
  ["", "Par défaut"],
  ["opus", "Opus (le plus puissant)"],
  ["sonnet", "Sonnet (équilibré)"],
  ["haiku", "Haiku (le plus rapide)"],
];
const PERMISSIONS = [
  ["", "Demander à chaque fois"],
  ["acceptEdits", "Accepter les modifications de fichiers"],
  ["plan", "Mode plan (propose avant d'agir)"],
];

// ------------------------------------------------------------------
// Utilitaires
// ------------------------------------------------------------------
let toastTimer;
function toast(msg, kind = "") {
  const t = $("toast");
  t.innerHTML = (kind === "good" ? icon("check", 14) : kind === "bad" ? icon("info", 14) : "") + "<span></span>";
  t.querySelector("span").textContent = msg;
  t.className = "toast " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3500);
}

function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "html") e.innerHTML = v;
    else if (k === "style" && typeof v === "string") e.style.cssText = v;
    else e[k] = v;
  }
  for (const c of [].concat(children)) if (c != null) e.append(c);
  return e;
}

function iconEl(name, size) {
  return el("span", { html: icon(name, size), style: "display:inline-flex" });
}

function needGame() {
  if (!state.game) {
    toast("Sélectionne d'abord un projet.", "bad");
    return false;
  }
  return true;
}

const sep = () => (api.platform === "win32" ? "\\" : "/");

// ------------------------------------------------------------------
// Apparence
// ------------------------------------------------------------------
function applyAppearance() {
  const s = state.settings;
  document.documentElement.style.setProperty("--accent", s.accent || ACCENTS[0]);
  document.body.classList.toggle("compact", s.density === "compact");
  document.body.classList.toggle("comfy", s.density === "comfy");
  document.body.classList.toggle("light", s.theme === "light");
  api.win.theme(s.theme || "dark");
  for (const t of state.tabs) {
    t.term.options.fontSize = Number(s.fontSize) || 14;
    t.term.options.theme = termTheme();
    t.lastSize = "";
  }
  fitActive();
  const model = MODELS.find(([v]) => v === (s.claudeModel || ""));
  $("sbModel").textContent = "Claude · " + (model ? model[1].split(" (")[0] : "Par défaut");
}

function termTheme() {
  const accent = state.settings.accent || ACCENTS[0];
  if (state.settings.theme === "light") {
    return {
      background: "#ffffff", foreground: "#1b1f27", cursor: "#1b1f27", selectionBackground: accent + "44",
      black: "#1b1f27", brightBlack: "#6c7486", white: "#8a919e", brightWhite: "#3c4352",
      red: "#cf222e", green: "#1a7f37", yellow: "#9a6700", blue: "#0969da", magenta: "#8250df", cyan: "#1b7c83",
    };
  }
  return { background: "#0a0c10", foreground: "#e6edf3", cursor: "#e6edf3", selectionBackground: accent + "55" };
}

// ------------------------------------------------------------------
// Conversations Claude (onglets)
// ------------------------------------------------------------------
let tabCounter = 0;

function createTab() {
  if (!needGame()) return null;
  const max = Number(state.settings.maxTabs) || 6;
  if (state.tabs.length >= max) {
    toast(`Maximum ${max} conversations (modifiable dans Réglages › Claude).`, "bad");
    return null;
  }
  tabCounter += 1;
  const id = "t" + Date.now() + "_" + tabCounter;
  const name = "Claude " + (state.tabs.length + 1);
  const pane = el("div", { className: "term-pane" });
  $("terms").append(pane);

  const term = new Terminal({
    fontFamily: "Cascadia Mono, Consolas, monospace",
    fontSize: Number(state.settings.fontSize) || 14,
    lineHeight: 1.15,
    cursorBlink: true,
    allowProposedApi: true,
    scrollback: 5000,
    theme: termTheme(),
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(pane);
  term.onData((d) => {
    api.term.write(id, d);
    if (d.includes("\r")) {
      const t = state.tabs.find((x) => x.id === id);
      if (t) t.awaiting = true;
    }
  });
  term.attachCustomKeyEventHandler((e) => {
    if (e.type !== "keydown") return true;
    if (e.ctrlKey && e.key.toLowerCase() === "c" && term.hasSelection()) {
      navigator.clipboard.writeText(term.getSelection());
      return false;
    }
    if (e.ctrlKey && e.key.toLowerCase() === "v") {
      pasteIntoClaude();
      return false;
    }
    if (e.ctrlKey && ["t", "w", ","].includes(e.key.toLowerCase())) return false; // raccourcis de l'app
    return true;
  });

  const tab = { id, name, term, fit, pane, running: false, lastSize: "" };
  tab.el = buildTabEl(tab);
  state.tabs.push(tab);
  $("convTabs").append(tab.el);
  activateTab(tab);
  startTab(tab);
  updateEmpty();
  return tab;
}

function buildTabEl(tab) {
  const dot = el("span", { className: "tdot" });
  const label = el("span", { textContent: tab.name });
  const close = el("span", { className: "tclose", html: icon("x", 12), title: "Fermer (Ctrl+W)" });
  const node = el("div", { className: "conv-tab", title: "Double-clic pour renommer" }, [dot, label, close]);
  node.addEventListener("click", (e) => {
    if (e.target.closest(".tclose")) return closeTab(tab);
    activateTab(tab);
  });
  node.addEventListener("dblclick", () => {
    const input = el("input", { value: tab.name });
    label.replaceWith(input);
    input.focus();
    input.select();
    const done = () => {
      tab.name = input.value.trim() || tab.name;
      label.textContent = tab.name;
      input.replaceWith(label);
    };
    input.addEventListener("blur", done);
    input.addEventListener("keydown", (e) => e.key === "Enter" && input.blur());
  });
  tab.dot = dot;
  return node;
}

async function startTab(tab) {
  tab.term.reset();
  tab.term.write(`\x1b[90mDémarrage de Claude dans ${state.game.path}…\x1b[0m\r\n`);
  tab.lastSize = "";
  fitActive(true);
  const ok = await api.term.start({ id: tab.id, cwd: state.game.path, cols: tab.term.cols, rows: tab.term.rows });
  setRunning(tab, ok);
}

function setRunning(tab, on) {
  tab.running = on;
  tab.dot.classList.toggle("on", on);
}

function activateTab(tab) {
  state.active = tab;
  for (const t of state.tabs) {
    t.pane.classList.toggle("active", t === tab);
    t.el.classList.toggle("active", t === tab);
  }
  switchView("terminal");
  tab.lastSize = "";
  fitActive(true);
  setTimeout(() => tab.term.focus(), 0);
}

function closeTab(tab) {
  api.term.stop(tab.id);
  tab.term.dispose();
  tab.pane.remove();
  tab.el.remove();
  const i = state.tabs.indexOf(tab);
  state.tabs.splice(i, 1);
  if (state.active === tab) {
    const next = state.tabs[i] || state.tabs[i - 1];
    state.active = null;
    if (next) activateTab(next);
  }
  updateEmpty();
}

function closeAllTabs() {
  api.term.stopAll();
  for (const t of [...state.tabs]) {
    t.term.dispose();
    t.pane.remove();
    t.el.remove();
  }
  state.tabs = [];
  state.active = null;
}

api.term.onData(({ id, data }) => {
  const t = state.tabs.find((x) => x.id === id);
  if (!t) return;
  t.term.write(data);
  t.gotData = true;
  t.lastData = Date.now();
  if (t.awaiting && !t.busySince) t.busySince = Date.now();
});

// Notification quand Claude a fini (plus de sortie depuis quelques secondes)
setInterval(() => {
  if (!state.settings || state.settings.notify === false) return;
  const now = Date.now();
  for (const t of state.tabs) {
    if (!t.awaiting || !t.busySince) continue;
    if (now - t.lastData < 7000) continue;
    const longEnough = t.lastData - t.busySince > 4000;
    t.awaiting = false;
    t.busySince = 0;
    if (!longEnough) continue;
    if (document.hasFocus() && state.active === t && currentPage === "console") continue;
    try {
      const n = new Notification("Claude a terminé", { body: `${t.name} · ${state.game ? state.game.name : ""}`, silent: false });
      n.onclick = () => {
        window.focus();
        showPage("console");
        activateTab(t);
      };
    } catch {}
  }
}, 2000);
api.term.onExit(({ id }) => {
  const t = state.tabs.find((x) => x.id === id);
  if (!t) return;
  setRunning(t, false);
  t.term.write("\r\n\x1b[90m[Conversation terminée — clique sur ⟳ pour la relancer]\x1b[0m\r\n");
});

// Redimensionnement : seulement l'onglet visible, sans boucle
let fitTimer = 0;
function fitActive(now) {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(() => {
    const t = state.active;
    if (!t || !t.pane.offsetParent) return;
    try {
      const dims = t.fit.proposeDimensions();
      if (!dims || !dims.cols || !dims.rows) return;
      const key = dims.cols + "x" + dims.rows;
      if (key === t.lastSize) return;
      t.lastSize = key;
      t.term.resize(dims.cols, dims.rows);
      api.term.resize(t.id, dims.cols, dims.rows);
    } catch {}
  }, now ? 0 : 120);
}
new ResizeObserver(() => fitActive()).observe($("terms"));
window.addEventListener("resize", () => fitActive());

// Envoie un texte dans la conversation active (collage "bracketed paste")
function sendToClaude(text, submit = true, label, tab) {
  const t = tab || state.active;
  if (!t || !t.running) {
    toast("Aucune conversation active : clique sur + ou ⟳.", "bad");
    return false;
  }
  api.term.write(t.id, "\x1b[200~" + text + "\x1b[201~");
  if (submit) {
    setTimeout(() => api.term.write(t.id, "\r"), 250);
    t.awaiting = true;
    t.busySince = 0;
  }
  if (label) api.history.add({ game: state.game ? state.game.name : "", label, text });
  if (!tab) {
    showPage("console");
    switchView("terminal");
    t.term.focus();
  }
  return true;
}

// ------------------------------------------------------------------
// Images et fichiers pour Claude (Ctrl+V, glisser-déposer, bouton 📷)
// ------------------------------------------------------------------
function quotePath(p) {
  return /\s/.test(p) ? `"${p}"` : p;
}
function insertPaths(paths, hint) {
  if (!paths.length) return;
  const t = state.active;
  if (!t || !t.running) return toast("Aucune conversation active : clique sur + ou ⟳.", "bad");
  sendToClaude(paths.map(quotePath).join(" ") + " ", false);
  if (hint) toast(hint, "good");
}
async function pasteIntoClaude() {
  const img = await api.clip.image(state.game ? state.game.path : "");
  if (img) return insertPaths([img], "Capture ajoutée : écris ta question puis Entrée.");
  const text = await navigator.clipboard.readText();
  if (text) sendToClaude(text, false);
}
$("snipBtn").addEventListener("click", async () => {
  if (!needGame()) return;
  if (!state.active || !state.active.running) return toast("Aucune conversation active : clique sur + ou ⟳.", "bad");
  toast("Sélectionne la zone de l'écran à capturer…");
  const p = await api.clip.snip(state.game.path);
  if (p) insertPaths([p], "Capture ajoutée : écris ta question puis Entrée.");
  else toast("Aucune capture reçue.", "bad");
});
// Glisser-déposer des fichiers (images, scripts…) sur la console
(() => {
  const zone = $("terms");
  zone.addEventListener("dragover", (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    zone.classList.add("dropping");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dropping"));
  zone.addEventListener("drop", (e) => {
    zone.classList.remove("dropping");
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    const paths = files.map((f) => api.filePath(f)).filter(Boolean);
    insertPaths(paths, paths.length > 1 ? `${paths.length} fichiers ajoutés.` : "Fichier ajouté : écris ta question puis Entrée.");
  });
})();

function updateEmpty() {
  const noGame = !state.game;
  $("emptyState").classList.toggle("hidden", !noGame && state.tabs.length > 0);
  if (!noGame && state.tabs.length === 0) {
    $("emptyState").querySelector("h2").textContent = "Aucune conversation";
    $("emptyState").querySelector("p").textContent = "Ouvre une conversation avec Claude pour ce projet.";
    $("emptyNew").innerHTML = icon("plus") + "Nouvelle conversation";
    $("emptyImport").classList.add("hidden");
  } else if (noGame) {
    $("emptyState").querySelector("h2").textContent = "Bienvenue";
    $("emptyState").querySelector("p").textContent = "Crée un nouveau projet ou importe un jeu Roblox pour lancer Claude.";
    $("emptyNew").innerHTML = icon("plus") + "Nouveau projet";
    $("emptyImport").classList.remove("hidden");
  }
}

$("newTabBtn").addEventListener("click", () => createTab());
$("restartTerm").addEventListener("click", () => {
  if (!needGame()) return;
  if (state.active) startTab(state.active);
  else createTab();
});
$("clearTerm").addEventListener("click", () => state.active && state.active.term.clear());
$("emptyNew").addEventListener("click", () => (state.game ? createTab() : openNewProject()));
$("emptyImport").addEventListener("click", () => openImport());

// ------------------------------------------------------------------
// Vues (Console / Rojo / Sortie)
// ------------------------------------------------------------------
function switchView(name) {
  state.view = name;
  document.querySelectorAll("#viewSwitch button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  if (name === "terminal") fitActive(true);
}
document.querySelectorAll("#viewSwitch button").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));

// ------------------------------------------------------------------
// Projets
// ------------------------------------------------------------------
function initials(name) {
  const parts = name.replace(/_/g, " ").match(/[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])/g) || [name];
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

function renderGames() {
  const q = $("gameSearch").value.trim().toLowerCase();
  const list = $("gameList");
  list.innerHTML = "";
  const shown = state.games.filter((g) => !q || g.name.toLowerCase().includes(q));
  $("gameCount").textContent = state.games.length;
  if (!state.games.length) list.append(el("div", { className: "empty", textContent: "Aucun projet pour l'instant." }));
  else if (!shown.length) list.append(el("div", { className: "empty", textContent: "Aucun résultat." }));

  for (const g of shown) {
    const sub = [g.placeId ? "Roblox" : null, g.rojo ? "Rojo" : null, g.place ? "Fichier local" : null].filter(Boolean).join(" · ") || "Dossier";
    const del = el("span", { className: "gdel", html: icon("trash", 14), title: "Supprimer le projet" });
    const row = el("button", { className: "game" + (state.game && state.game.path === g.path ? " active" : ""), title: g.path }, [
      el("span", { className: "gicon", textContent: initials(g.name) }),
      el("span", { className: "gtext" }, [el("div", { className: "gname", textContent: g.name }), el("div", { className: "gsub", textContent: sub })]),
      del,
    ]);
    row.addEventListener("click", (e) => {
      if (e.target.closest(".gdel")) return removeGame(g);
      selectGame(g);
    });
    list.append(row);
  }
}
$("gameSearch").addEventListener("input", renderGames);

async function loadGames(selectPath) {
  state.games = await api.games.list();
  const target = selectPath || (state.game && state.game.path) || state.settings.lastGame;
  const found = state.games.find((g) => g.path === target);
  renderGames();
  if (found && (!state.game || state.game.path !== found.path || selectPath)) await selectGame(found, !!selectPath);
  else if (state.game && !found) {
    state.game = null;
    showGame();
  }
}

function showGame() {
  const g = state.game;
  $("crumbGame").textContent = g ? g.name : "Aucun projet";
  $("crumbPath").textContent = g ? g.path : "";
  renderGames();
  updateEmpty();
}

async function selectGame(g, force) {
  const changed = force || !state.game || state.game.path !== g.path;
  state.game = g;
  showGame();
  api.settings.set({ lastGame: g.path });
  if (!changed) return;
  closeAllTabs();
  if (state.rojoRunning) await api.rojo.stop();
  api.fs.watch(g.path);
  code.file = null;
  await ensureClaudeMd();
  createTab();
  if (currentPage !== "console") loadPage(currentPage);
  if (state.settings.autoRojo && g.rojo) startRojo(true);
  refreshStatus(true);
  refreshTools();
}

async function removeGame(g) {
  const r = await api.games.remove(g.path);
  if (r.cancelled) return;
  toast(r.msg, r.ok ? "good" : "bad");
  if (!r.ok) return;
  if (state.game && state.game.path === g.path) {
    closeAllTabs();
    state.game = null;
    showGame();
  }
  await loadGames();
}

function openNewProject() {
  const name = el("input", { placeholder: "ChasseAuTresor", maxLength: 40 });
  const err = el("p", { className: "hint err" });
  const create = el("button", { className: "btn primary", html: icon("plus") + "Créer" });
  const go = async () => {
    create.disabled = true;
    err.textContent = "";
    const r = await api.games.create(name.value.trim());
    create.disabled = false;
    if (!r.ok) return (err.textContent = r.msg);
    closeModal();
    toast(r.msg, "good");
    await loadGames(r.path);
  };
  create.onclick = go;
  name.addEventListener("keydown", (e) => e.key === "Enter" && go());
  openModal(
    "Nouveau projet",
    [
      el("div", { className: "field" }, [
        el("label", { textContent: "Nom du projet" }),
        name,
        el("div", { className: "help", textContent: "Lettres sans accent, chiffres et _. Le projet est créé avec Rojo, StyLua, Selene et un CLAUDE.md." }),
      ]),
      el("p", { className: "hint", textContent: "Pour que Claude travaille dans Studio, publie ensuite le jeu depuis Studio (Fichier › Publier sur Roblox), puis importe-le avec ses identifiants." }),
      err,
    ],
    [el("button", { className: "btn ghost", textContent: "Annuler", onclick: closeModal }), create]
  );
  setTimeout(() => name.focus(), 50);
}

function openImport() {
  const uni = el("input", { placeholder: "Ex. 7845123690", inputMode: "numeric" });
  const place = el("input", { placeholder: "Ex. 98765432101", inputMode: "numeric" });
  const name = el("input", { placeholder: "Laisse vide : le nom est récupéré sur Roblox" });
  const err = el("p", { className: "hint err" });
  const btn = el("button", { className: "btn primary", html: icon("download") + "Importer" });
  const doImport = async () => {
    err.textContent = "";
    btn.disabled = true;
    const r = await api.games.importById({ universeId: uni.value, placeId: place.value, name: name.value });
    btn.disabled = false;
    if (!r.ok) {
      err.textContent = r.msg;
      if (r.needName) name.focus();
      return;
    }
    closeModal();
    toast(r.msg, "good");
    await loadGames(r.path);
  };
  btn.onclick = doImport;
  for (const i of [uni, place]) i.addEventListener("keydown", (e) => e.key === "Enter" && doImport());
  openModal(
    "Importer un jeu Roblox",
    [
      el("p", { className: "hint", textContent: "Sur create.roblox.com, clique sur « ⋯ » à côté de ton jeu, copie les deux identifiants et colle-les ici." }),
      el("div", { className: "field" }, [el("label", { textContent: "Identifiant de l'univers" }), uni]),
      el("div", { className: "field" }, [el("label", { textContent: "Identifiant de l'emplacement de départ" }), place]),
      el("div", { className: "field" }, [el("label", { textContent: "Nom du jeu (facultatif)" }), name]),
      err,
    ],
    [
      el("button", {
        className: "btn ghost",
        textContent: "Importer un dossier…",
        onclick: async () => {
          closeModal();
          const r = await api.games.import();
          if (r.ok) {
            toast("Dossier importé.", "good");
            await loadGames(r.path);
          }
        },
      }),
      btn,
    ]
  );
  setTimeout(() => uni.focus(), 50);
}

$("newGameBtn").addEventListener("click", openNewProject);
$("importGameBtn").addEventListener("click", openImport);
$("openGameFolder").addEventListener("click", () => needGame() && api.open.path(state.game.path));
$("crumbPath").addEventListener("click", () => state.game && api.open.path(state.game.path));
$("openAssetsFolder").addEventListener("click", () => needGame() && api.open.path(state.game.path + sep() + "assets"));

// ------------------------------------------------------------------
// Studio / Blender / statuts
// ------------------------------------------------------------------
function setKv(id, text, kind) {
  $(id).innerHTML = `<span class="dot ${kind || ""}"></span>`;
  $(id).append(text);
}
function setSb(id, kind) {
  $(id).querySelector(".dot").className = "dot " + (kind || "");
}

let mcpChecking = false;
async function refreshStatus(withMcp) {
  const w = await api.status.windows();
  setKv("studioWin", w.studio ? "ouvert" : "fermé", w.studio ? "good" : "");
  setKv("blenderWin", w.blender ? "ouvert" : "fermé", w.blender ? "good" : "");
  setSb("sbStudio", w.studio ? "good" : "");
  setSb("sbBlender", w.blender ? "good" : "");
  if (!withMcp || mcpChecking) return;
  mcpChecking = true;
  setKv("studioMcp", "vérification…");
  setKv("blenderMcp", "vérification…");
  setKv("figmaMcp", "vérification…");
  const m = await api.status.mcp(state.game ? state.game.path : undefined);
  mcpChecking = false;
  const show = (id, v) => {
    if (!m.claude) return setKv(id, "Claude introuvable", "bad");
    if (v === "connecté") return setKv(id, "connecté", "good");
    if (v === "erreur") return setKv(id, "non connecté", "warn");
    if (v === "auth") return setKv(id, "connexion à faire", "warn");
    setKv(id, "non installé", "bad");
  };
  show("studioMcp", m.roblox);
  show("blenderMcp", m.blender);
  show("figmaMcp", m.figma);
  $("loginFigma").classList.toggle("hidden", m.figma !== "auth");
  $("connectFigmaMcp").classList.toggle("hidden", m.figma === "connecté" || m.figma === "auth");
}
setInterval(() => refreshStatus(false), 5000);

$("openStudio").addEventListener("click", async () => {
  const r = await api.studio.open(state.game);
  toast(r.msg, r.ok ? "good" : "bad");
});
$("openBlender").addEventListener("click", async () => {
  const r = await api.blender.open();
  toast(r.msg, r.ok ? "good" : "bad");
});

const MCP_INFO = {
  roblox: ["Connecter Roblox Studio", "Ajoute le serveur MCP officiel de Roblox Studio à Claude. Dans Studio, active-le aussi : Assistant › Settings › MCP Servers."],
  blender: ["Connecter Blender", "Ajoute Blender MCP à Claude (commande uvx blender-mcp). Il faut « uv » et l'add-on Blender MCP installé dans Blender (voir README)."],
  figma: ["Connecter Figma", "Ajoute le serveur MCP officiel de Figma à Claude (gratuit, pas besoin de l'app Figma). Ensuite, clique sur « Se connecter à Figma » pour autoriser ton compte."],
};
function connectMcp(which) {
  const [title, info] = MCP_INFO[which];
  openModal(title, [el("p", { className: "hint", textContent: info })], [
    el("button", { className: "btn ghost", textContent: "Annuler", onclick: closeModal }),
    el("button", {
      className: "btn primary",
      html: icon("link") + "Ajouter",
      onclick: async () => {
        closeModal();
        const r = await api.mcp.add(which);
        toast(r.msg, r.ok ? "good" : "bad");
        refreshStatus(true);
      },
    }),
  ]);
}
$("connectStudioMcp").addEventListener("click", () => connectMcp("roblox"));
$("connectBlenderMcp").addEventListener("click", () => connectMcp("blender"));
$("connectFigmaMcp").addEventListener("click", () => connectMcp("figma"));
$("openFigma").addEventListener("click", () => api.open.url("https://www.figma.com/files"));
$("loginFigma").addEventListener("click", () => {
  if (!needGame()) return;
  openModal(
    "Se connecter à Figma",
    [
      el("p", { className: "hint", textContent: "Le menu des MCP va s'ouvrir dans la console Claude. Ensuite :" }),
      el("div", { className: "about", html: "<p>1. Choisis <b>figma</b> avec les flèches, puis Entrée.</p><p>2. Choisis <b>Authenticate</b>, puis Entrée.</p><p>3. Dans le navigateur, clique sur <b>Allow access</b>.</p><p>4. Reviens ici et clique sur <b>Actualiser</b> dans Outils.</p>" }),
    ],
    [
      el("button", { className: "btn ghost", textContent: "Annuler", onclick: closeModal }),
      el("button", { className: "btn primary", textContent: "Ouvrir le menu", onclick: () => (closeModal(), sendToClaude("/mcp")) }),
    ]
  );
});
document.querySelectorAll("[data-quick]").forEach((b) =>
  b.addEventListener("click", () => needGame() && sendToClaude(window.QUICK[b.dataset.quick], true, b.textContent.trim()))
);

// Sections repliables de l'inspecteur
// (Blender et Outils sont repliés par défaut ; l'état est retenu)
(() => {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem("closedSections") || "null");
  } catch {}
  const closed = new Set(saved || ["Blender", "Outils"]);
  document.querySelectorAll(".sec").forEach((sec) => {
    const name = sec.querySelector(".sec-head").textContent.trim();
    sec.classList.toggle("closed", closed.has(name));
    sec.querySelector(".sec-head").addEventListener("click", () => {
      sec.classList.toggle("closed");
      sec.classList.contains("closed") ? closed.add(name) : closed.delete(name);
      try {
        localStorage.setItem("closedSections", JSON.stringify([...closed]));
      } catch {}
    });
  });
})();

// ------------------------------------------------------------------
// Créer
// ------------------------------------------------------------------
for (const c of window.CREATORS) {
  const item = el("button", { className: "create-cell", title: c.tool }, [
    el("span", { className: "cic", html: icon(c.icon || "wand", 14), style: `background:${c.color}22;color:${c.color}` }),
    el("span", { textContent: c.label }),
  ]);
  item.addEventListener("click", () => needGame() && openCreator(c));
  $("createGrid").append(item);
}

// Assistant
for (const a of window.ASSIST) {
  const item = el("button", { className: "assist" }, [
    el("span", { className: "aic", html: icon(a.icon, 15) }),
    el("span", {}, [el("div", { className: "an", textContent: a.label }), el("div", { className: "ad", textContent: a.desc })]),
    el("span", { className: "go", html: icon("arrowRight", 14) }),
  ]);
  item.addEventListener("click", () => {
    if (!needGame()) return;
    if (!a.fields) return sendToClaude(a.build({}, state.game), true, a.label);
    openPromptForm(a.label, a.fields, (v) => a.build(v, state.game), a.label);
  });
  $("assistList").append(item);
}

// Petit formulaire générique (Assistant)
function openPromptForm(title, fieldsDef, build, label) {
  const inputs = {};
  const fields = fieldsDef.map((f) => {
    const input = f.type === "textarea" ? el("textarea", { placeholder: f.placeholder || "" }) : el("input", { placeholder: f.placeholder || "" });
    inputs[f.id] = input;
    return el("div", { className: "field" }, [el("label", { textContent: f.label }), input]);
  });
  const values = () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
  openModal(title, fields, [
    el("button", { className: "btn ghost", textContent: "Annuler", onclick: closeModal }),
    el("button", { className: "btn primary", html: icon("send") + "Envoyer à Claude", onclick: () => (closeModal(), sendToClaude(build(values()), true, label)) }),
  ]);
  setTimeout(() => Object.values(inputs)[0]?.focus(), 50);
}

function openCreator(c) {
  const inputs = {};
  const fields = c.fields.map((f) => {
    let input;
    if (f.type === "textarea") input = el("textarea", { placeholder: f.placeholder || "" });
    else if (f.type === "select") input = el("select", {}, f.options.map((o) => el("option", { value: o, textContent: o })));
    else input = el("input", { placeholder: f.placeholder || "" });
    inputs[f.id] = input;
    return el("div", { className: "field" }, [el("label", { textContent: f.label }), input]);
  });
  const values = () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
  const preview = el("div", { className: "preview" });
  const update = () => (preview.textContent = c.build(values(), state.game));
  Object.values(inputs).forEach((i) => i.addEventListener("input", update));
  update();
  const warn = el("p", { className: "hint warn hidden", textContent: "Aucune clé Gemini : ajoute-la dans Réglages › Outils pour que Nano Banana 3 fonctionne." });
  const updateWarn = () => {
    const usesNano = c.usesNano ? c.usesNano(values()) : c.tool.includes("Nano Banana");
    warn.classList.toggle("hidden", !(usesNano && !state.settings.hasGeminiKey));
  };
  Object.values(inputs).forEach((i) => i.addEventListener("input", updateWarn));
  updateWarn();
  openModal(
    "Créer : " + c.label,
    [el("p", { className: "hint", textContent: "Outils utilisés : " + c.tool }), warn, ...fields, el("div", { className: "field" }, [el("label", { textContent: "Message envoyé à Claude" }), preview])],
    [
      el("button", { className: "btn ghost", html: icon("star", 14) + "Favori", title: "Garder ce message dans tes favoris", onclick: () => addFavorite(c.label, c.build(values(), state.game)) }),
      el("div", { className: "spacer" }),
      el("button", { className: "btn ghost", textContent: "Préremplir seulement", onclick: () => (closeModal(), sendToClaude(c.build(values(), state.game), false)) }),
      el("button", { className: "btn primary", html: icon("send") + "Envoyer à Claude", onclick: () => (closeModal(), sendToClaude(c.build(values(), state.game), true, "Créer : " + c.label)) }),
    ]
  );
  setTimeout(() => Object.values(inputs)[0]?.focus(), 50);
}

// ------------------------------------------------------------------
// Projet : Rojo, StyLua, Selene
// ------------------------------------------------------------------
api.rojo.onLog((d) => {
  const log = $("rojoLog");
  if (log.dataset.fresh !== "1") {
    log.textContent = "";
    log.dataset.fresh = "1";
  }
  log.textContent += d;
  log.scrollTop = log.scrollHeight;
});
api.rojo.onState((on) => {
  state.rojoRunning = on;
  $("rojoToggle").querySelector("span").textContent = on ? "Arrêter Rojo" : "Lancer Rojo";
  setSb("sbRojo", on ? "good" : "");
});
async function startRojo(silent) {
  $("rojoLog").dataset.fresh = "0";
  const r = await api.rojo.start(state.game.path);
  if (!silent || !r.ok) toast(r.msg, r.ok ? "good" : "bad");
  if (r.ok && !silent) switchView("rojo");
}
$("rojoToggle").addEventListener("click", () => {
  if (!needGame()) return;
  if (state.rojoRunning) return api.rojo.stop();
  startRojo(false);
});

async function runTool(cmd, args, label) {
  if (!needGame()) return;
  $("toolLog").textContent = label + "…\n";
  switchView("output");
  const r = await api.tools.run(cmd, args, state.game.path);
  const out = (r.out + "\n" + r.err).trim();
  $("toolLog").textContent = `$ ${cmd} ${args.join(" ")}\n\n${out || (r.ok ? "Aucun problème trouvé ✔" : "Erreur")}\n`;
  toast(r.ok ? label + " : terminé" : label + " : problèmes trouvés", r.ok ? "good" : "bad");
}
$("formatBtn").addEventListener("click", () => runTool("stylua", ["src", "--verbose"], "StyLua"));
$("lintBtn").addEventListener("click", () => runTool("selene", ["src"], "Selene"));

// ------------------------------------------------------------------
// Outils installés
// ------------------------------------------------------------------
async function refreshTools() {
  const box = $("toolsList");
  box.innerHTML = '<span class="name">Vérification…</span><span></span>';
  const v = await api.tools.versions(state.game ? state.game.path : undefined);
  box.innerHTML = "";
  for (const [name, val] of [
    ["Claude Code", v.claude],
    ["Rokit", v.rokit],
    ["Rojo", v.rojo],
    ["StyLua", v.stylua],
    ["Selene", v.selene],
    ["Blender", v.blender],
    ["Clé Gemini", v.gemini],
  ]) {
    box.append(
      el("span", { className: "name", html: `<span class="dot ${val ? "good" : "bad"}"></span>` }, [name]),
      el("span", { className: "val" + (val ? " ok" : ""), textContent: val || "manquant" })
    );
  }
}
$("refreshTools").addEventListener("click", () => {
  refreshTools();
  refreshStatus(true);
});

// ------------------------------------------------------------------
// Modale
// ------------------------------------------------------------------
function openModal(title, body, foot, wide) {
  $("modalTitle").textContent = title;
  $("modalBody").replaceChildren(...body.filter(Boolean));
  $("modalFoot").replaceChildren(...(foot || []));
  $("modal").classList.toggle("wide", !!wide);
  $("modalBack").classList.remove("hidden");
}
function closeModal() {
  $("modalBack").classList.add("hidden");
}
$("modalClose").addEventListener("click", closeModal);
$("modalBack").addEventListener("mousedown", (e) => e.target === $("modalBack") && closeModal());

// ------------------------------------------------------------------
// Réglages
// ------------------------------------------------------------------
async function save(patch) {
  await api.settings.set(patch);
  state.settings = await api.settings.get();
  applyAppearance();
}

function setting(title, desc, control, stack) {
  return el("div", { className: "setting" + (stack ? " stack" : "") }, [
    el("div", { className: "sl" }, [el("b", { textContent: title }), desc ? el("span", { textContent: desc }) : null]),
    el("div", { className: "sc" }, [control]),
  ]);
}

function selectCtl(options, value, onChange) {
  const s = el("select", {}, options.map(([v, l]) => el("option", { value: v, textContent: l })));
  s.value = value ?? "";
  s.addEventListener("change", () => onChange(s.value));
  return s;
}

function toggleCtl(on, onChange) {
  const t = el("button", { className: "toggle" + (on ? " on" : "") });
  t.addEventListener("click", () => {
    t.classList.toggle("on");
    onChange(t.classList.contains("on"));
  });
  return t;
}

function pathCtl(value, pick, onChange) {
  const input = el("input", { value: value || "", placeholder: "Détection automatique" });
  input.addEventListener("change", () => onChange(input.value.trim()));
  const btn = el("button", {
    className: "btn",
    textContent: "Parcourir",
    onclick: async () => {
      const p = await pick();
      if (p) {
        input.value = p;
        onChange(p);
      }
    },
  });
  return el("div", { className: "row", style: "width:100%" }, [input, btn]);
}

const SETTINGS_PAGES = {
  general: {
    label: "Général",
    icon: "settings",
    render: (s) => [
      el("h3", { textContent: "Général" }),
      el("p", { className: "sub", textContent: "Où sont rangés tes projets et comment l'app se comporte." }),
      setting("Dossier des projets", "Chaque projet est un sous-dossier ici.", pathCtl(s.gamesDir, api.pickFolder, async (v) => (await save({ gamesDir: v }), loadGames())), true),
      setting("Lancer Rojo automatiquement", "Démarre la synchronisation avec Studio quand tu ouvres un projet Rojo.", toggleCtl(s.autoRojo, (v) => save({ autoRojo: v }))),
      setting("Notifications", "Une notification Windows quand Claude a fini une tâche et que tu regardes ailleurs.", toggleCtl(s.notify !== false, (v) => save({ notify: v }))),
    ],
  },
  appearance: {
    label: "Apparence",
    icon: "palette",
    render: (s) => {
      const sw = el(
        "div",
        { className: "swatches" },
        ACCENTS.map((c) => {
          const b = el("button", { className: "swatch" + (c === s.accent ? " active" : ""), style: `background:${c}`, title: c });
          b.onclick = () => {
            sw.querySelectorAll(".swatch").forEach((x) => x.classList.remove("active"));
            b.classList.add("active");
            save({ accent: c });
          };
          return b;
        })
      );
      return [
        el("h3", { textContent: "Apparence" }),
        el("p", { className: "sub", textContent: "Les changements s'appliquent tout de suite." }),
        setting("Thème", null, selectCtl([["dark", "Sombre"], ["light", "Clair"]], s.theme || "dark", (v) => save({ theme: v }))),
        setting("Couleur d'accent", "Boutons principaux, sélection, onglet actif.", sw),
        setting(
          "Taille du texte de la console",
          null,
          selectCtl([12, 13, 14, 15, 16, 18].map((n) => [String(n), n + " px"]), String(s.fontSize), (v) => save({ fontSize: Number(v) }))
        ),
        setting(
          "Densité",
          "Espacement de l'interface.",
          selectCtl([["compact", "Compacte"], ["normal", "Normale"], ["comfy", "Confortable"]], s.density, (v) => save({ density: v }))
        ),
      ];
    },
  },
  claude: {
    label: "Claude",
    icon: "bot",
    render: (s) => [
      el("h3", { textContent: "Claude" }),
      el("p", { className: "sub", textContent: "S'applique aux nouvelles conversations (ou après ⟳ Redémarrer)." }),
      setting("Modèle", "Par défaut : celui de ton abonnement Claude.", selectCtl(MODELS, s.claudeModel, (v) => save({ claudeModel: v }))),
      setting("Autorisations", "Ce que Claude peut faire sans te demander.", selectCtl(PERMISSIONS, s.claudePermission, (v) => save({ claudePermission: v }))),
      setting(
        "Conversations maximum",
        "Nombre d'onglets Claude ouverts en même temps.",
        selectCtl([2, 3, 4, 6, 8, 10].map((n) => [String(n), String(n)]), String(s.maxTabs), (v) => save({ maxTabs: Number(v) }))
      ),
    ],
  },
  tools: {
    label: "Outils",
    icon: "wrench",
    render: (s) => {
      const key = el("input", { type: "password", placeholder: s.hasGeminiKey ? "•••••••• enregistrée" : "Colle ta clé API Gemini" });
      const saveKey = el("button", {
        className: "btn",
        textContent: "Enregistrer",
        onclick: async () => {
          if (!key.value.trim()) return;
          await save({ geminiKey: key.value.trim() });
          key.value = "";
          key.placeholder = "•••••••• enregistrée";
          toast("Clé enregistrée. Redémarre la conversation pour l'utiliser.", "good");
          refreshTools();
        },
      });
      const items = [
        el("h3", { textContent: "Outils" }),
        el("p", { className: "sub", textContent: "Laisse les chemins vides : l'app les trouve toute seule." }),
        setting("Clé API Gemini (Nano Banana 3)", "Stockée chiffrée sur ce PC, donnée seulement aux conversations Claude.", el("div", { className: "row", style: "width:100%" }, [key, saveKey]), true),
      ];
      if (s.hasGeminiKey) {
        items.push(
          setting("Supprimer la clé Gemini", null, el("button", {
            className: "btn danger",
            textContent: "Supprimer",
            onclick: async () => {
              await save({ geminiKey: "" });
              toast("Clé supprimée.");
              refreshTools();
              renderSettings("tools");
            },
          }))
        );
      }
      items.push(
        setting("Blender", "Chemin de blender.exe", pathCtl(s.blenderPath, api.pickFile, (v) => save({ blenderPath: v })), true),
        setting("Roblox Studio", "Chemin de RobloxStudioBeta.exe", pathCtl(s.studioPath, api.pickFile, (v) => save({ studioPath: v })), true)
      );
      return items;
    },
  },
  about: {
    label: "À propos",
    icon: "info",
    render: (s) => [
      el("h3", { textContent: "Roblox Dev Panel" }),
      el("p", { className: "sub", textContent: "Version " + s.version }),
      el("div", { className: "about", html:
        "<p><b>Rojo</b> relie les fichiers de ton projet à Roblox Studio : le code écrit dans <code>src/</code> arrive en direct dans le jeu.</p>" +
        "<p><b>StyLua</b> remet le code en forme (indentation, espaces, guillemets) pour qu'il soit toujours propre.</p>" +
        "<p><b>Selene</b> relit le code et signale les erreurs avant même de lancer le jeu.</p>" +
        "<p><b>Rokit</b> installe et met à jour ces outils pour chaque projet.</p>" +
        "<p><b>MCP</b> permet à Claude d'agir directement dans Roblox Studio et Blender.</p>" }),
      el("div", { className: "row", style: "margin-top:14px" }, [
        el("button", {
          className: "btn primary",
          html: icon("refresh", 14) + "Vérifier les mises à jour",
          onclick: async () => {
            const r = await api.update.check();
            if (!r.ok) return toast(r.msg, "bad");
            setTimeout(() => {
              if (update.state === "none") toast("Tu as déjà la dernière version.", "good");
              else if (update.state === "error") toast("Erreur : " + update.msg, "bad");
            }, 2500);
          },
        }),
        el("button", {
          className: "btn",
          textContent: "Réinitialiser l'apparence et Claude",
          onclick: async () => {
            await api.settings.reset();
            state.settings = await api.settings.get();
            applyAppearance();
            toast("Réglages par défaut restaurés.", "good");
          },
        }),
        el("button", { className: "btn ghost", textContent: "Dossier de l'app", onclick: () => api.open.panelFolder() }),
      ]),
    ],
  },
};

let settingsPage = "general";
async function renderSettings(page) {
  settingsPage = page || settingsPage;
  state.settings = await api.settings.get();
  const nav = el(
    "div",
    { className: "settings-nav" },
    Object.entries(SETTINGS_PAGES).map(([id, p]) => {
      const b = el("button", { className: id === settingsPage ? "active" : "", html: icon(p.icon, 15) }, [p.label]);
      b.onclick = () => renderSettings(id);
      return b;
    })
  );
  const content = el("div", { className: "settings-page" }, SETTINGS_PAGES[settingsPage].render(state.settings));
  openModal("Réglages", [el("div", { className: "settings" }, [nav, content])], [], true);
}
$("settingsBtn").addEventListener("click", () => renderSettings("general"));

// ------------------------------------------------------------------
// Navigation entre les pages (barre d'icônes)
// ------------------------------------------------------------------
let currentPage = "console";
function showPage(name) {
  currentPage = name;
  document.querySelectorAll("#rail button").forEach((b) => b.classList.toggle("active", b.dataset.page === name));
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === "page-" + name));
  if (name === "console") fitActive(true);
  else loadPage(name);
}
document.querySelectorAll("#rail button").forEach((b) => b.addEventListener("click", () => showPage(b.dataset.page)));

function loadPage(name) {
  if (name === "roadmap") return loadRoadmap();
  if (name === "assets") return loadAssets();
  if (name === "code") return loadCodeFiles();
  if (name === "versions") return loadVersions();
  if (name === "history") return loadHistory();
  if (name === "stats") return loadStats();
}

function placeholder(iconName, text) {
  return el("div", { className: "placeholder", html: icon(iconName, 32) }, [el("div", { textContent: text })]);
}

function fmtNum(n) {
  return new Intl.NumberFormat("fr-FR").format(n || 0);
}

// ------------------------------------------------------------------
// Roadmap + Notes
// ------------------------------------------------------------------
const roadmap = { sub: "board", cols: null, lastWrite: 0, notesTimer: 0 };
const COLS = [
  { key: "todo", title: "À faire", color: "var(--muted)", re: /faire|todo/i },
  { key: "doing", title: "En cours", color: "var(--warn)", re: /cours|doing|progress/i },
  { key: "done", title: "Fini", color: "var(--good)", re: /fini|done|termin/i },
];

function parseRoadmap(text) {
  const cols = { todo: [], doing: [], done: [] };
  let cur = "todo";
  for (const line of text.split(/\r?\n/)) {
    const h = line.match(/^#{2,3}\s+(.*)/);
    if (h) {
      const c = COLS.find((x) => x.re.test(h[1]));
      if (c) cur = c.key;
      continue;
    }
    const m = line.match(/^\s*[-*]\s+(\[( |x|X)\]\s+)?(.+)$/);
    if (m) cols[cur].push(m[3].trim());
  }
  return cols;
}

function serializeRoadmap(cols) {
  const part = (title, items, mark) => `## ${title}\n` + items.map((t) => `- [${mark}] ${t}`).join("\n") + (items.length ? "\n" : "");
  return `# Roadmap\n\n${part("À faire", cols.todo, " ")}\n${part("En cours", cols.doing, " ")}\n${part("Fini", cols.done, "x")}`;
}

const CLAUDE_MD_SECTIONS = [
  {
    key: "ROADMAP.md",
    text: "## Roadmap et notes\n- `NOTES.md` : concept, style, langue, monnaie… Lis-le avant de créer quoi que ce soit.\n- `ROADMAP.md` : tâches en 3 sections (`## À faire`, `## En cours`, `## Fini`) au format `- [ ] tâche`. Déplace une tâche dans « En cours » quand tu la commences, dans « Fini » (cochée `- [x]`) quand tu la termines, et ajoute les nouvelles tâches dans « À faire ».\n",
  },
  {
    key: "MCP Figma",
    text: "## Figma (MCP Figma)\n- Sert à dessiner les éléments d'interface (boutons, cadres, icônes, barres) avec un rendu soigné, puis à les exporter en PNG.\n- Crée un fichier Figma par jeu (nom : `<Jeu> UI`) et un frame par écran ; chaque élément réutilisable est un frame séparé au fond transparent, dessiné en 2x.\n- Exporte chaque élément en PNG transparent dans `assets/ui/<écran>/`, uploade-les avec `upload_image` du MCP Roblox Studio, puis construis l'UI avec ImageLabel/ImageButton (ScaleType Slice pour les cadres étirables).\n- Si on te donne un lien Figma, lis ce design avec le MCP Figma et reproduis-le fidèlement dans Roblox.\n- Donne-moi toujours le lien du fichier Figma créé.\n",
  },
];
async function ensureClaudeMd() {
  if (!state.game) return;
  const r = await api.fs.read(state.game.path, "CLAUDE.md");
  if (!r.ok || !r.exists) return;
  const missing = CLAUDE_MD_SECTIONS.filter((sec) => !r.text.includes(sec.key));
  if (!missing.length) return;
  await api.fs.write(state.game.path, "CLAUDE.md", r.text.trimEnd() + "\n\n" + missing.map((sec) => sec.text).join("\n"));
}
const ensureClaudeKnowsRoadmap = ensureClaudeMd;

async function loadRoadmap() {
  const body = $("roadmapBody");
  if (!state.game) return body.replaceChildren(placeholder("kanban", "Sélectionne un projet."));
  document.querySelectorAll("#roadmapSwitch button").forEach((b) => b.classList.toggle("active", b.dataset.sub === roadmap.sub));
  await ensureClaudeKnowsRoadmap();
  if (roadmap.sub === "notes") return loadNotes();
  $("roadmapHint").textContent = "Glisse les tâches d'une colonne à l'autre. Claude met cette liste à jour tout seul.";
  const r = await api.fs.read(state.game.path, "ROADMAP.md");
  roadmap.cols = parseRoadmap(r.text || "");
  renderBoard();
}

async function saveRoadmap() {
  roadmap.lastWrite = Date.now();
  await api.fs.write(state.game.path, "ROADMAP.md", serializeRoadmap(roadmap.cols));
}

function renderBoard() {
  const board = el("div", { className: "board" });
  let dragged = null;
  for (const c of COLS) {
    const list = el("div", { className: "col-list" });
    roadmap.cols[c.key].forEach((text, i) => {
      const doIt = el("button", { html: icon("send", 13), title: "Demander à Claude de faire cette tâche" });
      const del = el("button", { html: icon("trash", 13), title: "Supprimer" });
      const card = el("div", { className: "card" + (c.key === "done" ? " done" : ""), draggable: true }, [
        el("div", { className: "ctext", textContent: text }),
        el("div", { className: "cact" }, [c.key !== "done" ? doIt : null, del]),
      ]);
      card.addEventListener("dragstart", () => (dragged = { from: c.key, i }));
      doIt.onclick = () => sendToClaude(`Fais cette tâche de la ROADMAP : « ${text} ». Déplace-la dans « En cours » maintenant, puis dans « Fini » quand c'est terminé et vérifié.`, true, "Tâche : " + text.slice(0, 50));
      del.onclick = async () => {
        roadmap.cols[c.key].splice(i, 1);
        await saveRoadmap();
        renderBoard();
      };
      list.append(card);
    });
    list.addEventListener("dragover", (e) => {
      e.preventDefault();
      list.classList.add("drop");
    });
    list.addEventListener("dragleave", () => list.classList.remove("drop"));
    list.addEventListener("drop", async (e) => {
      e.preventDefault();
      list.classList.remove("drop");
      if (!dragged) return;
      const [item] = roadmap.cols[dragged.from].splice(dragged.i, 1);
      roadmap.cols[c.key].push(item);
      dragged = null;
      await saveRoadmap();
      renderBoard();
    });
    const add = el("input", { placeholder: "+ Ajouter une tâche" });
    add.addEventListener("keydown", async (e) => {
      if (e.key !== "Enter" || !add.value.trim()) return;
      roadmap.cols[c.key].push(add.value.trim());
      await saveRoadmap();
      renderBoard();
      board.querySelectorAll(".col-add input")[COLS.indexOf(c)]?.focus();
    });
    board.append(
      el("div", { className: "col" }, [
        el("div", { className: "col-head" }, [el("span", { className: "cdot", style: `background:${c.color}` }), c.title, el("span", { className: "count", textContent: roadmap.cols[c.key].length })]),
        list,
        c.key === "done" ? null : el("div", { className: "col-add" }, [add]),
      ])
    );
  }
  $("roadmapBody").replaceChildren(board);
}

async function loadNotes() {
  $("roadmapHint").textContent = "Enregistré automatiquement. Claude lit ces notes avant de créer.";
  const r = await api.fs.read(state.game.path, "NOTES.md");
  const area = el("textarea", { className: "notes-area", value: r.text || "# Notes du jeu\n\n- Concept :\n- Style visuel :\n- Langue des textes :\n- Monnaie :\n", spellcheck: false });
  area.addEventListener("input", () => {
    clearTimeout(roadmap.notesTimer);
    roadmap.notesTimer = setTimeout(() => {
      roadmap.lastWrite = Date.now();
      api.fs.write(state.game.path, "NOTES.md", area.value);
    }, 600);
  });
  $("roadmapBody").replaceChildren(area);
}

document.querySelectorAll("#roadmapSwitch button").forEach((b) =>
  b.addEventListener("click", () => {
    roadmap.sub = b.dataset.sub;
    loadRoadmap();
  })
);
api.fs.onChanged((file) => {
  if (Date.now() - roadmap.lastWrite < 1500) return; // c'est nous qui venons d'écrire
  if (currentPage === "roadmap" && ((roadmap.sub === "board" && /roadmap/i.test(file)) || (roadmap.sub === "notes" && /notes/i.test(file) && document.activeElement?.tagName !== "TEXTAREA"))) loadRoadmap();
});

// ------------------------------------------------------------------
// Assets
// ------------------------------------------------------------------
async function loadAssets() {
  const body = $("assetsBody");
  if (!state.game) return body.replaceChildren(placeholder("image", "Sélectionne un projet."));
  body.replaceChildren(placeholder("image", "Chargement…"));
  const items = await api.fs.assets(state.game.path);
  $("assetsCount").textContent = items.length ? items.length + " fichier" + (items.length > 1 ? "s" : "") : "";
  if (!items.length) return body.replaceChildren(placeholder("image", "Aucun asset pour l'instant. Les images générées et les modèles exportés de Blender apparaîtront ici."));
  const grid = el("div", { className: "asset-grid" });
  for (const a of items) {
    const thumb = el("div", { className: "thumb" }, [a.src ? el("img", { src: a.src, alt: "" }) : iconEl(a.kind === "model" ? "box" : "image", 28)]);
    const dir = a.rel.split("/").slice(1, -1).join("/") || "assets";
    const card = el("button", { className: "asset", title: a.rel + "\nClic : afficher dans l'explorateur" }, [
      thumb,
      el("div", { className: "meta" }, [el("div", { className: "aname", textContent: a.rel.split("/").pop() }), el("div", { className: "asub", textContent: dir + " · " + Math.max(1, Math.round(a.size / 1024)) + " Ko" })]),
    ]);
    card.onclick = () => api.fs.reveal(state.game.path, a.rel);
    grid.append(card);
  }
  body.replaceChildren(grid);
}
$("assetsRefresh").addEventListener("click", loadAssets);
$("assetsOpen").addEventListener("click", () => needGame() && api.open.path(state.game.path + sep() + "assets"));

// ------------------------------------------------------------------
// Code
// ------------------------------------------------------------------
const code = { file: null, dirty: false };
async function loadCodeFiles() {
  const box = $("codeFiles");
  if (!state.game) return box.replaceChildren(el("div", { className: "empty", textContent: "Sélectionne un projet." }));
  const files = await api.fs.code(state.game.path);
  box.innerHTML = "";
  if (!files.length) box.append(el("div", { className: "empty", textContent: "Aucun script (.luau) dans ce projet." }));
  for (const f of files) {
    const parts = f.rel.split("/");
    const b = el("button", { className: "file" + (code.file === f.rel ? " active" : ""), title: f.rel }, [
      iconEl("file", 13),
      el("span", {}, [el("span", { className: "fdir", textContent: parts.slice(0, -1).join("/") + (parts.length > 1 ? "/" : "") }), parts[parts.length - 1]]),
    ]);
    b.onclick = () => openCode(f.rel);
    box.append(b);
  }
  if (!code.file) {
    $("codeName").textContent = "Choisis un script";
    $("codeText").value = "";
    $("codeText").disabled = true;
    $("codeSave").disabled = true;
    updateGutter();
  }
}
async function openCode(rel) {
  if (code.dirty && !confirm("Le fichier ouvert n'est pas enregistré. Continuer sans enregistrer ?")) return;
  const r = await api.fs.read(state.game.path, rel);
  if (!r.ok) return toast(r.msg, "bad");
  code.file = rel;
  code.dirty = false;
  $("codeName").textContent = rel;
  $("codeText").value = r.text;
  $("codeText").disabled = false;
  $("codeSave").disabled = true;
  updateGutter();
  loadCodeFiles();
}
function updateGutter() {
  const n = Math.max(1, $("codeText").value.split("\n").length);
  $("codeGutter").textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
  $("codeGutter").scrollTop = $("codeText").scrollTop;
}
async function saveCode() {
  if (!code.file || !code.dirty) return;
  const r = await api.fs.write(state.game.path, code.file, $("codeText").value);
  if (!r.ok) return toast(r.msg, "bad");
  code.dirty = false;
  $("codeSave").disabled = true;
  $("codeName").textContent = code.file;
  toast("Enregistré.", "good");
}
$("codeText").addEventListener("input", () => {
  code.dirty = true;
  $("codeSave").disabled = false;
  $("codeName").textContent = code.file + " •";
  updateGutter();
});
$("codeText").addEventListener("scroll", () => ($("codeGutter").scrollTop = $("codeText").scrollTop));
$("codeText").addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  e.preventDefault();
  const t = e.target;
  const a = t.selectionStart;
  t.setRangeText("\t", a, t.selectionEnd, "end");
  t.dispatchEvent(new Event("input"));
});
$("codeSave").addEventListener("click", saveCode);
$("codeRefresh").addEventListener("click", loadCodeFiles);
$("codeVscode").addEventListener("click", async () => {
  if (!needGame()) return;
  const r = await api.vscode(state.game.path, code.file);
  if (!r.ok) toast("VS Code introuvable.", "bad");
});

// ------------------------------------------------------------------
// Versions (Git)
// ------------------------------------------------------------------
async function loadVersions() {
  const body = $("versionsBody");
  if (!state.game) return body.replaceChildren(placeholder("branch", "Sélectionne un projet."));
  body.replaceChildren(placeholder("branch", "Chargement…"));
  const st = await api.git.status(state.game.path);
  $("gitInfo").textContent = "";
  if (!st.git) {
    return body.replaceChildren(
      el("div", { className: "callout" }, [
        el("div", { className: "grow" }, [el("b", { textContent: "Git n'est pas installé" }), el("span", { textContent: "Les sauvegardes utilisent Git. Installe-le depuis git-scm.com, puis reviens ici." })]),
        el("button", { className: "btn", html: icon("external") + "git-scm.com", onclick: () => api.open.url("https://git-scm.com/download/win") }),
      ])
    );
  }
  if (!st.repo) {
    return body.replaceChildren(
      el("div", { className: "callout" }, [
        el("div", { className: "grow" }, [
          el("b", { textContent: "Activer les sauvegardes" }),
          el("span", { textContent: "Garde des versions de ton projet pour revenir en arrière si un changement casse quelque chose." }),
        ]),
        el("button", {
          className: "btn primary",
          textContent: "Activer",
          onclick: async () => {
            const r = await api.git.init(state.game.path);
            toast(r.msg, r.ok ? "good" : "bad");
            loadVersions();
          },
        }),
      ])
    );
  }
  $("gitInfo").textContent = st.changes ? st.changes + " fichier(s) modifié(s) depuis la dernière version" : "Tout est sauvegardé";
  const msg = el("input", { placeholder: "Décris cette version (ex. « Menu principal terminé »)" });
  const saveBtn = el("button", { className: "btn primary", html: icon("save") + "Sauvegarder" });
  const doSave = async () => {
    saveBtn.disabled = true;
    const r = await api.git.commit(state.game.path, msg.value);
    toast(r.msg, r.ok ? "good" : "bad");
    loadVersions();
  };
  saveBtn.onclick = doSave;
  msg.addEventListener("keydown", (e) => e.key === "Enter" && doSave());
  const list = el("div", { className: "list" });
  for (const c of st.commits) {
    const restore = el("button", { className: "btn ghost", html: icon("undo", 14) + "Revenir ici" });
    restore.onclick = async () => {
      const r = await api.git.restore(state.game.path, c.hash);
      if (r.cancelled) return;
      toast(r.msg, r.ok ? "good" : "bad");
      loadVersions();
    };
    list.append(
      el("div", { className: "li" }, [
        el("span", { className: "hash", textContent: c.hash }),
        el("div", { className: "lmain" }, [el("div", { className: "ltitle", textContent: c.msg }), el("div", { className: "lsub", textContent: c.when })]),
        el("div", { className: "lact" }, [restore]),
      ])
    );
  }
  body.replaceChildren(
    el("div", {}, [
      el("div", { className: "callout" }, [el("div", { className: "grow" }, [msg]), saveBtn]),
      el("p", { className: "hint", textContent: "Les versions concernent les fichiers du projet (scripts, assets, notes). Ce que tu construis directement dans Studio est sauvegardé par Roblox (Fichier › Historique des versions)." }),
      st.commits.length ? list : placeholder("branch", "Aucune version pour l'instant."),
    ])
  );
}

// ------------------------------------------------------------------
// Historique + favoris
// ------------------------------------------------------------------
const hist = { sub: "history", data: { history: [], favorites: [] } };
function timeAgo(ts) {
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return "à l'instant";
  if (d < 3600) return "il y a " + Math.floor(d / 60) + " min";
  if (d < 86400) return "il y a " + Math.floor(d / 3600) + " h";
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
async function loadHistory() {
  hist.data = await api.history.get();
  document.querySelectorAll("#historySwitch button").forEach((b) => b.classList.toggle("active", b.dataset.sub === hist.sub));
  const action = $("historyAction");
  const body = $("historyBody");
  if (hist.sub === "history") {
    action.innerHTML = icon("trash", 14) + "Tout effacer";
    action.onclick = async () => {
      if (!confirm("Effacer tout l'historique ?")) return;
      await api.history.clear();
      loadHistory();
    };
    action.classList.toggle("hidden", !hist.data.history.length);
    if (!hist.data.history.length) return body.replaceChildren(placeholder("clock", "Les demandes envoyées à Claude depuis l'app apparaîtront ici."));
    const list = el("div", { className: "list" });
    for (const h of hist.data.history) list.append(historyRow(h.label, `${h.game ? h.game + " · " : ""}${timeAgo(h.at)}`, h.text, false));
    body.replaceChildren(list);
  } else {
    action.innerHTML = icon("plus", 14) + "Nouveau favori";
    action.classList.remove("hidden");
    action.onclick = () => editFavorite();
    if (!hist.data.favorites.length) return body.replaceChildren(placeholder("star", "Crée tes propres boutons de demandes réutilisables, ou ajoute-en depuis l'historique avec l'étoile."));
    const list = el("div", { className: "list" });
    for (const f of hist.data.favorites) list.append(historyRow(f.name, f.text.slice(0, 120).replace(/\s+/g, " "), f.text, f));
    body.replaceChildren(list);
  }
}
function historyRow(title, sub, text, fav) {
  const send = el("button", { className: "btn primary", html: icon("send", 14) + "Envoyer" });
  send.onclick = () => needGame() && sendToClaude(text, true, fav ? "★ " + fav.name : title);
  const copy = el("button", { className: "icon-btn", html: icon("copy", 15), title: "Copier" });
  copy.onclick = () => (navigator.clipboard.writeText(text), toast("Copié."));
  const extra = fav
    ? [
        el("button", { className: "icon-btn", html: icon("wand", 15), title: "Modifier", onclick: () => editFavorite(fav) }),
        el("button", {
          className: "icon-btn",
          html: icon("trash", 15),
          title: "Supprimer",
          onclick: async () => {
            await api.history.setFavorites(hist.data.favorites.filter((x) => x.id !== fav.id));
            loadHistory();
          },
        }),
      ]
    : [el("button", { className: "icon-btn", html: icon("star", 15), title: "Ajouter aux favoris", onclick: () => addFavorite(title, text) })];
  return el("div", { className: "li" }, [
    el("div", { className: "lmain", title: text }, [el("div", { className: "ltitle", textContent: title }), el("div", { className: "lsub", textContent: sub })]),
    el("div", { className: "lact" }, [copy, ...extra, send]),
  ]);
}
async function addFavorite(name, text) {
  const d = await api.history.get();
  d.favorites.unshift({ id: Date.now() + "", name: name.replace(/^Créer : /, ""), text });
  await api.history.setFavorites(d.favorites);
  toast("Ajouté aux favoris.", "good");
  if (currentPage === "history") loadHistory();
}
function editFavorite(fav) {
  const name = el("input", { value: fav ? fav.name : "", placeholder: "Corriger les erreurs" });
  const text = el("textarea", { value: fav ? fav.text : "", placeholder: "Le message envoyé à Claude…", style: "min-height:160px" });
  openModal(fav ? "Modifier le favori" : "Nouveau favori", [el("div", { className: "field" }, [el("label", { textContent: "Nom" }), name]), el("div", { className: "field" }, [el("label", { textContent: "Message" }), text])], [
    el("button", { className: "btn ghost", textContent: "Annuler", onclick: closeModal }),
    el("button", {
      className: "btn primary",
      textContent: "Enregistrer",
      onclick: async () => {
        if (!text.value.trim()) return;
        const d = await api.history.get();
        if (fav) d.favorites = d.favorites.map((x) => (x.id === fav.id ? { ...x, name: name.value.trim() || x.name, text: text.value } : x));
        else d.favorites.unshift({ id: Date.now() + "", name: name.value.trim() || "Sans nom", text: text.value });
        await api.history.setFavorites(d.favorites);
        closeModal();
        loadHistory();
      },
    }),
  ]);
  setTimeout(() => name.focus(), 50);
}
document.querySelectorAll("#historySwitch button").forEach((b) =>
  b.addEventListener("click", () => {
    hist.sub = b.dataset.sub;
    loadHistory();
  })
);

// ------------------------------------------------------------------
// Statistiques
// ------------------------------------------------------------------
async function loadStats() {
  const body = $("statsBody");
  if (!state.game) return body.replaceChildren(placeholder("chart", "Sélectionne un projet."));
  if (!state.game.universeId) return body.replaceChildren(placeholder("chart", "Ce projet n'est pas relié à un jeu Roblox. Importe-le avec ses identifiants pour voir ses statistiques."));
  body.replaceChildren(placeholder("chart", "Chargement…"));
  const s = await api.stats.get(state.game.universeId);
  if (!s.ok) return body.replaceChildren(placeholder("chart", s.msg));
  const total = s.up + s.down;
  const ratio = total ? Math.round((s.up / total) * 100) : 0;
  const card = (ic, label, value, sub, extra) =>
    el("div", { className: "stat" }, [el("div", { className: "sl", html: icon(ic, 14) }, [label]), el("div", { className: "sv", textContent: value }), sub ? el("div", { className: "ss", textContent: sub }) : null, extra || null]);
  body.replaceChildren(
    el("div", {}, [
      el("p", { className: "hint", textContent: `${s.name} · mis à jour ${new Date(s.updated).toLocaleDateString("fr-FR")}` }),
      el("div", { className: "stat-grid" }, [
        card("users", "Joueurs en ligne", fmtNum(s.playing), "en ce moment"),
        card("play", "Visites", fmtNum(s.visits), "depuis la création"),
        card("star", "Favoris", fmtNum(s.favorites)),
        card("flame", "J'aime", ratio + " %", `${fmtNum(s.up)} 👍 · ${fmtNum(s.down)} 👎`, el("div", { className: "bar" }, [el("div", { style: `width:${ratio}%` })])),
      ]),
      el("p", { className: "hint", style: "margin-top:16px", textContent: "Les revenus en Robux et les statistiques détaillées sont sur create.roblox.com (Analytics) : Roblox ne les partage pas avec les apps extérieures sans connexion." }),
      el("button", { className: "btn", html: icon("external") + "Ouvrir Analytics", onclick: () => api.open.url(`https://create.roblox.com/dashboard/creations/experiences/${state.game.universeId}/analytics/overview`) }),
    ])
  );
}
$("statsRefresh").addEventListener("click", loadStats);

// ------------------------------------------------------------------
// Mode Équipe
// ------------------------------------------------------------------
function openTeam() {
  if (!needGame()) return;
  const chosen = new Set(["ui", "scripts", "qa"]);
  const chips = el(
    "div",
    { className: "chips" },
    window.TEAM_ROLES.map((r) => {
      const c = el("button", { className: "chip" + (chosen.has(r.id) ? " on" : ""), textContent: r.name });
      c.onclick = () => {
        chosen.has(r.id) ? chosen.delete(r.id) : chosen.add(r.id);
        c.classList.toggle("on");
      };
      return c;
    })
  );
  const goal = el("textarea", { placeholder: "Ex. Faire la boutique d'œufs complète : interface, achat côté serveur, sauvegarde, tests." });
  openModal(
    "Mode Équipe",
    [
      el("p", { className: "hint", textContent: "Ouvre une conversation par rôle. Chaque Claude ne touche qu'à sa partie et ils se coordonnent avec ROADMAP.md." }),
      el("div", { className: "field" }, [el("label", { textContent: "Rôles" }), chips]),
      el("div", { className: "field" }, [el("label", { textContent: "Objectif de l'équipe" }), goal]),
      el("p", { className: "hint", textContent: "Chaque conversation utilise ton quota Claude : 2 ou 3 rôles suffisent en général." }),
    ],
    [
      el("button", { className: "btn ghost", textContent: "Annuler", onclick: closeModal }),
      el("button", {
        className: "btn primary",
        html: icon("users") + "Lancer l'équipe",
        onclick: () => {
          const roles = window.TEAM_ROLES.filter((r) => chosen.has(r.id));
          if (!roles.length) return toast("Choisis au moins un rôle.", "bad");
          const free = (Number(state.settings.maxTabs) || 6) - state.tabs.length;
          if (roles.length > free) return toast(`Il reste ${free} conversation(s) possible(s) : ferme des onglets ou augmente le maximum dans Réglages.`, "bad");
          closeModal();
          launchTeam(roles, goal.value.trim());
        },
      }),
    ]
  );
}

function launchTeam(roles, goal) {
  api.history.add({ game: state.game.name, label: "Équipe : " + roles.map((r) => r.name).join(", "), text: goal });
  roles.forEach((role, i) => {
    const tab = createTab();
    if (!tab) return;
    tab.name = role.name;
    tab.el.querySelector("span:nth-child(2)").textContent = role.name;
    const others = roles.filter((r) => r !== role);
    // Attend que Claude soit prêt (plus de sortie depuis 1,5 s) avant d'envoyer le rôle
    const started = Date.now();
    const wait = setInterval(() => {
      const ready = tab.gotData && Date.now() - tab.lastData > 1500;
      if (ready || Date.now() - started > 25000) {
        clearInterval(wait);
        setTimeout(() => sendToClaude(window.teamPrompt(role, goal, state.game, others), true, null, tab), i * 400);
      }
    }, 500);
  });
}
$("teamBtn").addEventListener("click", openTeam);

// ------------------------------------------------------------------
// Mode mini
// ------------------------------------------------------------------
let mini = false;
async function setMini(on) {
  mini = on;
  if (on) showPage("console");
  document.body.classList.toggle("mini", on);
  await api.win.mini(on);
  setTimeout(() => fitActive(true), 150);
}
$("miniBtn").addEventListener("click", () => setMini(!mini));
$("sbMiniExit").addEventListener("click", () => setMini(false));

// ------------------------------------------------------------------
// Mises à jour
// ------------------------------------------------------------------
const update = { state: "idle" };
api.update.onState((u) => {
  Object.assign(update, u);
  const b = $("sbUpdate");
  if (u.state === "ready") {
    b.innerHTML = icon("download", 13) + `Mise à jour ${u.version || ""} prête · Redémarrer`;
    b.classList.remove("hidden");
    b.onclick = () => api.update.install();
    toast(`La version ${u.version || ""} est prête : redémarre l'app quand tu veux.`, "good");
  } else if (u.state === "downloading") {
    b.innerHTML = icon("download", 13) + "Téléchargement de la mise à jour" + (u.percent != null ? ` · ${u.percent} %` : "…");
    b.classList.remove("hidden");
    b.onclick = null;
  } else {
    b.classList.add("hidden");
  }
  if (currentPage === "settings") renderSettings();
});

// ------------------------------------------------------------------
// Raccourcis clavier
// ------------------------------------------------------------------
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return closeModal();
  if (!e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === "s" && currentPage === "code") {
    e.preventDefault();
    return saveCode();
  }
  if (k === "t") {
    e.preventDefault();
    createTab();
  } else if (k === "w" && state.active) {
    e.preventDefault();
    closeTab(state.active);
  } else if (k === ",") {
    e.preventDefault();
    renderSettings("general");
  } else if (k === "tab" && state.tabs.length > 1) {
    e.preventDefault();
    const i = state.tabs.indexOf(state.active);
    activateTab(state.tabs[(i + (e.shiftKey ? -1 : 1) + state.tabs.length) % state.tabs.length]);
  }
});

// ------------------------------------------------------------------
// Démarrage
// ------------------------------------------------------------------
(async () => {
  hydrateIcons();
  state.settings = await api.settings.get();
  applyAppearance();
  await loadGames();
  updateEmpty();
  if (!state.game) {
    refreshTools();
    refreshStatus(true);
  }
})();
