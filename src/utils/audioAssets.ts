// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { platform } from "../backends";
import { useLogger } from "../composables/useLogger";

const downloads = new Map<string, Promise<string>>();

export function downloadAudio(kind: "dating" | "cutscene", hash: string) {
	const key = `${kind}:${hash}`;
	let request = downloads.get(key);
	if (!request) {
		const load =
			kind === "dating" ? platform.getDatingAudio : platform.getCutsceneAudio;
		const label = kind === "dating" ? "Dating" : "Cutscene";
		request = load(hash).then((result) => {
			for (const failure of result.failures) {
				useLogger().logMessage(`${label} audio loaded from GitHub instead`, "warning", {
					File: `${hash}.ogg`,
					Error: failure,
				});
			}
			return result.url;
		});
		downloads.set(key, request);
		request.finally(() => downloads.delete(key)).catch(() => {});
	}
	return request;
}

export async function decodeAudio(context: AudioContext, url: string) {
	const response = await fetch(url);
	return context.decodeAudioData(await response.arrayBuffer());
}
