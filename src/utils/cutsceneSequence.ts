// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import type { CutsceneTrack } from "../composables/useGameCutscene"
import type { AnimationSequence, SequenceEntry, SoundClip } from "../types/spine"

type Clip = CutsceneTrack["clips"][number]

function round(value: number) {
	return Math.round(value * 10000) / 10000
}

// a cutscene can show the character more than once. A sequence drives a single skeleton, so the copy
// with the most animation is used
function mainNode(tracks: CutsceneTrack[]) {
	const time = new Map<number, number>()

	for (const track of tracks) {
		const total = track.clips.reduce((sum, clip) => sum + clip.duration, 0)
		time.set(track.node, (time.get(track.node) ?? 0) + total)
	}

	let best: number | null = null

	for (const [node, total] of time) {
		if (best === null || total > time.get(best)!) best = node
	}

	return best
}

function blendOf(track: CutsceneTrack, clip: Clip, previous: Clip | undefined) {
	const settings = clip.settings

	// a set duration also blends the first clip in from the default pose
	if (settings?.customDuration) {
		return settings.useBlendDuration
			? Math.max(clip.blendIn ?? 0, clip.easeIn ?? 0)
			: settings.mixDuration
	}

	if (!previous) return 0

	const mix = track.mixes.find(
		(entry) => entry.fromName === previous.name && entry.toName === clip.name,
	)

	return mix?.duration ?? track.defaultMix
}

function blendOutOf(track: CutsceneTrack, clip: Clip) {
	const end = clip.start + clip.duration
	const followed = track.clips.some(
		(other) => other !== clip && other.start <= end && other.start + other.duration > end,
	)

	if (followed || clip.settings?.dontEndWithClip) return 0

	return Math.max(0, clip.settings?.endMixOutDuration ?? 0)
}

function entryOf(track: CutsceneTrack, clip: Clip, previous: Clip | undefined) {
	const entry: SequenceEntry = {
		animation: clip.name,
		delay: round(clip.start),
		duration: round(clip.duration),
	}

	if (clip.loop) entry.loop = true
	if (round(clip.speed) !== 1) entry.speed = round(clip.speed)
	if (round(clip.clipIn * clip.speed)) entry.startFrom = round(clip.clipIn * clip.speed)

	const blendIn = round(blendOf(track, clip, previous))
	if (blendIn > 0) entry.blendIn = blendIn

	const blendOut = round(blendOutOf(track, clip))
	if (blendOut > 0) entry.blendOut = blendOut

	return entry
}

export function cutsceneSequence(
	name: string,
	tracks: CutsceneTrack[],
	sounds: SoundClip[],
): AnimationSequence | null {
	const node = mainNode(tracks)
	if (node === null) return null

	// higher tracks are applied over lower ones, like in the game
	const characterTracks = tracks
		.filter((track) => track.node === node)
		.sort((a, b) => a.trackIndex - b.trackIndex)

	const entries = characterTracks.flatMap((track) => {
		const clips = [...track.clips].sort((a, b) => a.start - b.start)

		return clips.map((clip, index) => entryOf(track, clip, clips[index - 1]))
	})

	const cutsceneSounds = sounds
		.filter((clip) => clip.source === "cutscene")
		.map((clip) => ({ sound: clip.id, delay: round(clip.cutsceneStart ?? 0) }))

	return { name, steps: [entries], sounds: [cutsceneSounds] }
}
