// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import {
	describeLoadError,
	fileName,
	loadIssue,
	type LoadFailure,
	type LoadIssue,
} from "./previewErrors"
import { computed, onUnmounted, ref, Ref, watch } from "vue"
import { useI18n } from "vue-i18n"
import { platform } from "../backends"
import { GAME_CUTSCENE, usePreviewerStore, type PreviewControl } from "../stores/previewer"
import { useHistory } from "./useHistory"
import { errorText, useLogger, type LogDetails } from "./useLogger"
import { useGameCutscene } from "./useGameCutscene"
import { useGameBackgroundStore } from "../stores/gameBackgrounds"
import { useDownloadStore } from "../stores/downloads"
import { useMinigameInteractions } from "./useMinigameInteractions"
import { useDatingInteractions } from "./useDatingInteractions"
import { useSequenceAudio } from "./useSequenceAudio"
import { findAltVersions, setAltVersion } from "../utils/altVersions"
import { refreshAssets } from "../utils/refreshAssets"
import { fixSkeletonUrl, type SkeletonJsonFix } from "../utils/skeletonJson"
import { cutsceneSequence } from "../utils/cutsceneSequence"
import type {
	SpineAssetsData,
	SpinePlayer,
	AnimationSequence,
	SequenceEntry,
	SoundClip,
	LoadStep,
	LoadStepState,
	ScreenshotInfo,
	ScreenshotOptions,
} from "../types/spine"
import {
	createSpinePlayer,
	detectSpineVersion,
	measureAnimationBounds,
	runtimeForVersion,
	spineRuntime,
	updateWorldTransform,
} from "../utils/spineRuntime"

type Camera = { x: number, y: number, zoom: number }

