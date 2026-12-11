// Fonctions supplémentaires : fichiers du projet, assets, roadmap, Git, stats Roblox,
// historique des demandes, favoris, mode mini.
const path = require("node:path");
const fs = require("node:fs");
const { spawn } = require("node:child_process");

const TEXT_EXT = [".luau", ".lua", ".json", ".toml", ".md", ".txt"];
const IMAGE_EXT = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
const MODEL_EXT = [".fbx", ".obj", ".glb", ".gltf", ".blend", ".rbxm", ".rbxmx"];
const SKIP_DIRS = new Set(["node_modules", ".git", ".vscode", "Packages", "DevPackages"]);

function register(ipcMain, ctx) {
  const { app, run, send, exists, getWin, IS_WIN } = ctx;

  // ---------------- Sécurité : on ne touche qu'à l'intérieur du projet ----------------
  function inside(root, rel) {
    const base = path.resolve(root);
    const full = path.resolve(base, rel || ".");
    if (full !== base && !full.startsWith(base + path.sep)) throw new Error("Chemin hors du projet");
    return full;
  }

  function walk(root, dir, exts, out, depth = 0) {
    if (depth > 8 || out.length > 2000) return;
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".") && e.name !== ".devpanel.json") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) walk(root, full, exts, out, depth + 1);
      } else if (!exts || exts.includes(path.extname(e.name).toLowerCase())) {
        const st = fs.statSync(full);
        out.push({ rel: path.relative(root, full).split(path.sep).join("/"), size: st.size, mtime: st.mtimeMs });
      }
    }
  }

  ipcMain.handle("fs:read", (_e, { root, rel }) => {
    try {
      const f = inside(root, rel);
      if (!exists(f)) return { ok: true, exists: false, text: "" };
      if (fs.statSync(f).size > 2 * 1024 * 1024) return { ok: false, msg: "Fichier trop gros pour l'éditeur." };
      return { ok: true, exists: true, text: fs.readFileSync(f, "utf8") };
    } catch (err) {
      return { ok: false, msg: err.message };
    }
  });

  ipcMain.handle("fs:write", (_e, { root, rel, text }) => {
    try {
      const f = inside(root, rel);
      if (!TEXT_EXT.includes(path.extname(f).toLowerCase())) return { ok: false, msg: "Type de fichier non modifiable." };
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
      return { ok: true };
    } catch (err) {
      return { ok: false, msg: err.message };
    }
  });

  ipcMain.handle("fs:code", (_e, root) => {
    const out = [];
    walk(root, root, [".luau", ".lua"], out);
    return out.sort((a, b) => a.rel.localeCompare(b.rel));
  });

  ipcMain.handle("fs:assets", (_e, root) => {
    const dir = path.join(root, "assets");
    const out = [];
    walk(root, dir, [...IMAGE_EXT, ...MODEL_EXT], out);
    return out
      .map((f) => {
        const ext = path.extname(f.rel).toLowerCase();
        const item = { ...f, kind: IMAGE_EXT.includes(ext) ? "image" : "model" };
        if (item.kind === "image" && f.size < 6 * 1024 * 1024) {
          try {
            const mime = ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" : ext === ".webp" ? "image/webp" : ext === ".gif" ? "image/gif" : "image/png";
            item.src = `data:${mime};base64,` + fs.readFileSync(inside(root, f.rel)).toString("base64");
          } catch {}
        }
        return item;
      })
      .sort((a, b) => b.mtime - a.mtime);
  });

  ipcMain.handle("fs:reveal", (_e, { root, rel }) => {
    try {
      ctx.shell.showItemInFolder(inside(root, rel));
    } catch {}
  });

  // ---------------- Surveillance de ROADMAP.md et NOTES.md ----------------
  let watcher = null;
  let watchTimer = null;
  ipcMain.handle("fs:watch", (_e, root) => {
    if (watcher) watcher.close();
    watcher = null;
    if (!root || !exists(root)) return;
    try {
      watcher = fs.watch(root, (_type, file) => {
        if (!file || !/^(ROADMAP|NOTES)\.md$/i.test(String(file))) return;
        clearTimeout(watchTimer);
        watchTimer = setTimeout(() => send("fs:changed", String(file)), 250);
      });
    } catch {}
  });

  // ---------------- Git (versions) ----------------
  const git = (root, args, timeout = 30000) => run("git", args, { cwd: root, timeout });

  ipcMain.handle("git:status", async (_e, root) => {
    const v = await git(root, ["--version"], 8000);
    if (!v.ok) return { git: false };
    const inRepo = exists(path.join(root, ".git"));
    if (!inRepo) return { git: true, repo: false };
    const st = await git(root, ["status", "--porcelain"]);
    const log = await git(root, ["log", "--date=format:%d/%m/%Y à %H:%M", "--pretty=format:%h%x09%an%x09%ad%x09%s", "-n", "60"]);
    const commits = log.ok
      ? log.out
          .split(/\r?\n/)
          .filter(Boolean)
          .map((l) => {
            const [hash, author, when, ...msg] = l.split("\t");
            return { hash, author, when, msg: msg.join("\t") };
          })
      : [];
    const changes = st.out.split(/\r?\n/).filter(Boolean).length;
    return { git: true, repo: true, changes, commits };
  });

  ipcMain.handle("git:init", async (_e, root) => {
    const r = await git(root, ["init"]);
    if (!r.ok) return { ok: false, msg: r.err };
    // Identité seulement si Git n'en a pas déjà une
    const who = await git(root, ["config", "user.email"], 8000);
    if (!who.ok || !who.out.trim()) {
      await git(root, ["config", "user.name", "Roblox Dev Panel"]);
      await git(root, ["config", "user.email", "devpanel@local"]);
    }
    if (!exists(path.join(root, ".gitignore"))) fs.writeFileSync(path.join(root, ".gitignore"), "sourcemap.json\n*.lock\n");
    await git(root, ["add", "-A"]);
    const c = await git(root, ["commit", "-m", "Première version"]);
    return { ok: c.ok || /nothing to commit/i.test(c.out + c.err), msg: "Sauvegardes activées." };
  });

  ipcMain.handle("git:commit", async (_e, { root, msg }) => {
    const message = String(msg || "").trim().slice(0, 200) || "Sauvegarde du " + new Date().toLocaleString("fr-FR");
    await git(root, ["add", "-A"]);
    const c = await git(root, ["commit", "-m", message]);
    if (/nothing to commit|rien à valider/i.test(c.out + c.err)) return { ok: true, msg: "Aucun changement à sauvegarder." };
    return { ok: c.ok, msg: c.ok ? "Version sauvegardée." : c.err || c.out };
  });

  ipcMain.handle("git:restore", async (_e, { root, hash }) => {
    if (!/^[0-9a-f]{4,40}$/i.test(hash || "")) return { ok: false, msg: "Version invalide." };
    const { response } = await ctx.dialog.showMessageBox(getWin(), {
      type: "warning",
      title: "Revenir à une version",
      message: `Revenir à la version ${hash} ?`,
      detail: "Les fichiers du projet reprennent leur état de cette version. Tes changements actuels sont d'abord sauvegardés, donc tu pourras revenir en arrière.",
      buttons: ["Revenir à cette version", "Annuler"],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    if (response !== 0) return { ok: false, cancelled: true };
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", "Sauvegarde automatique avant restauration"]);
    const r = await git(root, ["checkout", hash, "--", "."]);
    if (!r.ok) return { ok: false, msg: r.err };
    await git(root, ["add", "-A"]);
    await git(root, ["commit", "-m", `Restauration de la version ${hash}`]);
    return { ok: true, msg: `Version ${hash} restaurée.` };
  });

  // ---------------- Statistiques Roblox (API publique) ----------------
  async function getJson(url) {
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }
  ipcMain.handle("stats:get", async (_e, universeId) => {
    if (!/^\d+$/.test(String(universeId || ""))) return { ok: false, msg: "Projet non relié à un jeu Roblox." };
    try {
      const [g, v] = await Promise.all([
        getJson(`https://games.roblox.com/v1/games?universeIds=${universeId}`),
        getJson(`https://games.roblox.com/v1/games/votes?universeIds=${universeId}`).catch(() => ({ data: [] })),
      ]);
      const info = (g.data && g.data[0]) || null;
      if (!info) return { ok: false, msg: "Jeu introuvable (privé ou pas encore publié ?)." };
      const votes = (v.data && v.data[0]) || {};
      return {
        ok: true,
        name: info.name,
        playing: info.playing || 0,
        visits: info.visits || 0,
        favorites: info.favoritedCount || 0,
        maxPlayers: info.maxPlayers,
        updated: info.updated,
        created: info.created,
        up: votes.upVotes || 0,
        down: votes.downVotes || 0,
        rootPlaceId: info.rootPlaceId,
      };
    } catch (err) {
      return { ok: false, msg: "Impossible de joindre Roblox : " + err.message };
    }
  });

  // ---------------- Historique et favoris ----------------
  const dataFile = () => path.join(app.getPath("userData"), "history.json");
  const loadData = () => {
    try {
      return { history: [], favorites: [], ...JSON.parse(fs.readFileSync(dataFile(), "utf8")) };
    } catch {
      return { history: [], favorites: [] };
    }
  };
  const saveData = (d) => fs.writeFileSync(dataFile(), JSON.stringify(d, null, 2));

  ipcMain.handle("history:get", () => loadData());
  ipcMain.handle("history:add", (_e, item) => {
    const d = loadData();
    d.history.unshift({ id: Date.now() + "", at: Date.now(), game: item.game || "", label: String(item.label || "").slice(0, 80), text: String(item.text || "").slice(0, 20000) });
    d.history = d.history.slice(0, 200);
    saveData(d);
    return true;
  });
  ipcMain.handle("history:clear", () => {
    const d = loadData();
    d.history = [];
    saveData(d);
    return true;
  });
  ipcMain.handle("favorites:set", (_e, favorites) => {
    const d = loadData();
    d.favorites = (Array.isArray(favorites) ? favorites : []).slice(0, 50).map((f) => ({
      id: String(f.id || Date.now()),
      name: String(f.name || "Sans nom").slice(0, 60),
      text: String(f.text || "").slice(0, 20000),
    }));
    saveData(d);
    return true;
  });

  // ---------------- Mode mini ----------------
  let normalBounds = null;
  ipcMain.handle("window:mini", (_e, on) => {
    const win = getWin();
    if (!win) return false;
    if (on) {
      normalBounds = win.getBounds();
      win.setMinimumSize(380, 420);
      win.setBounds({ width: 460, height: 720, x: normalBounds.x + normalBounds.width - 480, y: normalBounds.y + 20 });
      win.setAlwaysOnTop(true, "floating");
    } else {
      win.setAlwaysOnTop(false);
      win.setMinimumSize(1100, 680);
      if (normalBounds) win.setBounds(normalBounds);
    }
    return true;
  });

  // ---------------- Couleurs des boutons de la fenêtre (thème) ----------------
  ipcMain.handle("window:theme", (_e, theme) => {
    const win = getWin();
    if (!win || !IS_WIN || !win.setTitleBarOverlay) return;
    const light = theme === "light";
    try {
      win.setTitleBarOverlay({ color: light ? "#f6f7f9" : "#0d0f14", symbolColor: light ? "#4a5263" : "#9aa3b5", height: 40 });
      win.setBackgroundColor(light ? "#f6f7f9" : "#0d0f14");
    } catch {}
  });

  // ---------------- VS Code ----------------
  ipcMain.handle("open:vscode", (_e, { root, rel }) => {
    try {
      const target = rel ? inside(root, rel) : root;
      spawn("code", [root, ...(rel ? ["-g", target] : [])], { shell: IS_WIN, detached: true, stdio: "ignore", windowsHide: true }).unref();
      return { ok: true };
    } catch (err) {
      return { ok: false, msg: err.message };
    }
  });
}

module.exports = { register };
