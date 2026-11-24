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
			return result.data;
		});
		downloads.set(key, request);
		request.finally(() => downloads.delete(key)).catch(() => {});
	}
	return request;
}

export function decodeAudio(context: AudioContext, encoded: string) {
	const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
	return context.decodeAudioData(bytes.buffer);
}