export function usePreview(
	id: string,
	playerContainer: Ref<HTMLElement | null>,
) {
	const { t, te } = useI18n()
	const { logMessage } = useLogger()
	const { addToHistory } = useHistory()

	const previewerStore = usePreviewerStore()
	const gameBackgrounds = useGameBackgroundStore()
	const downloadStore = useDownloadStore()

	const cutscene = useGameCutscene(
		id,
		() => settings.value?.background.type === "game",
	)
	const minigame = useMinigameInteractions(id)

	const datingInteraction = useDatingInteractions(
		(animation) => {
			if (!settings.value) return
			settings.value.followGlobalAnimation = false
			settings.value.currentAnimation = animation
		},
		(player) => {
			if (!preview.value) return

			preview.value.allAnimations = player.skeleton.data.animations.map(
				(animation: any) => animation.name,
			)

			layers.value = player.skeleton.data.slots.map((slot: any) => slot.name)
			skins.value = player.skeleton.data.skins.map((skin: any) => skin.name)
			skin.value = player.skeleton.data.defaultSkin?.name ?? ""
			loadAltVersions(player)
			hiddenLayers.value = []
			highlightedLayer.value = ""
			hiddenAttachments.clear()
		},
		(message, details) =>
			logMessage(message, "error", { Preview: title.value, ...details }),
		id,
	)

	const preview = computed(() => previewerStore.getPreview(id))
	const title = computed(() => preview.value?.title ?? "")
	const source = computed(() => preview.value?.source ?? null)
	const settings = computed(() => preview.value?.settings ?? null)
	const isLoading = computed(() => preview.value?.isLoading ?? false)

	const loadSteps = ref<LoadStep[]>([])
	const error = ref("")
	const errorInfo = ref<LoadIssue | null>(null)
	const skeletonFix = ref<SkeletonJsonFix | null>(null)
	const retryCount = ref(0)
	let loadResults: LoadFailure[] = []
	let loadId = 0

	let spine: any = spineRuntime()
	let spinePlayer: SpinePlayer | null = null
	let frameRequest: ((frame: HTMLCanvasElement) => void) | null = null

	const defaultAnimation = ref<string | null>(null)
	const activeSequence = ref<AnimationSequence | null>(null)
	const sequenceSounds = new Set<string>()
	let sequenceSoundPosition = 0
	const sequenceAudio = useSequenceAudio(id)
	const playbackTime = ref(0)
	const duration = ref(0)

	const skins = ref<string[]>([])
	const skin = ref("")
	const altVersions = ref<number[]>([])
	const altVersion = ref(3)
	const layers = ref<string[]>([])
	const highlightedLayer = ref("")
	const hiddenLayers = ref<string[]>([])
	const hiddenAttachments = new Map<any, any>()

	let camera: Camera | null = null
	let initialCamera: Camera | null = null
	let previousCamera: Camera | null = null
	let captureCamera: Camera | null = null
	let defaultZoom = 1
	let cameraListeners: AbortController | null = null

	watch(
		() => cutscene.backgroundInfo.value,
		(info) => {
			if (preview.value) preview.value.gameBackground = info
		},
	)

	const currentAnimation = computed(
		() => preview.value?.settings.currentAnimation ?? null,
	)

	const allAnimations = computed(() => preview.value?.allAnimations ?? [])
	const globalAnimation = computed(() =>
		allAnimations.value.includes(previewerStore.globalAnimation)
			? previewerStore.globalAnimation
			: (defaultAnimation.value ?? allAnimations.value[0]),
	)

	const globalCutscene = computed(
		() =>
			cutscene.available.value &&
			previewerStore.globalAnimation === GAME_CUTSCENE,
	)

	const paused = computed({
		get: () => settings.value?.paused ?? false,
		set: (value: boolean) => runControl({ type: "pause", value }),
	})

	const animationSelection = computed({
		get: () =>
			settings.value?.followGlobalAnimation
				? ""
				: (currentAnimation.value ?? ""),
		set: (value: string) => runControl({ type: "animation", value }),
	})

	const loopAnimation = computed({
		get: () => settings.value?.loopAnimation ?? true,
		set: (value: boolean) => runControl({ type: "loop", value }),
	})

	function runControl(control: PreviewControl) {
		applyControl(control)
		previewerStore.broadcastControl(id, control)
	}

	function applyControl(control: PreviewControl) {
		if (!spinePlayer || !settings.value) return

		switch (control.type) {
			case "pause":
				settings.value.paused = control.value
				break
			case "loop":
				settings.value.loopAnimation = control.value
				break
			case "animation": {
				if (datingInteraction.enabled.value || minigame.enabled.value) return
				if (!control.value && globalCutscene.value) {
					settings.value.followGlobalAnimation = true
					return
				}
				const animation = control.value || globalAnimation.value
				if (!allAnimations.value.includes(animation)) return
				stopGameCutscene()
				stopSequence()
				const same = settings.value.currentAnimation === animation
				settings.value.followGlobalAnimation = control.value === ""
				settings.value.currentAnimation = animation
				if (same) restartWithSound()
				else restart()
				break
			}
			case "seek":
				seekTo(control.time)
				break
			case "restart":
				restartWithSound()
				break
			case "fit":
				fitCharacter()
				break
			case "center":
				centerCharacter()
				break
			case "resetCamera":
				resetCamera()
				break
			case "cutscene":
				if (!cutscene.available.value) return
				settings.value.followGlobalAnimation = false
				playGameCutscene()
				break
			case "stopSequence":
				stopSequence()
				break
			case "sequence":
				if (
					control.sequence.steps.every((step) =>
						step.every((entry) =>
							allAnimations.value.includes(entry.animation),
						),
					)
				)
					playSequence(control.sequence)
				break
		}
	}

	const sequenceKey = computed(() => {
		const value = source.value

		if (!value) return ""

		return value.type === "folder"
			? "folder:" +
					value.path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
			: "url:" + JSON.stringify([value.skeletonUrl, value.atlasUrl])
	})

	const sequences = computed(
		() => previewerStore.savedSequences[sequenceKey.value] ?? [],
	)

	// World units per pixel. Without the game background the whole 1600-unit square is shown. With it, the
	// game's own framing is used: its canvas scaler is "Expand" with a 1600x720 landscape reference, so the
	// canvas is at least 1600 wide and 720 tall, which is why 16:9 backgrounds fill the frame in the game.
	function gameCutsceneZoom(player: SpinePlayer) {
		const width = player.canvas.clientWidth
		const height = player.canvas.clientHeight

		if (settings.value?.background.type === "game")
			return Math.max(1600 / width, 720 / height)

		return 1600 / Math.min(width, height)
	}

	function playGameCutscene() {
		if (!spinePlayer || !settings.value || !cutscene.available.value) return
		stopSequence()
		datingInteraction.enabled.value = false
		datingInteraction.playAnimationSound(null)
		minigame.enabled.value = false
		if (!cutscene.active.value) previousCamera = camera ? { ...camera } : null
		camera = { x: 0, y: 0, zoom: gameCutsceneZoom(spinePlayer) }
		cutscene.start()
		playbackTime.value = 0
		duration.value = cutscene.duration
		settings.value!.paused = false
		offerGameBackground()
	}

	const gameImage = ref({ hash: "", uri: "" })
	const loadingGameImage = ref("")

	async function selectGameBackgroundImage(hash: string) {
		if (!settings.value || loadingGameImage.value) return
		loadingGameImage.value = hash

		try {
			void downloadStore.start(id, "background", [hash], () =>
				selectGameBackgroundImage(hash),
			)
			const uri = await downloadStore.track(id, hash, gameBackgrounds.load(hash))

			if (!settings.value) return
			gameImage.value = { hash, uri }
			settings.value.background = { type: "image", path: uri }
		} catch (error) {
			logMessage("Could not load the game background", "warning", {
				Preview: title.value,
				Image: hash,
				Error: errorText(error),
			})
		} finally {
			loadingGameImage.value = ""
		}
	}

	function isGameBackgroundImageSelected(hash: string) {
		const background = settings.value?.background

		return (
			background?.type === "image" &&
			gameImage.value.hash === hash &&
			background.path === gameImage.value.uri
		)
	}

	function offerGameBackground() {
		const info = cutscene.backgroundInfo.value

		if (!info || settings.value?.background.type !== "theme") return

		gameBackgrounds.offer(
			`${id}:${cutscene.cutsceneId.value}`,
			cutscene.backgroundImages.value.map((image) => image.hash),
			info.bytes,
			() => {
				if (settings.value?.background.type === "theme")
					settings.value.background = { type: "game" }
			},
		)
	}

	watch(
		() => settings.value?.background.type === "game",
		() => {
			if (cutscene.active.value && camera && spinePlayer)
				camera = { x: 0, y: 0, zoom: gameCutsceneZoom(spinePlayer) }
		},
	)

	function stopGameCutscene() {
		if (!cutscene.active.value) return
		cutscene.stop()
		camera = previousCamera
		previousCamera = null
	}

	function playSequence(sequence: AnimationSequence) {
		if (!spinePlayer || !settings.value) return
		datingInteraction.enabled.value = false
		datingInteraction.playAnimationSound(null)
		minigame.enabled.value = false
		stopGameCutscene()
		activeSequence.value = sequence
		settings.value.followGlobalAnimation = false
		spinePlayer.animationState.clearTracks()
		playbackTime.value = 0
		resetSequenceSounds()
		sequenceAudio.unlock()
		applySequence(0, true)
		settings.value!.paused = false
		spinePlayer.play()
	}

	function stopSequence() {
		if (!activeSequence.value) return
		activeSequence.value = null
		datingInteraction.stopSound()
		sequenceAudio.stop()

		if (currentAnimation.value) setPreviewAnimation(currentAnimation.value)
	}

	function entrySpeed(entry: SequenceEntry) {
		return entry.speed && entry.speed > 0 ? entry.speed : 1
	}

	function animationTimeOf(entry: SequenceEntry, elapsed: number) {
		return (entry.startFrom ?? 0) + elapsed * entrySpeed(entry)
	}

	function entryLength(entry: SequenceEntry, animation: any) {
		const length = animation?.duration ?? 0
		const remaining = (total: number) =>
			Math.max(0, total - (entry.startFrom ?? 0)) / entrySpeed(entry)

		if (entry.times) return remaining(entry.times * length)

		return entry.duration ?? remaining(length)
	}

	function animationLength(name: string) {
		return spinePlayer?.skeleton.data.findAnimation(name)?.duration ?? 0
	}

	function resetSequenceSounds() {
		sequenceSounds.clear()
		sequenceSoundPosition = 0
		stopPickedSounds()
	}

	function stopPickedSounds() {
		sequenceAudio.stop()
	}

	function soundClips() {
		const clips: SoundClip[] = []

		cutscene.soundClips().forEach((clip, index) => {
			clips.push({
				id: "cutscene:" + clip.file,
				source: "cutscene",
				name: String(index + 1),
				buffer: clip.buffer,
				channel: "cutscenes",
				cutsceneStart: clip.start,
			})
		})

		for (const clip of datingInteraction.soundClips()) {
			clips.push({
				id: "dating:" + clip.event,
				source: "dating",
				name: clip.event,
				buffer: clip.buffer,
				channel: clip.channel === "voices" ? "voices" : "effects",
			})
		}

		return clips.filter(
			(clip, index) => clips.findIndex((other) => other.id === clip.id) === index,
		)
	}

	function sequenceFromCutscene(name: string) {
		const sequence = cutsceneSequence(name, cutscene.characterTracks(), soundClips())

		if (!sequence?.steps[0]?.length) return null

		const known = sequence.steps[0].every((entry) =>
			allAnimations.value.includes(entry.animation),
		)

		return known ? sequence : null
	}

	function previewSound(id: string) {
		const clip = soundClips().find((entry) => entry.id === id)

		sequenceAudio.stop()
		if (clip) sequenceAudio.play(clip)
	}

	function sequenceStepSounds(sequence: AnimationSequence, index: number) {
		return sequence.sounds?.[index] ?? []
	}

	function sequenceCues(
		sequence: AnimationSequence,
		starts: number[],
		clips: Map<string, SoundClip>,
	) {
		return starts.flatMap((start, index) =>
			sequenceStepSounds(sequence, index).flatMap((entry) => {
				const clip = clips.get(entry.sound)

				return clip ? [{ clip, at: start + entry.delay }] : []
			}),
		)
	}

	// seeking marks current cues as played so resuming skips sounds partway through a clip
	function playSequenceSounds(
		steps: { entry: SequenceEntry; animation: any }[][],
		index: number,
		elapsed: number,
		position: number,
		play: boolean,
	) {
		if (position < sequenceSoundPosition) sequenceSounds.clear()
		sequenceSoundPosition = position

		steps[index]?.forEach(({ entry, animation }, entryIndex) => {
			const time = elapsed - entry.delay

			if (!animation || time < 0 || time >= entryLength(entry, animation)) return

			const repeats = entry.loop || entry.times
			const pass =
				repeats && animation.duration > 0
					? Math.floor(animationTimeOf(entry, time) / animation.duration)
					: 0
			const key = `${index}:${entryIndex}:${pass}`

			if (sequenceSounds.has(key)) return
			sequenceSounds.add(key)

			if (
				play &&
				!entry.muted &&
				datingInteraction.hasAnimationSound(entry.animation)
			)
				datingInteraction.playAnimationSound(entry.animation)
		})
	}

	// like the game's mixer, an animation keeps playing while the one after it blends in or while it blends out
	function keepsPlaying(
		entries: { entry: SequenceEntry; animation: any }[],
		entryIndex: number,
		elapsed: number,
		stepTime: number,
	) {
		const { entry, animation } = entries[entryIndex]
		const end = entry.delay + entryLength(entry, animation)

		if (entry.blendOut && elapsed < entryLength(entry, animation) + entry.blendOut)
			return true

		return entries.some(
			(other, index) =>
				index > entryIndex &&
				!!other.entry.blendIn &&
				Math.abs(other.entry.delay - end) < 0.001 &&
				stepTime - other.entry.delay < other.entry.blendIn,
		)
	}

	function entryWeight(entry: SequenceEntry, elapsed: number, length: number) {
		let weight = 1

		if (entry.blendIn) weight = Math.min(weight, elapsed / entry.blendIn)
		if (entry.blendOut && elapsed > length)
			weight = Math.min(weight, 1 - (elapsed - length) / entry.blendOut)

		return Math.max(0, Math.min(1, weight))
	}

	function applySequenceEntry(
		entries: { entry: SequenceEntry; animation: any }[],
		entryIndex: number,
		elapsed: number,
		stepTime: number,
	) {
		const { entry, animation } = entries[entryIndex]
		const length = entryLength(entry, animation)
		const weight = entryWeight(entry, elapsed, length)

		if (weight <= 0) return

		const playing = keepsPlaying(entries, entryIndex, elapsed, stepTime)
			? elapsed
			: Math.min(elapsed, length)
		const repeats = !!entry.loop || !!entry.times
		const time = animationTimeOf(entry, playing)

		// attachments and draw order switch at half weight
		const direction =
			weight >= 0.5 ? spine.MixDirection.mixIn : spine.MixDirection.mixOut

		animation.apply(
			spinePlayer!.skeleton,
			-1,
			repeats ? time : Math.min(time, animation.duration),
			repeats,
			null,
			weight,
			spine.MixBlend.replace,
			direction,
		)
	}

	function applySequence(time: number, playing = false) {
		if (!spinePlayer || !activeSequence.value) return

		const skeleton = spinePlayer.skeleton

		const steps = activeSequence.value.steps.map((step) =>
			step.map((entry) => ({
				entry,
				animation: skeleton.data.findAnimation(entry.animation),
			})),
		)

		const sequence = activeSequence.value
		const hasSounds = !!sequence.sounds?.some((step) => step.length)
		const clips = new Map(
			hasSounds ? soundClips().map((clip) => [clip.id, clip]) : [],
		)

		const lengths = steps.map((step, index) => {
			const animationEnds = step.map(
				({ entry, animation }) => entry.delay + entryLength(entry, animation),
			)
			const soundEnds = sequenceStepSounds(sequence, index).map(
				(entry) => entry.delay + (clips.get(entry.sound)?.buffer.duration ?? 0),
			)

			return Math.max(0, ...animationEnds, ...soundEnds)
		})

		duration.value = lengths.reduce((total, length) => total + length, 0)

		const position =
			playing && settings.value?.loopAnimation && duration.value > 0
				? time % duration.value
				: Math.min(time, duration.value)
		playbackTime.value = position

		let start = 0
		let index = 0

		while (index < steps.length - 1 && position >= start + lengths[index]) {
			start += lengths[index++]
		}

		if (position < sequenceSoundPosition) stopPickedSounds()

		playSequenceSounds(steps, index, position - start, position, playing)

		if (playing && hasSounds && !sequenceAudio.scheduled) {
			const starts = lengths.map((_, step) =>
				lengths.slice(0, step).reduce((total, length) => total + length, 0),
			)

			sequenceAudio.playTimeline(sequenceCues(sequence, starts, clips), position)
		}

		skeleton.setToSetupPose()

		const stepEntries = steps[index] ?? []

		stepEntries.forEach(({ entry, animation }, entryIndex) => {
			const elapsed = position - start - entry.delay
			if (!animation || elapsed < 0) return

			applySequenceEntry(stepEntries, entryIndex, elapsed, position - start)
		})

		updateWorldTransform(spine, skeleton)
	}

	function characterBounds(
		offset: any,
		size: any,
		trim = true,
		hidden: string[] = [],
	) {
		const rects: number[][] = []

		for (const slot of spinePlayer!.skeleton.drawOrder) {
			if (hidden.includes(slot.data.name)) continue

			const attachment = slot.attachment
			const vertices: number[] = []

			if (attachment instanceof spine.RegionAttachment)
				attachment.computeWorldVertices(slot, vertices, 0, 2)
			else if (attachment instanceof spine.MeshAttachment)
				attachment.computeWorldVertices(
					slot,
					0,
					attachment.worldVerticesLength,
					vertices,
					0,
					2,
				)
			else continue

			const xs = vertices.filter((_, i) => i % 2 === 0)
			const ys = vertices.filter((_, i) => i % 2 === 1)

			rects.push([
				Math.min(...xs),
				Math.min(...ys),
				Math.max(...xs),
				Math.max(...ys),
			])
		}

		const extent = ([x0, y0, x1, y1]: number[]) => Math.max(x1 - x0, y1 - y0)

		const median = rects.map(extent).sort((a, b) => a - b)[
			Math.floor(rects.length / 2)
		]

		const kept = trim
			? rects.filter((rect) => extent(rect) <= median * 20)
			: rects
		const left = Math.min(...kept.map((r) => r[0]))
		const bottom = Math.min(...kept.map((r) => r[1]))

		offset.set(left, bottom)

		size.set(
			Math.max(...kept.map((r) => r[2])) - left,
			Math.max(...kept.map((r) => r[3])) - bottom,
		)
	}

	function fitCharacter() {
		if (!spinePlayer) return

		const offset = new spine.Vector2()
		const size = new spine.Vector2()

		characterBounds(offset, size)

		const canvas = spinePlayer.canvas

		if (
			!canvas.clientWidth ||
			!canvas.clientHeight ||
			![offset.x, offset.y, size.x, size.y].every(Number.isFinite) ||
			size.x <= 0 ||
			size.y <= 0
		)
			return
		defaultZoom =
			Math.max(size.x / canvas.clientWidth, size.y / canvas.clientHeight) * 1.2

		camera = {
			x: offset.x + size.x / 2,
			y: offset.y + size.y / 2,
			zoom: defaultZoom,
		}

		if (!initialCamera) initialCamera = { ...camera }
	}

	function centerCharacter() {
		if (!spinePlayer || !camera) return

		const offset = new spine.Vector2()
		const size = new spine.Vector2()

		characterBounds(offset, size)
		const x = offset.x + size.x / 2
		const y = offset.y + size.y / 2
		if (!Number.isFinite(x) || !Number.isFinite(y)) return
		camera.x = x
		camera.y = y
	}

	function resetCamera() {
		if (initialCamera) {
			camera = { ...initialCamera }
			defaultZoom = initialCamera.zoom
		}
	}

	function setupCamera(player: SpinePlayer) {
		fitCharacter()

		const canvas = player.canvas

		cameraListeners = new AbortController()

		const { signal } = cameraListeners
		let drag: { id: number, x: number, y: number } | null = null

		canvas.style.touchAction = "none"
		window.addEventListener("blur", () => minigame.cancel(), { signal })

		canvas.addEventListener(
			"pointerdown",
			(event) => {
				if (event.button !== 0 && event.button !== 1) return

				if (
					!activeSequence.value &&
					(minigame.pointerDown(event) || datingInteraction.pointerDown(event))
				) {
					settings.value!.paused = false
					player.play()

					return
				}

				event.preventDefault()
				canvas.setPointerCapture(event.pointerId)

				drag = {
					id: event.pointerId,
					x: event.clientX,
					y: event.clientY,
				}
			},
			{ signal },
		)

		canvas.addEventListener("pointerleave", datingInteraction.pointerLeave, {
			signal,
		})

		canvas.addEventListener(
			"pointermove",
			(event) => {
				if (minigame.pointerMove(event) || datingInteraction.pointerMove(event))
					return
				if (!camera || !drag || drag.id !== event.pointerId) return

				const dx = event.clientX - drag.x
				const dy = event.clientY - drag.y

				camera.x -= dx * camera.zoom
				camera.y += dy * camera.zoom
				drag.x = event.clientX
				drag.y = event.clientY

				const width = canvas.clientWidth
				const height = canvas.clientHeight

				if (width && height)
					previewerStore.broadcastCameraChange(id, {
						zoomRatio: 1,
						dx: dx / width,
						dy: dy / height,
						anchorX: 0,
						anchorY: 0,
					})
			},
			{ signal },
		)

		canvas.addEventListener(
			"pointerup",
			(event) => {
				if (minigame.pointerUp(event) || datingInteraction.pointerUp(event))
					return
				if (drag?.id !== event.pointerId) return
				canvas.releasePointerCapture(event.pointerId)
				drag = null
			},
			{ signal },
		)

		canvas.addEventListener(
			"lostpointercapture",
			(event) => {
				datingInteraction.releaseMarker(event)
				minigame.cancel(event.pointerId)
				drag = null
				datingInteraction.cancelHold()
				datingInteraction.cancelDrag()
			},
			{ signal },
		)

		canvas.addEventListener(
			"pointercancel",
			(event) => {
				datingInteraction.releaseMarker(event)
				minigame.cancel(event.pointerId)
				drag = null
				datingInteraction.cancelHold()
				datingInteraction.cancelDrag()
			},
			{ signal },
		)

		canvas.addEventListener(
			"wheel",
			(event) => {
				if (!camera) return
				event.preventDefault()

				const rect = canvas.getBoundingClientRect()
				const x = event.clientX - rect.left - rect.width / 2
				const y = rect.height / 2 - (event.clientY - rect.top)
				const delta =
					event.deltaY *
					(event.deltaMode === 1
						? 16
						: event.deltaMode === 2
							? rect.height
							: 1)

				const zoom = Math.min(
					defaultZoom * 100,
					Math.max(defaultZoom * 0.001, camera.zoom * Math.exp(delta * 0.001)),
				)

				const oldZoom = camera.zoom

				camera.x += x * (oldZoom - zoom)
				camera.y += y * (oldZoom - zoom)
				camera.zoom = zoom

				if (rect.width && rect.height && oldZoom > 0 && zoom !== oldZoom) {
					previewerStore.broadcastCameraChange(id, {
						zoomRatio: zoom / oldZoom,
						dx: 0,
						dy: 0,
						anchorX: x / rect.width,
						anchorY: y / rect.height,
					})
				}
			},
			{ signal, passive: false },
		)

		canvas.addEventListener(
			"dblclick",
			() => {
				if (!datingInteraction.enabled.value && !minigame.enabled.value)
					runControl({ type: "fit" })
			},
			{ signal },
		)
	}

	function applyPose() {
		if (!spinePlayer) return
		spinePlayer.skeleton.setToSetupPose()
		spinePlayer.animationState.apply(spinePlayer.skeleton)
		updateWorldTransform(spine, spinePlayer.skeleton)
	}

	function loadAltVersions(player: SpinePlayer) {
		const data = player.skeleton.data

		altVersions.value = findAltVersions(data)

		if (altVersions.value.length && !altVersions.value.includes(altVersion.value))
			altVersion.value = altVersions.value[0]

		setAltVersion(data, altVersion.value)
		cutscene.setAltVersion(altVersion.value)
	}

	function setPreviewAnimation(name: string) {
		if (!spinePlayer) return
		const { skeleton, config } = spinePlayer
		const bounds = measureAnimationBounds(
			spine,
			skeleton,
			skeleton.data.findAnimation(name),
		)
		if (bounds) Object.assign(config.viewport, bounds)
		spinePlayer.setAnimation(name, settings.value?.loopAnimation ?? true)
		applyPose()
		datingInteraction.playAnimationSound(name)
	}

	function restartWithSound() {
		restart()
		if (spinePlayer && !cutscene.active.value && !activeSequence.value)
			datingInteraction.playAnimationSound(
				spinePlayer.animationState.getCurrent(0)?.animation.name,
			)
	}

	function restart() {
		if (!spinePlayer) return

		if (datingInteraction.enabled.value) {
			datingInteraction.restart()
			playbackTime.value = 0

			return
		}

		datingInteraction.reset()

		if (minigame.enabled.value) {
			minigame.reset()

			return
		}

		if (cutscene.active.value) {
			cutscene.seek(0)
			playbackTime.value = 0

			return
		}

		if (activeSequence.value) {
			resetSequenceSounds()
			applySequence(0, !paused.value)

			return
		}

		for (const track of spinePlayer.animationState.tracks) {
			if (!track) continue
			track.trackTime = 0
			track.trackLast = -1
			track.nextTrackLast = -1
			track.animationLast = -1
			track.nextAnimationLast = -1
			track.mixingFrom = null
		}

		applyPose()
		playbackTime.value = 0
	}

	function seekTo(value: number) {
		if (!spinePlayer || !duration.value || minigame.enabled.value) return
		datingInteraction.reset()
		settings.value!.paused = true
		spinePlayer.pause()

		const time = Math.max(0, Math.min(value, duration.value))

		if (cutscene.active.value) {
			cutscene.seek(time)
			playbackTime.value = time

			return
		}

		if (activeSequence.value) {
			resetSequenceSounds()
			applySequence(time)

			return
		}

		for (const track of spinePlayer.animationState.tracks) {
			if (!track) continue
			track.trackTime = time
			track.trackLast = time
			track.nextTrackLast = time
			track.mixingFrom = null
		}

		applyPose()
		playbackTime.value = time
	}

	function onPlayerUpdate(player: SpinePlayer, delta: number) {
		if (!camera) fitCharacter()
		if (activeSequence.value && delta > 0)
			applySequence(sequenceAudio.position(playbackTime.value + delta), true)

		if (captureCamera) {
			const rendererCamera = player.sceneRenderer.camera

			rendererCamera.position.x = captureCamera.x
			rendererCamera.position.y = captureCamera.y
			rendererCamera.zoom = captureCamera.zoom
			rendererCamera.update()
		} else if (camera) {
			const rendererCamera = player.sceneRenderer.camera

			rendererCamera.position.x = camera.x
			rendererCamera.position.y = camera.y

			// fit the view
			rendererCamera.zoom =
				camera.zoom *
				Math.max(
					player.canvas.clientWidth / player.canvas.width,
					player.canvas.clientHeight / player.canvas.height,
				)
			rendererCamera.update()
		}

		for (const slot of player.skeleton.slots) {
			if (hiddenLayers.value.includes(slot.data.name)) {
				hiddenAttachments.set(slot, slot.attachment)
				slot.attachment = null
			}
		}

		if (cutscene.active.value) {
			playbackTime.value = cutscene.update(
				delta,
				settings.value?.loopAnimation ?? true,
			)

			duration.value = cutscene.duration
		} else if (!activeSequence.value) {
			const track = player.animationState.getCurrent(0)

			duration.value = track?.animation.duration ?? 0
			playbackTime.value = track?.getAnimationTime() ?? 0
		}
	}

	function sourceDetails(): LogDetails {
		const value = source.value
		return {
			Preview: title.value,
			Folder: value?.type === "folder" ? value.path : null,
			Skeleton: value?.type === "url" ? value.skeletonUrl : null,
		}
	}

	function showError(reason: unknown, request: number, recorded = false) {
		if (request !== loadId) return

		const origin = source.value?.type === "folder" ? "folder" : "online"

		if (!recorded) loadResults.push(...describeLoadError(reason, origin))
		errorInfo.value = loadIssue(origin, loadResults)

		logMessage("Preview failed to load", "error", {
			...sourceDetails(),
			Cause: errorInfo.value.cause,
			File: errorInfo.value.file,
			Tried: loadResults.map(
				(result) => `${result.source} ${result.cause}${result.code ? ` (${result.code})` : ""}`,
			),
			Error: errorText(reason),
		})

		const detail = reason as { type?: string, message?: unknown }

		error.value =
			detail?.type && te("errors." + detail.type + ".message")
				? t("errors." + detail.type + ".message")
				: reason instanceof Error
					? reason.message
					: typeof reason === "string"
						? reason
						: t("preview.loadFailed")
		if (preview.value) preview.value.isLoading = false
	}

	async function loadSpineFromFolder(path: string, request: number) {
		const assets = await platform.getSpineAssets(path)

		if (request !== loadId) return
		if (!assets.skeletonFilename || !assets.atlasFilename)
			throw new Error(t("preview.missingAssets"))

		const firstPart = Object.keys(assets.rawData ?? {})
			.sort()
			.find((name) => /^illust_dating\d+_1\.(skel|json)$/i.test(name))

		if (
			firstPart &&
			assets.rawData?.[firstPart.replace(/\.(skel|json)$/i, ".atlas")]
		) {
			assets.skeletonFilename = firstPart
			assets.atlasFilename = firstPart.replace(/\.(skel|json)$/i, ".atlas")
		}

		const skeletonData = assets.rawData?.[assets.skeletonFilename]
		if (skeletonData && /\.json$/i.test(assets.skeletonFilename)) {
			const file = fileName(assets.skeletonFilename)
			const { url, fix } = await fixSkeletonUrl(skeletonData, file)
			if (request !== loadId) return
			assets.rawData![assets.skeletonFilename] = url
			if (fix) {
				skeletonFix.value = fix
				logMessage("Skeleton JSON had errors and was fixed automatically", "warning", {
					File: file,
					"Syntax error": fix.syntaxError,
					Line: fix.syntaxLine,
					Column: fix.syntaxColumn,
					"Cut off": fix.cutOff || undefined,
					"Removed incomplete": fix.incomplete && `${fix.incomplete.kind} "${fix.incomplete.name}"`,
					Removed: fix.removed,
				})
			}
		}

		await initializePlayer(createPlayerConfig(assets), request)
	}

	function loadSpineFromUrl(
		skeletonUrl: string,
		atlasUrl: string,
		request: number,
		fallbackSkeleton?: string,
		fallbackAtlas?: string,
	) {
		const config = createPlayerConfig({
			skeletonFilename: skeletonUrl,
			atlasFilename: atlasUrl,
		})

		config.error = (_player: SpinePlayer, message: string) => {
			if (request !== loadId) return
			const results = describeLoadError(message, "online", skeletonUrl)
			loadResults.push(...results)
			const failure = results[results.length - 1]

			if (fallbackSkeleton && fallbackAtlas)
				logMessage(`Could not load from ${failure?.source ?? "the CDN"}, trying GitHub`, "warning", {
					Preview: title.value,
					Cause: failure?.cause,
					File: failure?.file,
					Code: failure?.code,
					Error: message,
				})

			if (fallbackSkeleton && fallbackAtlas) {
				try {
					loadSpineFromUrl(fallbackSkeleton, fallbackAtlas, request)
				} catch (error) {
					showError(error, request)
				}
			} else showError(message, request, true)
		}

		refreshAssets(skeletonUrl, atlasUrl, (steps) => {
			if (request === loadId) loadSteps.value = steps
		})
			.then(raw => {
				if (raw) config.rawDataURIs = raw
				if (request === loadId) return initializePlayer(config, request)
			})
			.catch((error) => showError(error, request))
	}

	function createPlayerConfig(assetsData: SpineAssetsData) {
		const config: any = {
			atlasUrl: assetsData.atlasFilename,
			showControls: false,
			alpha: true,
			showLoading: false,
			viewport: { transitionTime: 0 },
			premultipliedAlpha: settings.value?.premultipliedAlpha,
			draw: (player: SpinePlayer) => {
				for (const [slot, attachment] of hiddenAttachments)
					slot.attachment = attachment
				hiddenAttachments.clear()

				const cutsceneDrawn = cutscene.draw()

				if (frameRequest) {
					const resolve = frameRequest

					frameRequest = null
					resolve(copyCanvas(player.canvas))
				}

				if (cutsceneDrawn) return
				if (playerContainer.value)
					datingInteraction.updateMarkers(
						playerContainer.value.getBoundingClientRect(),
					)

				if (!highlightedLayer.value) return

				const slot = player.skeleton.findSlot(highlightedLayer.value)

				if (!slot?.bone.active || !slot.attachment) return

				const attachment = slot.attachment
				const vertices: number[] = []

				if (attachment instanceof spine.RegionAttachment) {
					attachment.computeWorldVertices(slot, vertices, 0, 2)
				} else if (attachment instanceof spine.MeshAttachment) {
					attachment.computeWorldVertices(
						slot,
						0,
						attachment.worldVerticesLength,
						vertices,
						0,
						2,
					)
				}

				if (!vertices.length) return

				let left = Infinity,
					bottom = Infinity,
					right = -Infinity,
					top = -Infinity

				for (let i = 0; i < vertices.length; i += 2) {
					left = Math.min(left, vertices[i])
					right = Math.max(right, vertices[i])
					bottom = Math.min(bottom, vertices[i + 1])
					top = Math.max(top, vertices[i + 1])
				}

				const renderer = player.sceneRenderer
				const color = new spine.Color(1, 0.8, 0.2, 1)

				renderer.begin()
				renderer.line(left, bottom, right, bottom, color)
				renderer.line(right, bottom, right, top, color)
				renderer.line(right, top, left, top, color)
				renderer.line(left, top, left, bottom, color)
				renderer.end()
			},
		}

		config.backgroundColor =
			settings.value?.background.type === "color"
				? settings.value.background.color
				: "#00000000"

		if (assetsData.skeletonFilename.endsWith(".json")) {
			config.jsonUrl = assetsData.skeletonFilename
		} else if (assetsData.skeletonFilename.endsWith(".skel")) {
			config.skelUrl = assetsData.skeletonFilename
		} else {
			throw new Error(t("preview.unsupportedSkeleton"))
		}

		if (assetsData.rawData) {
			config.rawDataURIs = assetsData.rawData
		}

		return config
	}

	async function initializePlayer(config: any, request: number) {
		if (!playerContainer.value) return
		destroyPlayer()

		const skeletonPath: string = config.skelUrl ?? config.jsonUrl
		const skeletonVersion = await detectSpineVersion(
			skeletonPath,
			config.rawDataURIs,
		)

		if (request !== loadId || !playerContainer.value) return

		const version = runtimeForVersion(skeletonVersion)
		spine = spineRuntime(version)

		const onError = config.error

		config.success = (player: SpinePlayer) => {
			if (request !== loadId) return

			logMessage("Preview loaded", "success", {
				...sourceDetails(),
				Skeleton: config.skelUrl ?? config.jsonUrl,
				"Spine version": skeletonVersion,
				Runtime: version,
				Animations: player.skeleton.data.animations.length,
				Skins: player.skeleton.data.skins.length,
			})

			onPlayerSuccess(player)
			if (preview.value) preview.value.isLoading = false
			if (source.value)
				addToHistory({ ...source.value }, undefined, undefined, title.value)
		}

		config.error = (player: SpinePlayer, message: string) => {
			if (request !== loadId) return
			if (onError) onError(player, message)
			else showError(message, request)
		}

		config.update = (player: SpinePlayer, delta: number) => {
			if (request === loadId) {
				datingInteraction.update(delta)
				if (!paused.value) minigame.update(delta)
				onPlayerUpdate(player, delta)
			}
		}

		playerContainer.value.innerHTML = ""
		const player: SpinePlayer = createSpinePlayer(
			version,
			playerContainer.value,
			config,
		)

		spinePlayer = player
		trackLoadSteps(player, config, request)
	}

	function trackLoadSteps(player: SpinePlayer, config: any, request: number) {
		const manager = (player as any).assetManager
		const skeletonPath: string = config.skelUrl ?? config.jsonUrl
		const atlasPath: string = config.atlasUrl
		const baseName = (path: string) =>
			decodeURIComponent(path.split("?")[0].split(/[\\/]/).pop() ?? path)
		const texturePaths: string[] = []
		const loadTexture = manager.loadTexture.bind(manager)
		let last = ""

		manager.loadTexture = (path: string, ...rest: unknown[]) => {
			texturePaths.push(path)

			return loadTexture(path, ...rest)
		}

		const stateOf = (path: string): LoadStepState =>
			path in manager.getErrors()
				? "error"
				: manager.get(path) !== undefined
					? "done"
					: "loading"

		const tick = () => {
			if (request !== loadId || !preview.value?.isLoading) return

			const atlasState = stateOf(atlasPath)
			const textureStates = texturePaths.map(stateOf)
			const loaded = textureStates.filter((state) => state === "done").length
			const textureState: LoadStepState = textureStates.includes("error")
				? "error"
				: !textureStates.length
					? "pending"
					: loaded === textureStates.length
						? "done"
						: "loading"
			const steps: LoadStep[] = [
				{
					key: skeletonPath,
					name: baseName(skeletonPath),
					state: stateOf(skeletonPath),
				},
				{
					key: atlasPath,
					name: baseName(atlasPath),
					state:
						atlasState === "loading" && texturePaths.length
							? "done"
							: atlasState,
				},
				{
					key: "textures",
					name: "",
					state: textureState,
					loaded,
					total: texturePaths.length,
				},
			]
			const signature = JSON.stringify(steps)

			if (signature !== last) {
				last = signature
				loadSteps.value = steps
			}

			requestAnimationFrame(tick)
		}

		loadSteps.value = []
		requestAnimationFrame(tick)
	}

	// Some dating skeletons (e.g. illust_dating10) draw nothing with the default skin; their images are in the named skins.
	function pickVisibleSkin(player: SpinePlayer) {
		const skeleton = player.skeleton

		const drawsImages = () => {
			skeleton.setToSetupPose()
			player.animationState.apply(skeleton)
			updateWorldTransform(spine, skeleton)

			return skeleton.drawOrder.some(
				(slot: any) =>
					slot.color.a > 0 &&
					(slot.attachment instanceof spine.RegionAttachment ||
						slot.attachment instanceof spine.MeshAttachment),
			)
		}

		const original = skeleton.skin

		if (drawsImages()) return

		const visible = skeleton.data.skins.find((candidate: any) => {
			skeleton.setSkin(candidate)

			return drawsImages()
		})

		if (visible) skin.value = visible.name
		else skeleton.setSkin(original)
	}

	function onPlayerSuccess(player: SpinePlayer) {
		spinePlayer = player

		const skeleton = player.skeleton
		const animations: string[] = skeleton.data.animations.map(
			(animation: any) => animation.name,
		)

		if (!preview.value) return
		preview.value.allAnimations = animations
		layers.value = player.skeleton.data.slots.map((slot: any) => slot.name)
		skins.value = player.skeleton.data.skins.map((skin: any) => skin.name)
		skin.value =
			player.skeleton.skin?.name ??
			player.skeleton.data.defaultSkin?.name ??
			""
		loadAltVersions(player)

		const initialAnimation =
			source.value?.type === "url" ? source.value.initialAnimation : undefined

		const requestedAnimation = [
			initialAnimation,
			preview.value.settings.followGlobalAnimation
				? previewerStore.globalAnimation
				: null,
			preview.value.settings.currentAnimation,
		].find((name) => name != null && animations.includes(name))
		let animation = requestedAnimation ?? animations[0] ?? null

		if (animation) {
			player.animationState.setAnimation(
				0,
				animation,
				preview.value.settings.loopAnimation,
			)
		}

		pickVisibleSkin(player)
		let bounds = animation
			? measureAnimationBounds(
					spine,
					skeleton,
					skeleton.data.findAnimation(animation),
				)
			: null
		if (!requestedAnimation && !bounds) {
			for (const candidate of skeleton.data.animations.slice(1)) {
				bounds = measureAnimationBounds(spine, skeleton, candidate)
				if (!bounds) continue
				animation = candidate.name
				player.animationState.clearTrack(0)
				player.animationState.setAnimation(
					0,
					candidate.name,
					preview.value.settings.loopAnimation,
				)
				break
			}
		}

		Object.assign(
			player.config.viewport,
			bounds ??
				measureAnimationBounds(spine, skeleton) ?? {
					x: -50,
					y: -50,
					width: 100,
					height: 100,
				},
		)
		if (!requestedAnimation) defaultAnimation.value = animation
		preview.value.settings.currentAnimation = animation
		if (animation) player.setViewport(animation)
		applyPose()
		setupCamera(player)
		minigame.load(player)

		datingInteraction.load(
			player,
			player.config.skelUrl ?? player.config.jsonUrl ?? "",
		)

		cutscene
			.load(player, player.config.skelUrl ?? player.config.jsonUrl ?? "")
			.catch((error) =>
				logMessage("Could not load the cutscene", "error", {
					Preview: title.value,
					Error: errorText(error),
				}),
			)

		if (paused.value) player.pause()
		else player.play()
	}

	function destroyPlayer() {
		cutscene.dispose()
		previousCamera = null
		minigame.load(null)
		datingInteraction.load(null)
		activeSequence.value = null
		cameraListeners?.abort()
		cameraListeners = null
		camera = null
		initialCamera = null
		defaultAnimation.value = null
		skins.value = []
		skin.value = ""
		altVersions.value = []
		hiddenAttachments.clear()
		layers.value = []
		highlightedLayer.value = ""
		hiddenLayers.value = []
		spinePlayer?.dispose()
		spinePlayer = null
		playbackTime.value = 0
		duration.value = 0
	}

	watch(
		() => previewerStore.controlChange,
		(change) => {
			if (
				!change ||
				change.sourceId === id ||
				preview.value?.syncGroup !== change.groupId
			)
				return
			applyControl(change.control as PreviewControl)
		},
		{ flush: "sync" },
	)

	watch(
		() => previewerStore.cameraChange,
		(change) => {
			if (!change || !camera || !spinePlayer || change.sourceId === id) return

			if (
				!preview.value?.syncGroup ||
				preview.value.syncGroup !== change.groupId
			)
				return

			const width = spinePlayer.canvas.clientWidth
			const height = spinePlayer.canvas.clientHeight

			if (!width || !height) return

			const oldZoom = camera.zoom

			const zoom = Math.min(
				defaultZoom * 100,
				Math.max(defaultZoom * 0.001, oldZoom * change.zoomRatio),
			)

			camera.x += width * change.anchorX * (oldZoom - zoom)
			camera.y += height * change.anchorY * (oldZoom - zoom)
			camera.zoom = zoom
			camera.x -= change.dx * width * zoom
			camera.y += change.dy * height * zoom
		},
		{ flush: "sync" },
	)

	watch(
		sequenceKey,
		(key) => {
			if (key && !previewerStore.savedSequences[key])
				previewerStore.savedSequences[key] = []
		},
		{ immediate: true, flush: "sync" },
	)

	watch(
		() => sequences.value.slice(),
		(values) => {
			if (activeSequence.value && !values.includes(activeSequence.value))
				stopSequence()
		},
	)

	watch(minigame.enabled, (value) => {
		if (!value || !settings.value) return
		stopSequence()
		stopGameCutscene()
		datingInteraction.enabled.value = false
		settings.value.followGlobalAnimation = false
		settings.value.paused = false
		minigame.reset()
	})

	watch(skin, (name) => {
		if (!spinePlayer || !skins.value.includes(name)) return
		spinePlayer.skeleton.setSkinByName(name)
		if (activeSequence.value) applySequence(playbackTime.value)
		else applyPose()
	})

	watch(altVersion, (value) => {
		cutscene.setAltVersion(value)

		if (!spinePlayer) return

		const { skeleton, animationState } = spinePlayer

		setAltVersion(skeleton.data, value)
		animationState.animationsChanged = true

		if (activeSequence.value) {
			applySequence(playbackTime.value)
		} else if (datingInteraction.enabled.value) {
			skeleton.setSlotsToSetupPose()
			animationState.apply(skeleton)
			updateWorldTransform(spine, skeleton)
		} else {
			applyPose()
		}
	})

	watch(() => previewerStore.restartCount, restartWithSound)

	watch(cutscene.available, (available) => {
		if (preview.value) preview.value.hasGameCutscene = available
	})

	watch(
		() => globalCutscene.value && !!settings.value?.followGlobalAnimation,
		(play) => {
			if (play) playGameCutscene()
			else if (cutscene.active.value && settings.value?.followGlobalAnimation) {
				stopGameCutscene()
				restart()
			}
		},
	)

	watch(currentAnimation, (animation) => {
		stopGameCutscene()

		if (
			datingInteraction.enabled.value ||
			minigame.enabled.value
			// && spinePlayer?.animationState.getCurrent(0)?.animation.name === animation
		) {
			return
		}

		datingInteraction.reset()
		stopSequence()

		if (spinePlayer && animation && allAnimations.value.includes(animation)) {
			// switch immediately, without keeping the previous animation's pose
			spinePlayer.animationState.clearTrack(0)

			setPreviewAnimation(animation)
		}
	})

	watch(paused, (paused) => {
		if (paused) {
			cutscene.pauseAudio()
			if (!datingInteraction.enabled.value) datingInteraction.stopSound()
			stopPickedSounds()
			spinePlayer?.pause()
		} else spinePlayer?.play()
	})

	watch(
		() => settings.value?.loopAnimation,
		(loop) => {
			spinePlayer?.animationState.tracks.forEach((track: any) => {
				if (
					track &&
					!datingInteraction.enabled.value &&
					!minigame.enabled.value
				)
					track.loop = loop
			})
		},
	)

	watch(
		() => settings.value?.background,
		(background) => {
			if (background)
				spinePlayer?.bg.setFromString(
					background.type === "color" ? background.color : "#00000000",
				)
		},
		{ deep: true },
	)

	watch(
		() => settings.value?.premultipliedAlpha,
		(value) => {
			if (spinePlayer) spinePlayer.config.premultipliedAlpha = value
		},
	)

	watch(
		[source, playerContainer, retryCount],
		async ([source, container], _previous, onCleanup) => {
			const request = ++loadId

			onCleanup(() => {
				loadId++
			})

			destroyPlayer()
			error.value = ""
			errorInfo.value = null
			skeletonFix.value = null
			loadResults = []

			if (preview.value) {
				preview.value.allAnimations = []
				preview.value.settings.currentAnimation = null
				preview.value.isLoading = !!source && !!container
			}

			if (!source || !container) return

			logMessage("Opening preview", "info", sourceDetails())

			try {
				if (source.type === "folder") {
					await loadSpineFromFolder(source.path, request)
				} else {
					loadSpineFromUrl(
						source.skeletonUrl,
						source.atlasUrl,
						request,
						source.skeletonUrlFallback,
						source.atlasUrlFallback,
					)
				}
			} catch (error) {
				showError(error, request)
			}
		},
		{
			immediate: true,
			flush: "post",
		},
	)

	function copyCanvas(source: HTMLCanvasElement) {
		const copy = document.createElement("canvas")

		copy.width = source.width
		copy.height = source.height
		copy.getContext("2d")?.drawImage(source, 0, 0)

		return copy
	}

	const MAX_SCREENSHOT_SIZE = 8192

	function screenshotInfo(): ScreenshotInfo | null {
		if (!spinePlayer) return null

		const canvas = spinePlayer.canvas
		const gl: WebGLRenderingContext = spinePlayer.sceneRenderer.context.gl
		const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS)
		const maxSize = Math.min(
			MAX_SCREENSHOT_SIZE,
			gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
			viewport[0],
			viewport[1],
		)

		const view = { width: canvas.width, height: canvas.height }

		return {
			...view,
			maxSize,
			full: skeletonShot(maxSize)?.size ?? view,
		}
	}

	// Output size and camera for rendering the visible skeleton (hidden layers left out) at 1 world unit =
	// 1 pixel, scaled down to maxSize. Null in cutscenes, which span several skeletons and keep the current view.
	function skeletonShot(maxSize: number) {
		if (!spinePlayer || cutscene.active.value) return null

		const offset = new spine.Vector2()
		const bounds = new spine.Vector2()

		characterBounds(offset, bounds, false, hiddenLayers.value)
		if (!bounds.x || !bounds.y) return null

		// Small margin so a playing animation is not clipped by the next frame's pose.
		const pad = Math.max(bounds.x, bounds.y) * 0.02
		const width = bounds.x + pad * 2
		const height = bounds.y + pad * 2
		const zoom = Math.max(1, width / maxSize, height / maxSize)

		return {
			size: {
				width: Math.max(1, Math.round(width / zoom)),
				height: Math.max(1, Math.round(height / zoom)),
			},
			view: { x: offset.x + bounds.x / 2, y: offset.y + bounds.y / 2, zoom },
		}
	}

	// Captures the next frame. With a size, that one frame is rendered into a drawing buffer of that size
	// (the canvas keeps its size on screen). With a view, it uses that camera, else the current view fitted inside.
	function captureFrame(
		size: { width: number, height: number } | null,
		transparent: boolean,
		view: typeof captureCamera = null,
	) {
		return new Promise<HTMLCanvasElement>((resolve, reject) => {
			const player = spinePlayer

			if (!player) return reject(new Error("No preview loaded"))

			const renderer = player.sceneRenderer
			const resize = renderer.resize
			const background = player.bg

			const restore = () => {
				renderer.resize = resize
				player.bg = background
				frameRequest = null
				captureCamera = null
			}

			captureCamera = view

			if (size) {
				renderer.resize = function (this: any, mode: number) {
					resize.call(this, mode)

					const canvas = player.canvas

					canvas.width = size.width
					canvas.height = size.height
					this.context.gl.viewport(0, 0, size.width, size.height)
					this.camera.setViewport(size.width, size.height)
					this.camera.update()
				}
			}

			if (transparent) player.bg = new spine.Color(0, 0, 0, 0)

			const timeout = setTimeout(() => {
				restore()
				reject(new Error("Timed out waiting for a frame"))
			}, 2000)

			frameRequest = (frame) => {
				clearTimeout(timeout)

				const gl: WebGLRenderingContext = renderer.context.gl
				const complete =
					gl.drawingBufferWidth === player.canvas.width &&
					gl.drawingBufferHeight === player.canvas.height

				restore()

				if (complete) resolve(frame)
				else reject(new Error("Screenshot size is too large for this GPU"))
			}
		})
	}

	function loadImage(url: string) {
		return new Promise<HTMLImageElement>((resolve, reject) => {
			const image = new Image()

			if (/^https?:/.test(url)) image.crossOrigin = "anonymous"

			image.onload = () => resolve(image)
			image.onerror = () =>
				reject(new Error("Failed to load background image"))
			image.src = url
		})
	}

	function toPng(canvas: HTMLCanvasElement) {
		return new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) =>
					blob ? resolve(blob) : reject(new Error("Failed to encode PNG")),
				"image/png",
			),
		)
	}

	// Full renders the skeleton bounds at 1 world unit = 1 pixel, independent of the window and camera.
	// Custom renders the current view (pan and zoom) at the given size.
	async function takeScreenshot(
		options: ScreenshotOptions = { mode: "full", transparent: false },
	) {
		const info = screenshotInfo()

		if (!spinePlayer || !info) throw new Error("No preview loaded")

		const clamp = (value = 0) =>
			Math.max(1, Math.min(Math.round(value), info.maxSize))
		let frame: HTMLCanvasElement

		if (options.mode === "custom") {
			const size = {
				width: clamp(options.width),
				height: clamp(options.height),
			}

			frame = await captureFrame(size, options.transparent)
		} else {
			const shot = skeletonShot(info.maxSize)

			if (!shot && !cutscene.active.value)
				throw new Error("Nothing visible to capture")

			frame = shot
				? await captureFrame(shot.size, options.transparent, shot.view)
				: await captureFrame(null, options.transparent)
		}

		const background = settings.value?.background

		if (options.transparent) return toPng(frame)

		// The theme background is CSS behind a transparent canvas, so paint it in.
		if (background?.type === "theme") {
			const result = document.createElement("canvas")

			result.width = frame.width
			result.height = frame.height

			const context = result.getContext("2d")!

			context.fillStyle =
				getComputedStyle(playerContainer.value ?? document.documentElement)
					.getPropertyValue("--surface-app")
					.trim() || "#000"
			context.fillRect(0, 0, result.width, result.height)
			context.drawImage(frame, 0, 0)

			return toPng(result)
		}

		if (background?.type !== "image") return toPng(frame)

		try {
			const image = await loadImage(background.path)
			// Cover the frame, like the preview background covers the panel.
			const scale = Math.max(
				frame.width / image.naturalWidth,
				frame.height / image.naturalHeight,
			)

			const width = image.naturalWidth * scale
			const height = image.naturalHeight * scale
			const result = document.createElement("canvas")

			result.width = frame.width
			result.height = frame.height

			const context = result.getContext("2d")!

			context.imageSmoothingQuality = "high"
			context.drawImage(
				image,
				(frame.width - width) / 2,
				(frame.height - height) / 2,
				width,
				height,
			)
			context.drawImage(frame, 0, 0)

			return await toPng(result)
		} catch (error) {
			logMessage("Screenshot saved without its background", "warning", {
				Preview: title.value,
				Error: errorText(error),
			})

			return toPng(frame)
		}
	}

	onUnmounted(() => {
		destroyPlayer()
		downloadStore.clear(id)
	})

	return {
		title,
		source,
		settings,

		isLoading,
		loadSteps,
		error,
		errorInfo,
		skeletonFix,
		retry: () => retryCount.value++,

		currentAnimation,
		allAnimations,
		globalAnimation,
		animationSelection,
		paused,
		loopAnimation,
		playbackTime,
		duration,
		seek: (event: Event) =>
			runControl({
				type: "seek",
				time: Number((event.target as HTMLInputElement).value),
			}),
		restart: () => runControl({ type: "restart" }),

		sequences,
		activeSequence,
		animationLength,
		hasAnimationSound: datingInteraction.hasAnimationSound,
		soundClips,
		sequenceFromCutscene,
		previewSound,
		stopPreviewSound: () => sequenceAudio.stop(),
		playSequence: (sequence: AnimationSequence) =>
			runControl({ type: "sequence", sequence }),
		stopSequence: () => runControl({ type: "stopSequence" }),

		resetCamera: () => runControl({ type: "resetCamera" }),
		fitCharacter: () => runControl({ type: "fit" }),
		centerCharacter: () => runControl({ type: "center" }),

		skins,
		skin,
		altVersions,
		altVersion,
		layers,
		highlightedLayer,
		hiddenLayers,

		takeScreenshot,
		screenshotInfo,

		cutsceneAvailable: cutscene.available,
		cutsceneActive: cutscene.active,
		globalCutscene,
		cutsceneIncomplete: cutscene.incomplete,
		playGameCutscene: () => runControl({ type: "cutscene" }),
		gameBackgroundImages: cutscene.backgroundImages,
		loadingGameImage,
		selectGameBackgroundImage,
		isGameBackgroundImageSelected,

		minigameAvailable: minigame.available,
		minigameEnabled: minigame.enabled,
		minigameFever: minigame.fever,
		minigameFeverAvailable: minigame.feverAvailable,

		isDating: datingInteraction.isDating,
		datingAvailable: datingInteraction.available,
		datingEnabled: datingInteraction.enabled,
		datingAudioLocked: datingInteraction.audioLocked,
		datingPoseLoadFailed: datingInteraction.poseLoadFailed,
		datingPoseError: datingInteraction.poseError,
		datingMarkers: datingInteraction.markers,
		datingGroups: datingInteraction.groups,
		datingGroup: datingInteraction.group,
		selectDatingGroup: datingInteraction.selectGroup,
		datingTools: datingInteraction.tools,
		datingTool: datingInteraction.tool,
		selectDatingTool: datingInteraction.selectTool,
		datingGauge: datingInteraction.gauge,
		datingGaugeRange: datingInteraction.gaugeRange,
		showDatingPoints: datingInteraction.showPoints,
		showDatingAreas: datingInteraction.showAreas,
	}
}
