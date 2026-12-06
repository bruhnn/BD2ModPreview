// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getMatches } from "@tauri-apps/plugin-cli";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
	BaseDirectory,
	exists,
	mkdir,
	readTextFile,
	rename,
	writeFile,
	writeTextFile,
} from "@tauri-apps/plugin-fs";
import { openUrl } from "@tauri-apps/plugin-opener";
import { saveWindowState, StateFlags } from "@tauri-apps/plugin-window-state";
import type { AssetDownloadEvent, ManagerMod, Platform } from ".";
import { createWebSupporter } from "./webSupporter";

const appData = { baseDir: BaseDirectory.AppData };

async function audioUrl(
	download: Promise<{ data: string; failures: string[] }>,
) {
	const { data, failures } = await download;
	return { url: `data:audio/ogg;base64,${data}`, failures };
}

export default {
	getVersion,
	getUserLocale: () => invoke("get_user_locale"),
	getMachineId: () => invoke("get_machine_id"),

	async getLaunchArgs() {
		const { args } = await getMatches();
		const text = (value: unknown) => (typeof value === "string" ? value : null);
		const path = args.path?.value;

		return {
			paths: (Array.isArray(path) ? path : [path]).filter(
				(p): p is string => typeof p === "string" && !!p,
			),
			theme: text(args.theme?.value),
			language: text(args.language?.value),
		};
	},

	openUrl: (url) => openUrl(url),

	showWindow: () => getCurrentWindow().show(),
	isAlwaysOnTop: () => getCurrentWindow().isAlwaysOnTop(),
	setAlwaysOnTop: (value) => getCurrentWindow().setAlwaysOnTop(value),
	setWindowFullscreen: (value) => getCurrentWindow().setFullscreen(value),
	saveWindowState: () => saveWindowState(StateFlags.ALL),

	onDragDrop: (callback) =>
		getCurrentWebview().onDragDropEvent(({ payload }) => {
			if (payload.type === "leave") return callback({ type: "leave" });

			callback({
				type: payload.type === "drop" ? "drop" : "over",
				x: payload.position.x / window.devicePixelRatio,
				y: payload.position.y / window.devicePixelRatio,
				paths: "paths" in payload ? payload.paths : [],
			});
		}),

	async pickFolder() {
		const path = await open({ directory: true, multiple: false });
		return typeof path === "string" ? path : null;
	},

	async saveFile(defaultName, filters, bytes) {
		const path = await save({ defaultPath: defaultName, filters });
		if (path) await writeFile(path, bytes);
		return path;
	},

	async readAppDataText(path) {
		if (!(await exists(path, appData))) return null;
		return readTextFile(path, appData);
	},

	async writeAppDataText(path, text) {
		const directory = path.split("/").slice(0, -1).join("/");
		if (directory) await mkdir(directory, { ...appData, recursive: true });
		await writeTextFile(`${path}.download`, text, appData);
		await rename(`${path}.download`, path, {
			oldPathBaseDir: BaseDirectory.AppData,
			newPathBaseDir: BaseDirectory.AppData,
		});
	},

	async getSpineAssets(folderPath) {
		const { rawPaths, ...assets } = await invoke<{
			skeletonFilename: string;
			atlasFilename: string;
			rawPaths: Record<string, string>;
		}>("get_spine_assets", { folderPath });

		const version = Date.now();
		const rawData = Object.fromEntries(
			Object.entries(rawPaths).map(([name, path]) => [
				name,
				`${convertFileSrc(path)}?v=${version}`,
			]),
		);

		return { ...assets, rawData };
	},

	getModBackgrounds: (folderPath) =>
		invoke("get_mod_backgrounds", { folderPath }),

	getDatingAudio: (hash) => audioUrl(invoke("get_dating_audio", { hash })),
	getCutsceneAudio: (hash) => audioUrl(invoke("get_cutscene_audio", { hash })),
	getGameBackground: (hash) => invoke("get_game_background", { hash }),
	hasGameBackgrounds: (hashes) => invoke("has_game_backgrounds", { hashes }),
	getGameBackgroundCacheSize: () => invoke("get_game_background_cache_size"),
	clearGameBackgroundCache: () => invoke("clear_game_background_cache"),
	missingAssets: (kind, hashes) => invoke("missing_assets", { kind, hashes }),
	onAssetDownload: (callback) =>
		listen<AssetDownloadEvent>("asset-download", ({ payload }) =>
			callback(payload),
		),

	onLaunch: async () => () => {},

	connectToManager: () => invoke("connect_to_bd2mm"),
	setModEnabledOnManager: (modName, enabled) =>
		invoke("enable_mod_on_bd2mm", { modName, enabled }),

	...createWebSupporter(() => invoke<string>("get_machine_id")),

	async onManagerEvent(callback) {
		const unlisten = await Promise.all([
			listen<{ mods: ManagerMod[] }>("bd2mm::state", ({ payload }) =>
				callback({ type: "state", mods: payload.mods }),
			),
			listen("bd2mm::disconnected", () => callback({ type: "disconnected" })),
		]);
		return () => unlisten.forEach((stop) => stop());
	},
} satisfies Platform;
