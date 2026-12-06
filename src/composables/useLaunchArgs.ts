// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { onUnmounted } from "vue";

import { platform, type LaunchArgs } from "../backends";
import { usePreviewerStore } from "../stores/previewer";
import { THEMES, useUIStore } from "../stores/ui";
import { basename } from "../utils/path";
import { errorText, useLogger } from "./useLogger";

export function useLaunchArgs() {
	const uiStore = useUIStore();
	const previewerStore = usePreviewerStore();
	const { logMessage } = useLogger();

	let unlisten: (() => void) | undefined;

	function applyLaunchArgs({ paths, theme, language }: LaunchArgs): void {
		try {
			if (theme && (THEMES as readonly string[]).includes(theme)) {
				uiStore.theme = theme;
			}

			if (language) {
				uiStore.language = language;
			}

			for (const path of paths) {
				previewerStore.openPreview(basename(path), { type: "folder", path });
			}
		} catch (error) {
			logMessage("Could not open what was passed to the app", "error", { Error: errorText(error) });
		}
	}

	async function initializeLaunchArgs(): Promise<void> {
		try {
			applyLaunchArgs(await platform.getLaunchArgs());
		} catch (error) {
			logMessage("Could not read the launch arguments", "error", { Error: errorText(error) });
		}

		unlisten = await platform.onLaunch(applyLaunchArgs).catch((error) => {
			logMessage("Could not listen for new launches", "error", { Error: errorText(error) });
			return undefined;
		});
	}

	onUnmounted(() => unlisten?.());

	return { initializeLaunchArgs };
}
