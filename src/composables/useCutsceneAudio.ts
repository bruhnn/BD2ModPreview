import { useDownloadStore } from "../stores/downloads";
import { decodeAudio, downloadAudio } from "../utils/audioAssets";

export type CutsceneAudioCue = { start: number; file: string };

export function useCutsceneAudio(
	owner: string,
	warn: (message: string) => void,
) {
	const downloadStore = useDownloadStore();
	let context: AudioContext | undefined;
	let generation = 0;
	const buffers = new Map<string, AudioBuffer>();
	let clips: (CutsceneAudioCue & { buffer: AudioBuffer })[] = [];
	const sources = new Set<AudioBufferSourceNode>();
	let anchor: { time: number; clock: number } | undefined;

	async function load(cues: CutsceneAudioCue[] | undefined) {
		if (!Array.isArray(cues) || !cues.length) return;
		const current = ++generation;
		const valid = cues.filter(
			(cue) =>
				cue &&
				Number.isFinite(cue.start) &&
				cue.start >= 0 &&
				typeof cue.file === "string" &&
				/^[a-f0-9]{64}$/.test(cue.file),
		);
		const missing = [...new Set(valid.map((cue) => cue.file))].filter(
			(file) => !buffers.has(file),
		);
		if (!missing.length) return;
		try {
			context ??= new AudioContext();
			const audio = context;
			void downloadStore.start(
				owner,
				"cutsceneAudio",
				missing,
				() => void load(cues),
			);
			await Promise.all(
				missing.map(async (file) => {
					try {
						const buffer = await downloadStore.track(
							owner,
							file,
							downloadAudio("cutscene", file).then((encoded) => {
								if (generation === current) return decodeAudio(audio, encoded);
							}),
						);
						if (generation === current && buffer) buffers.set(file, buffer);
					} catch (error) {
						if (generation === current)
							warn(`Cutscene audio ${file}.ogg: ${error}`);
					}
				}),
			);
			if (generation !== current) return;
			const loaded = valid.flatMap((cue) => {
				const buffer = buffers.get(cue.file);
				return buffer ? [{ ...cue, buffer }] : [];
			});
			if (loaded.length !== clips.length) stop();
			clips = loaded;
		} catch (error) {
			if (generation === current)
				warn(`Could not load cutscene audio: ${error}`);
		}
	}

	function unlock() {
		if (context?.state === "suspended") void context.resume().catch(() => {});
	}

	function endTime(visualEnd: number) {
		return clips.reduce(
			(end, { start, buffer }) =>
				start < visualEnd ? Math.max(end, start + buffer.duration) : end,
			visualEnd,
		);
	}

	function play(time: number, visualEnd: number) {
		if (anchor || !clips.length || context?.state !== "running") return;
		const now = context.currentTime;
		anchor = { time, clock: now };
		for (const { start, buffer } of clips) {
			const offset = Math.max(0, time - start);
			if (start >= visualEnd || offset >= buffer.duration) continue;
			const source = context.createBufferSource();
			source.buffer = buffer;
			source.connect(context.destination);
			source.onended = () => {
				sources.delete(source);
				source.disconnect();
			};
			sources.add(source);
			source.start(now + Math.max(0, start - time), offset);
		}
	}

	function position(fallback: number) {
		return anchor && context
			? anchor.time + (context.currentTime - anchor.clock)
			: fallback;
	}

	function stop() {
		anchor = undefined;
		for (const source of sources) {
			source.onended = null;
			source.stop();
			source.disconnect();
		}
		sources.clear();
	}

	function dispose() {
		stop();
		generation++;
		downloadStore.clear(owner, "cutsceneAudio");
		buffers.clear();
		clips = [];
		void context?.close();
		context = undefined;
	}

	return {
		load,
		unlock,
		endTime,
		play,
		position,
		stop,
		dispose,
		get hasClips() {
			return clips.length > 0;
		},
		get playing() {
			return context?.state === "running" && sources.size > 0;
		},
	};
}
