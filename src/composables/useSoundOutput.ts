// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { onScopeDispose, watch } from "vue";
import { useUIStore } from "../stores/ui";
import { channels, useSoundSettings, type SoundChannel } from "./useSoundSettings";

export function useSoundOutput(owner: string, source?: "dating") {
	const ui = useUIStore();
	const settings = useSoundSettings();
	const outputs = new WeakMap<AudioContext, Map<SoundChannel, GainNode>>();
	const gains = new Set<{ gain: GainNode; channel: SoundChannel }>();

	function volume(channel: SoundChannel) {
		return settings.volume(channel, owner, source === "dating");
	}

	function audible(channel: SoundChannel) {
		return volume(channel) > 0;
	}

	function output(context: AudioContext, channel: SoundChannel) {
		let channels = outputs.get(context);
		if (!channels) outputs.set(context, (channels = new Map()));
		let gain = channels.get(channel);
		if (!gain) {
			gain = context.createGain();
			gain.gain.value = volume(channel);
			gain.connect(context.destination);
			channels.set(channel, gain);
			gains.add({ gain, channel });
		}
		return gain;
	}

	const stop = watch(
		() => channels.map(volume).join(),
		() => {
			for (const entry of gains) {
				const context = entry.gain.context as AudioContext;
				if (context.state === "closed") gains.delete(entry);
				else entry.gain.gain.setTargetAtTime(volume(entry.channel), context.currentTime, 0.015);
			}
		},
	);
	onScopeDispose(() => {
		stop();
		gains.clear();
		ui.previewSound.delete(owner);
	});

	return { output, audible };
}
