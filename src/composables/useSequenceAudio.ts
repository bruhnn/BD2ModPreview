// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { onScopeDispose } from "vue"
import type { SoundClip } from "../types/spine"
import { useSoundOutput } from "./useSoundOutput"

export type SequenceCue = { clip: SoundClip; at: number }

// use the audio clock for sequence playback so animation and sound stay in sync
export function useSequenceAudio(owner: string) {
	const cutsceneOutput = useSoundOutput(owner)
	const datingOutput = useSoundOutput(owner, "dating")
	const playing = new Set<AudioBufferSourceNode>()
	let context: AudioContext | null = null
	let anchor: { time: number; clock: number } | null = null

	function outputFor(clip: SoundClip, audio: AudioContext) {
		if (clip.channel === "cutscenes")
			return cutsceneOutput.output(audio, "cutscenes")

		return datingOutput.output(audio, clip.channel)
	}

	function unlock() {
		context ??= new AudioContext()

		if (context.state !== "running") void context.resume().catch(() => {})

		return context
	}

	function start(audio: AudioContext, clip: SoundClip, when: number, offset: number) {
		const source = audio.createBufferSource()
		source.buffer = clip.buffer
		source.connect(outputFor(clip, audio))
		source.onended = () => {
			playing.delete(source)
			source.disconnect()
		}

		playing.add(source)
		source.start(when, offset)
	}

	function playTimeline(cues: SequenceCue[], time: number) {
		const audio = unlock()
		if (anchor || audio.state !== "running") return

		const now = audio.currentTime
		anchor = { time, clock: now }

		for (const { clip, at } of cues) {
			const offset = Math.max(0, time - at)
			if (offset >= clip.buffer.duration) continue

			start(audio, clip, now + Math.max(0, at - time), offset)
		}
	}

	function position(fallback: number) {
		if (!anchor || !context) return fallback

		return anchor.time + (context.currentTime - anchor.clock)
	}

	function play(clip: SoundClip) {
		const audio = unlock()
		start(audio, clip, audio.currentTime, 0)
	}

	function stop() {
		anchor = null

		for (const source of playing) {
			source.onended = null
			source.stop()
			source.disconnect()
		}

		playing.clear()
	}

	onScopeDispose(() => {
		stop()
		void context?.close()
		context = null
	})

	return {
		unlock,
		play,
		playTimeline,
		position,
		stop,
		get scheduled() {
			return anchor !== null
		},
	}
}
