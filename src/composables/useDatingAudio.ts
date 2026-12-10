// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { computed, onScopeDispose, watch } from "vue";
import { useLogger } from "./useLogger";
import { useDownloadStore } from "../stores/downloads";
import type { DatingPoint, DatingAudio } from "../types/dating";
import { decodeAudio, downloadAudio } from "../utils/audioAssets";
import { useSoundOutput } from "./useSoundOutput";
import type { SoundChannel } from "./useSoundSettings";

export function useDatingAudio(owner: string) {
	const downloadStore = useDownloadStore();
	const { output, audible } = useSoundOutput(owner, "dating");
	const on = computed(() => audible("voices") || audible("effects"));
	let scene: DatingAudio | undefined;
	let context: AudioContext | null = null;
	let generation = 0;
	let request = 0;
	let warned = false;
	let preloadId = 0;
	const buffers = new Map<string, AudioBuffer>();
	const playing = new Set<AudioBufferSourceNode>();

	function channelOf(event: string): SoundChannel {
		return event.startsWith("event:/Voices/") ? "voices" : "effects";
	}

	function stop() {
		request++;
		for (const source of playing) source.stop();
		playing.clear();
	}

	function load(data: DatingAudio | undefined) {
		stop();
		generation++;
		preloadId++;
		downloadStore.clear(owner, "voice");
		scene = data;
		buffers.clear();
		warned = false;
		if (scene && on.value) void preload();
	}

	async function preload() {
		const current = ++preloadId;
		const hashes = [
			...new Set(
				Object.entries(scene?.events ?? {})
					.filter(([event]) => audible(channelOf(event)))
					.map(([, clip]) => clip.file),
			),
		];
		if (!hashes.length) return;

		void downloadStore.start(
			owner,
			"voice",
			hashes.filter((hash) => !buffers.has(hash)),
			preload,
		);

		let next = 0;

		async function worker() {
			while (next < hashes.length) {
				if (current !== preloadId || !on.value) return;
				const hash = hashes[next++];

				try {
					if (!buffers.has(hash)) {
						const encoded = await downloadStore.track(
							owner,
							hash,
							downloadAudio("dating", hash),
						);
						if (current !== preloadId || !on.value) return;

						context ??= new AudioContext();
						const buffer = await decodeAudio(context, encoded);
						if (current !== preloadId || !on.value) return;

						buffers.set(hash, buffer);
					}
				} catch (error) {
					if (current !== preloadId || !on.value) return;
					useLogger().logMessage(
						`Could not load dating audio ${hash}.ogg: ${String(error)}`,
						"error",
					);
				}
			}
		}

		await Promise.all(
			Array.from({ length: Math.min(4, hashes.length) }, worker),
		);
	}

	async function playEvents(
		events: (string | undefined)[],
		loops: boolean[] = [],
	) {
		if (!on.value || !scene || !context) return;
		const clips = events.flatMap((event, index) => {
			const clip = event ? scene?.events[event] : undefined;
			const buffer = clip ? buffers.get(clip.file) : undefined;
			return buffer
				? [
						{
							buffer,
							loop: loops[index] ?? false,
							channel: channelOf(event!),
						},
					]
				: [];
		});
		if (!clips.length) return;
		stop();
		const audioContext = context;
		const current = request;
		const loaded = generation;
		try {
			if (audioContext.state !== "running") await audioContext.resume();
			if (current !== request || loaded !== generation || !on.value)
				return;
			const startTime = audioContext.currentTime;
			for (const { buffer, loop, channel } of clips) {
				const source = audioContext.createBufferSource();
				source.buffer = buffer;
				source.loop = loop;
				source.connect(output(audioContext, channel));
				source.onended = () => {
					playing.delete(source);
					source.disconnect();
				};
				playing.add(source);
				source.start(startTime);
			}
		} catch (error) {
			if (!warned) console.warn("Could not play dating audio:", error);
			warned = true;
		}
	}

	function play(
		point: DatingPoint,
		action: "click" | "motion" | "loop" | "success" | "fail",
		index = 0,
	) {
		if (index < 0) return;
		const row = scene?.points[`${point.group}:${point.id}`];
		if (!row) return;
		const prefix =
			action === "click"
				? "sound"
				: action === "motion"
					? "soundMotion"
					: `longPress${action[0].toUpperCase()}${action.slice(1)}`;
		const sound = (kind: "Voice" | "FX") => {
			const names = row[`${prefix}${kind}Name`] as string[] | undefined;
			if (
				action !== "click" &&
				action !== "motion" &&
				row[`isLongPress${kind}AutoIndex`]
			)
				return names?.[0]
					? `${names[0]}_${String(index + 1).padStart(2, "0")}`
					: undefined;
			return names?.[index];
		};
		const voice = sound("Voice");
		const loops = ["Voice", "FX"].map((kind) => {
			const flags = row[
				`isLoopLongPressLoop${kind === "FX" ? "Fx" : kind}`
			] as number[] | undefined;
			return (
				action === "loop" &&
				flags?.[row[`isLongPress${kind}AutoIndex`] ? 0 : index] === 1
			);
		});
		void playEvents(
			[voice ? `event:/Voices/${voice}_KR` : undefined, sound("FX")],
			loops,
		);
	}

	watch(
		() => `${audible("voices")} ${audible("effects")}`,
		() => {
			if (on.value) void preload();
			else {
				stop();
				preloadId++;
				downloadStore.clear(owner, "voice");
			}
		},
	);
	onScopeDispose(() => {
		stop();
		generation++;
		preloadId++;
		void context?.close();
		buffers.clear();
	});
	function soundClips() {
		const clips: { event: string; buffer: AudioBuffer; channel: SoundChannel }[] = [];

		for (const [event, clip] of Object.entries(scene?.events ?? {})) {
			const buffer = buffers.get(clip.file);
			if (buffer) clips.push({ event, buffer, channel: channelOf(event) });
		}

		return clips;
	}

	return {
		load,
		play,
		stop,
		playEvents,
		soundClips,
	};
}
