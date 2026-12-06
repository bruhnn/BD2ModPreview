// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  shell,
} = require("electron");
const crypto = require("node:crypto");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const DEV_URL = process.env.ELECTRON_DEV_URL;
const DIST = path.join(__dirname, "..", "dist");

// com.bruhnn.BD2ModPreview
app.setName("BD2ModPreview");
app.setPath(
  "userData",
  path.join(app.getPath("appData"), "com.bruhnn.BD2ModPreview"),
);
const cacheDir = path.join(app.getPath("cache"), "com.bruhnn.BD2ModPreview");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

let win = null;

// errors.rs
const error = (type, message) =>
  message === undefined ? { type } : { type, message };

function handle(command, fn) {
  ipcMain.handle(command, async (_event, args = {}) => {
    try {
      return { ok: true, value: await fn(args) };
    } catch (reason) {
      return {
        ok: false,
        error: reason instanceof Error ? reason.message : reason,
      };
    }
  });
}

// [paths] [--theme ] [--language ]
function launchArgs(argv = process.argv, cwd = process.cwd()) {
  const args = argv.slice(1);
  if (!app.isPackaged) {
    const appIndex = args.findIndex((arg) => !arg.startsWith("-"));
    if (appIndex !== -1) args.splice(appIndex, 1);
  }
  const result = { paths: [], theme: null, language: null };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const [flag, inline] = arg.split("=", 2);
    if (flag === "--theme" || flag === "--language") {
      result[flag.slice(2)] = inline ?? args[++i] ?? null;
    } else if (!arg.startsWith("-")) {
      result.paths.push(path.resolve(cwd, arg));
    }
  }

  return result;
}

const statePath = path.join(
  app.getPath("userData"),
  "electron-window-state.json",
);

function loadWindowState() {
  try {
    return JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return {};
  }
}

function saveWindowState() {
  if (!win) return;
  const state = { ...win.getNormalBounds(), maximized: win.isMaximized() };
  try {
    fs.writeFileSync(statePath, JSON.stringify(state));
  } catch {}
}

const modFolders = new Set();

const modFileUrl = (filePath, version) =>
  `app://bundle/mod-files/${encodeURIComponent(filePath)}?v=${version}`;

async function serveModFile(encodedPath) {
  const file = path.resolve(decodeURIComponent(encodedPath));
  if (!modFolders.has(path.dirname(file)))
    return new Response("Not found", { status: 404 });
  const response = await net.fetch(pathToFileURL(file).toString());
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  return new Response(response.body, { status: response.status, headers });
}

const MOD_PATTERNS = [
  ["idle", "char"],
  ["cutscene", "cutscene_char"],
  ["illustdating", "illust_dating"],
  ["illustspecial", "illust_special"],
  ["specialillust", "specialillust"],
  ["illusttalk", "illust_talk"],
  ["npc", "npc"],
];

function detectFolderType(entries) {
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const name = entry.name.toLowerCase();
    if (!name.endsWith(".modfile")) continue;
    for (const [type, prefix] of MOD_PATTERNS) {
      if (name.startsWith(prefix))
        return [
          type,
          name.slice(prefix.length, -".modfile".length).split("_")[0],
        ];
    }
  }
  return ["unknown", null];
}

handle("get_spine_assets", async ({ folderPath }) => {
  if (!fs.existsSync(folderPath)) throw error("DirectoryNotFound", folderPath);

  let entries;
  try {
    entries = await fsp.readdir(folderPath, { withFileTypes: true });
  } catch (e) {
    throw error("DirectoryInvalidError", [folderPath, e.message]);
  }

  const rawData = {};
  const version = Date.now();
  let skeleton = null;
  let atlas = null;

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).slice(1);
    if (!["json", "skel", "atlas", "png"].includes(ext)) continue;

    rawData[entry.name] = modFileUrl(path.resolve(folderPath, entry.name), version);
    if (ext === "json" || ext === "skel") skeleton = entry.name;
    if (ext === "atlas") atlas = entry.name;
  }

  if (!skeleton) throw error("MissingSkeletonOrJson");
  if (!atlas) throw error("MissingAtlas");

  modFolders.add(path.resolve(folderPath));

  const [modType, modId] = detectFolderType(entries);
  return {
    modType,
    modId,
    skeletonFilename: skeleton,
    atlasFilename: atlas,
    rawData,
  };
});

