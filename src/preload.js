// Pont sécurisé entre l'interface et le processus principal
const { contextBridge, ipcRenderer, webUtils } = require("electron");

const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
const listen = (ch) => (cb) => {
  const fn = (_e, payload) => cb(payload);
  ipcRenderer.on(ch, fn);
  return () => ipcRenderer.removeListener(ch, fn);
};

contextBridge.exposeInMainWorld("api", {
  platform: process.platform,
  settings: {
    get: () => invoke("settings:get"),
    set: (patch) => invoke("settings:set", patch),
    reset: () => invoke("settings:reset"),
  },
  pickFolder: () => invoke("dialog:pickFolder"),
  pickFile: () => invoke("dialog:pickFile"),
  games: {
    list: () => invoke("games:list"),
    create: (name) => invoke("games:create", name),
    import: () => invoke("games:import"),
    importById: (opts) => invoke("games:importById", opts),
    remove: (dir) => invoke("games:delete", dir),
  },
  open: {
    path: (p) => invoke("open:path", p),
    url: (u) => invoke("open:url", u),
    panelFolder: () => invoke("open:panelFolder"),
  },
  term: {
    start: (opts) => invoke("term:start", opts),
    stop: (id) => invoke("term:stop", id),
    stopAll: () => invoke("term:stopAll"),
    write: (id, data) => ipcRenderer.send("term:write", { id, data }),
    resize: (id, cols, rows) => ipcRenderer.send("term:resize", { id, cols, rows }),
    onData: listen("term:data"),
    onExit: listen("term:exit"),
  },
  studio: { open: (game) => invoke("studio:open", game) },
  blender: { open: () => invoke("blender:open") },
  status: { windows: () => invoke("status:windows"), mcp: (cwd) => invoke("status:mcp", cwd) },
  mcp: { add: (which) => invoke("mcp:add", which) },
  tools: {
    versions: (cwd) => invoke("tools:versions", cwd),
    run: (cmd, args, cwd) => invoke("tools:run", { cmd, args, cwd }),
  },
  fs: {
    read: (root, rel) => invoke("fs:read", { root, rel }),
    write: (root, rel, text) => invoke("fs:write", { root, rel, text }),
    code: (root) => invoke("fs:code", root),
    assets: (root) => invoke("fs:assets", root),
    reveal: (root, rel) => invoke("fs:reveal", { root, rel }),
    watch: (root) => invoke("fs:watch", root),
    onChanged: listen("fs:changed"),
  },
  git: {
    status: (root) => invoke("git:status", root),
    init: (root) => invoke("git:init", root),
    commit: (root, msg) => invoke("git:commit", { root, msg }),
    restore: (root, hash) => invoke("git:restore", { root, hash }),
  },
  stats: { get: (universeId) => invoke("stats:get", universeId) },
  history: {
    get: () => invoke("history:get"),
    add: (item) => invoke("history:add", item),
    clear: () => invoke("history:clear"),
    setFavorites: (f) => invoke("favorites:set", f),
  },
  win: { mini: (on) => invoke("window:mini", on), theme: (t) => invoke("window:theme", t) },
  clip: {
    image: (root) => invoke("clip:image", root),
    snip: (root) => invoke("clip:snip", root),
  },
  filePath: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
  update: {
    check: () => invoke("update:check"),
    install: () => invoke("update:install"),
    onState: listen("update:state"),
  },
  vscode: (root, rel) => invoke("open:vscode", { root, rel }),
  rojo: {
    start: (cwd) => invoke("rojo:start", cwd),
    stop: () => invoke("rojo:stop"),
    onLog: listen("rojo:log"),
    onState: listen("rojo:state"),
  },
});
