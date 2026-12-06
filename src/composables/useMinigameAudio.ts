// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { onScopeDispose, watch } from "vue";
import { useSoundOutput } from "./useSoundOutput";

export function useMinigameAudio(owner: string) {
	const { output, audible } = useSoundOutput(owner);
	const buffers = new Map<string, AudioBuffer>();
	const playing = new Set<AudioBufferSourceNode>();
	let context: AudioContext | null = null;
	let urls: string[] = [];
	let generation = 0;

	function stop() {
		generation++;
		for (const source of playing) source.stop();
		playing.clear();
	}

	async function load(sounds: string[]) {
		stop();
		urls = [...new Set(sounds)];
		buffers.clear();
		if (!audible("effects") || !urls.length) return;
		const current = generation;
		context ??= new AudioContext();
		const audioContext = context;
		for (const url of urls) {
			try {
				const response = await fetch(url);
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const buffer = await audioContext.decodeAudioData(
					await response.arrayBuffer(),
				);
				if (current !== generation) return;
				buffers.set(url, buffer);
			} catch (error) {
				if (current !== generation) return;
				console.warn("Could not load minigame sound:", url, error);
			}
		}
	}

	async function play(url: string | undefined) {
		const buffer = url ? buffers.get(url) : undefined;
		if (!audible("effects") || !context || !buffer) return;
		const current = generation;
		const audioContext = context;
		try {
			if (audioContext.state !== "running") await audioContext.resume();
			if (current !== generation || !audible("effects")) return;
			if (playing.size >= 10) {
				const oldest = playing.values().next().value!;
				oldest.stop();
				playing.delete(oldest);
			}
			const source = audioContext.createBufferSource();
			source.buffer = buffer;
			source.connect(output(audioContext, "effects"));
			source.onended = () => {
				playing.delete(source);
				source.disconnect();
			};
			playing.add(source);
			source.start();
		} catch (error) {
			console.warn("Could not play minigame sound:", error);
		}
	}

	watch(
		() => audible("effects"),
		() => {
			void load(urls);
		},
	);
	onScopeDispose(() => {
		stop();
		buffers.clear();
		void context?.close();
	});
	return { load, play };
}