handle("get_mod_backgrounds", async () => {
  throw error(
    "IOError",
    "Mod backgrounds are not implemented in the Electron build yet",
  );
});

const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");

const emitAssetDownload = (event) =>
  win?.webContents.send("asset-download", event);

async function fetchBytes(id, url, limit) {
  const response = await net.fetch(url, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const total = Number(response.headers.get("content-length")) || null;
  if (total && total > limit) throw new Error("File is too large");

  const chunks = [];
  let received = 0;
  let last = Date.now();

  for await (const value of response.body) {
    chunks.push(value);
    received += value.length;
    if (received > limit) throw new Error("File is too large");

    if (Date.now() - last >= 100) {
      last = Date.now();
      emitAssetDownload({ type: "progress", id, received, total });
    }
  }

  emitAssetDownload({ type: "progress", id, received, total });
  return Buffer.concat(chunks);
}

const ASSET_SOURCES = [
  ["jsDelivr", "https://cdn.jsdelivr.net/gh/bruhnn/Brown-Dust-2-Asset@master/"],
  [
    "GitHub",
    "https://raw.githubusercontent.com/bruhnn/Brown-Dust-2-Asset/master/",
  ],
];

async function fetchAsset(id, directory, file, limit, verify) {
  const failures = [];

  for (const [source, base] of ASSET_SOURCES) {
    emitAssetDownload({ type: "start", id, source });

    try {
      const data = await fetchBytes(id, `${base}${directory}${file}`, limit);
      if (!verify(data)) throw new Error("verification failed");
      return { data, failures };
    } catch (e) {
      failures.push(`${source}: ${e.message}`);
    }
  }

  throw failures.join("; ");
}

async function writeAtomic(filePath, data) {
  await fsp.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${crypto.randomUUID()}.download`;
  try {
    await fsp.writeFile(temporary, data);
    await fsp.rename(temporary, filePath);
  } finally {
    await fsp.rm(temporary, { force: true }).catch(() => {});
  }
}

async function getAudio(hash, cache, source) {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw "Invalid audio hash";
  const filePath = path.join(cacheDir, cache, `${hash}.ogg`);

  try {
    const cached = await fsp.readFile(filePath);
    if (sha256(cached) === hash)
      return { data: cached.toString("base64"), failures: [] };
    await fsp.rm(filePath, { force: true });
  } catch {}

  const { data, failures } = await fetchAsset(
    hash,
    source,
    `${hash}.ogg`,
    20 * 1024 * 1024,
    (data) =>
      data.subarray(0, 4).toString() === "OggS" && sha256(data) === hash,
  );
  await writeAtomic(filePath, data);
  return { data: data.toString("base64"), failures };
}

handle("get_dating_audio", ({ hash }) =>
  getAudio(hash, "dating-audio", "audio/dating/"),
);
handle("get_cutscene_audio", ({ hash }) =>
  getAudio(hash, "cutscene-audio", "audio/cutscene/"),
);

const backgroundsDir = path.join(cacheDir, "game-backgrounds");

handle("get_game_background", async ({ hash }) => {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw "Invalid background hash";
  const filePath = path.join(backgroundsDir, `${hash}.webp`);
  let data = await fsp.readFile(filePath).catch(() => null);

  if (!data) {
    ({ data } = await fetchAsset(
      hash,
      "backgrounds/cutscene/",
      `${hash}.webp`,
      64 * 1024 * 1024,
      (data) => sha256(data) === hash,
    ));
    await writeAtomic(filePath, data);
  }

  return `data:image/webp;base64,${data.toString("base64")}`;
});

const ASSET_CACHE = {
  background: ["game-backgrounds", "webp"],
  voice: ["dating-audio", "ogg"],
  cutsceneAudio: ["cutscene-audio", "ogg"],
};

handle("missing_assets", async ({ kind, hashes }) => {
  const [directory, extension] = ASSET_CACHE[kind] ?? [];
  if (!directory) throw `Unknown asset kind: ${kind}`;
  return hashes.filter(
    (hash) => !fs.existsSync(path.join(cacheDir, directory, `${hash}.${extension}`)),
  );
});

handle("has_game_backgrounds", async ({ hashes }) =>
  hashes.every((hash) =>
    fs.existsSync(path.join(backgroundsDir, `${hash}.webp`)),
  ),
);

handle("get_game_background_cache_size", async () => {
  const entries = await fsp.readdir(backgroundsDir).catch(() => []);
  const sizes = await Promise.all(
    entries.map((name) =>
      fsp.stat(path.join(backgroundsDir, name)).then(
        (s) => s.size,
        () => 0,
      ),
    ),
  );
  return sizes.reduce((sum, size) => sum + size, 0);
});

handle("clear_game_background_cache", async () => {
  await fsp.rm(backgroundsDir, { recursive: true, force: true });
});

handle("get_version", async () => app.getVersion());
handle("get_user_locale", async () => app.getSystemLocale() || "en-US");
handle("get_launch_args", async () => launchArgs());

let pendingLaunches = [];
let rendererListening = false;

handle("listen_launches", async () => {
  rendererListening = true;
  const launches = pendingLaunches;
  pendingLaunches = [];
  return launches;
});
handle("open_url", async ({ url }) => {
  if (!/^https?:\/\//.test(url)) throw "Only http(s) links can be opened";
  await shell.openExternal(url);
});

handle("get_machine_id", async () => {
  const id = ["/etc/machine-id", "/var/lib/dbus/machine-id"]
    .map((file) => {
      try {
        return fs.readFileSync(file, "utf8").trim();
      } catch {
        return "";
      }
    })
    .find(Boolean);
  if (!id) throw error("MachineIdNotFound");
  return sha256(
    Buffer.concat([
      Buffer.from("BD2ModPreview"),
      Buffer.from(id.toLowerCase()),
    ]),
  );
});

handle("show_window", async () => win?.show());
handle("is_always_on_top", async () => win?.isAlwaysOnTop() ?? false);
handle("set_always_on_top", async ({ value }) => win?.setAlwaysOnTop(value));

handle("pick_folder", async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ["openDirectory"],
  });
  return result.canceled ? null : result.filePaths[0];
});

handle("save_file", async ({ defaultName, filters, bytes }) => {
  const result = await dialog.showSaveDialog(win, {
    defaultPath: defaultName,
    filters,
  });
  if (result.canceled || !result.filePath) return null;
  await fsp.writeFile(result.filePath, Buffer.from(bytes));
  return result.filePath;
});

function appDataPath(relative) {
  const root = app.getPath("userData");
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep))
    throw "Path is outside the app data folder";
  return full;
}

handle("read_app_data_text", async ({ path: relative }) => {
  try {
    return await fsp.readFile(appDataPath(relative), "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
});

handle("write_app_data_text", async ({ path: relative, text }) => {
  await writeAtomic(appDataPath(relative), text);
});

function createWindow() {
  const state = loadWindowState();

  win = new BrowserWindow({
    title: "BD2ModManager - Mod Preview",
    width: state.width ?? 800,
    height: state.height ?? 600,
    x: state.x,
    y: state.y,
    minWidth: 360,
    minHeight: 360,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (state.maximized) win.maximize();
  win.removeMenu();

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (details) => {
    if (!details.url.startsWith(DEV_URL ?? "app://")) details.preventDefault();
  });

  win.on("close", saveWindowState);
  win.on("closed", () => (win = null));
  win.webContents.on("did-start-loading", () => (rendererListening = false));

  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadURL("app://bundle/index.html");
}

const isPrimaryInstance = app.requestSingleInstanceLock();
if (!isPrimaryInstance) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv, workingDirectory) => {
    const args = launchArgs(argv, workingDirectory);
    if (win && rendererListening) win.webContents.send("launch", args);
    else pendingLaunches.push(args);

    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
}

app.whenReady().then(() => {
  if (!isPrimaryInstance) return;

  protocol.handle("app", (request) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/mod-files/"))
      return serveModFile(pathname.slice("/mod-files/".length));
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST))
      return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  createWindow();
});

app.on("window-all-closed", () => app.quit());
