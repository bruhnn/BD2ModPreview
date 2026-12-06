// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { useUIStore } from "../stores/ui";

export const channels = ["voices", "effects", "cutscenes"] as const;
export type SoundChannel = (typeof channels)[number];

export type PreviewSound = {
	muted: boolean;
	levels: Partial<Record<SoundChannel, number>>;
	mutedChannels: Partial<Record<SoundChannel, boolean>>;
};

export function useSoundSettings() {
	const ui = useUIStore();

	function preview(id: string): PreviewSound | undefined {
		return ui.previewSound.get(id);
	}

	function editPreview(id: string) {
		if (!ui.previewSound.has(id))
			ui.previewSound.set(id, { muted: false, levels: {}, mutedChannels: {} });
		return ui.previewSound.get(id)!;
	}

	function level(channel: SoundChannel, id: string) {
		return preview(id)?.levels[channel] ?? 1;
	}

	function channelMuted(channel: SoundChannel, id: string) {
		return preview(id)?.mutedChannels[channel] ?? false;
	}

	function previewMuted(id: string) {
		return preview(id)?.muted ?? false;
	}

	function volume(channel: SoundChannel, id: string, dating = false) {
		const global = ui.soundVolume;
		const muted =
			global.muted ||
			(dating && global.mutedDating) ||
			(channel === "voices" && global.mutedDating) ||
			(channel === "cutscenes" && global.mutedCutscenes) ||
			previewMuted(id) ||
			channelMuted(channel, id);
		return muted ? 0 : global.main * level(channel, id);
	}

	function previewSilent(id: string, dating = false) {
		return channels.every((channel) => volume(channel, id, dating) === 0);
	}

	function setLevel(channel: SoundChannel, value: number, id: string) {
		const sound = editPreview(id);
		sound.levels[channel] = value;
		sound.mutedChannels[channel] = false;
	}

	function toggleChannel(channel: SoundChannel, id: string) {
		editPreview(id).mutedChannels[channel] = !channelMuted(channel, id);
	}

	function togglePreviewMute(id: string) {
		const sound = editPreview(id);
		sound.muted = !sound.muted;
	}

	return {
		level,
		channelMuted,
		previewMuted,
		previewSilent,
		volume,
		setLevel,
		toggleChannel,
		togglePreviewMute,
	};
}
