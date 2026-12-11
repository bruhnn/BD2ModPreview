// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { createPinia, setActivePinia } from "pinia"
import { useGameCutscene, type ThumbnailFrame } from "../composables/useGameCutscene"

type FrameCamera = NonNullable<ThumbnailFrame["camera"]>

export type FrameOptions = {
	id: string
	assetsBase: string
	slot?: number
	partOnly?: boolean
	runtime: any
	renderer: any
	skeleton?: any
	premultipliedAlpha: boolean
	backgrounds?: boolean
	part?: (page: string, scale: number, assetKey: string) => Promise<any>
	targetKey: () => string | undefined
	signal: AbortSignal
}

const stores = createPinia()
const JSDELIVR_BASE_URL = "https://cdn.jsdelivr.net/gh/bruhnn/Brown-Dust-2-Asset@master/spine-4.2"
const GITHUB_BASE_URL = "https://raw.githubusercontent.com/bruhnn/Brown-Dust-2-Asset/refs/heads/master/spine-4.2"

async function loadSkeletonFromUrl(
	skeletonUrl: string,
	atlasUrl: string,
	runtime: any,
	renderer: any,
	fallbackSkeleton?: string,
	fallbackAtlas?: string,
): Promise<{ skeleton: any; assets: any }> {
	const assets = new runtime.AssetManager(renderer.context)

	try {
		assets.loadBinary(skeletonUrl)
		assets.loadTextureAtlas(atlasUrl)
		await assets.loadAll()

		const loader = new runtime.AtlasAttachmentLoader(assets.get(atlasUrl))
		const reader = new runtime.SkeletonBinary(loader)
		const data = reader.readSkeletonData(assets.get(skeletonUrl))
		return { skeleton: new runtime.Skeleton(data), assets }
	} catch (error) {
		assets.dispose()

		if (fallbackSkeleton && fallbackAtlas)
			return loadSkeletonFromUrl(fallbackSkeleton, fallbackAtlas, runtime, renderer)

		throw error
	}
}

function setFrameCamera(renderer: any, wideHeight: number, crop?: FrameCamera) {
	const { canvas, camera } = renderer
	const height = crop ? canvas.width : wideHeight

	if (canvas.height !== height) {
		canvas.height = height
		renderer.context.gl.viewport(0, 0, canvas.width, height)
	}

	const angle = crop?.angle ?? 0
	camera.up.x = Math.sin(angle)
	camera.up.y = Math.cos(angle)
	camera.position.x = crop?.x ?? 0
	camera.position.y = crop?.y ?? 0

	if (crop) {
		camera.setViewport(crop.side, crop.side)
	} else {
		const zoom = Math.max(1600 / canvas.width, 720 / canvas.height)
		camera.setViewport(canvas.width * zoom, canvas.height * zoom)
	}
}

export async function openCutsceneFrames(options: FrameOptions) {
	setActivePinia(stores)

	const { id, runtime, renderer, signal } = options
	if (!/^\d+$/.test(id)) throw new Error("Invalid cutscene ID")

	const scene = useGameCutscene("mod-thumbnail", () => options.backgrounds ?? true, true)
	let baseAssets: any

	function dispose() {
		scene.dispose()
		baseAssets?.dispose()
	}

	try {
		let skeleton = options.skeleton
		if (!skeleton && !options.partOnly) {
			const name = id === "061092" ? "cutscene_char061092_a" : `cutscene_char${id}`
			const path = `cutscenes/${name}/${name}`

			const base = await loadSkeletonFromUrl(
				`${JSDELIVR_BASE_URL}/${path}.skel`,
				`${JSDELIVR_BASE_URL}/${path}.atlas`,
				runtime,
				renderer,
				`${GITHUB_BASE_URL}/${path}.skel`,
				`${GITHUB_BASE_URL}/${path}.atlas`,
			)
			skeleton = base.skeleton
			baseAssets = base.assets
		}

		await scene.load(
			{
				sceneRenderer: renderer,
				skeleton,
				bg: { r: 0, g: 0, b: 0, a: 0 },
				config: { premultipliedAlpha: options.premultipliedAlpha },
			},
			`cutscene_char${id}.skel`,
			{
				runtime,
				part: options.part,
				partOnly: options.partOnly,
				assetsBase: options.assetsBase,
			},
		)

		signal.throwIfAborted()
		if (!scene.available.value || scene.incomplete.value) {
			throw new Error("Cutscene timeline unavailable")
		}
	} catch (error) {
		dispose()
		throw error
	}

	const wideHeight = renderer.canvas.height
	const thumbnails = scene.thumbnails
	const frames = thumbnails?.version === 1 ? thumbnails.frames : []

	async function draw(preset?: ThumbnailFrame) {
		const target = options.targetKey()
		if (target === undefined) return false

		const partFrame = preset?.parts?.[target]
		const frame = partFrame ?? preset?.frame
		const crop = partFrame === undefined ? preset?.camera : undefined

		setFrameCamera(renderer, wideHeight, crop)
		const seconds = frame === undefined ? undefined : frame / 60
		if (!(await scene.drawFrame(target, seconds))) return false

		return crop?.flip ? "mirror" : true
	}

	return { duration: scene.duration, revision: scene.revision, frames, draw, dispose }
}

export async function drawCutsceneFrame(options: FrameOptions) {
	const session = await openCutsceneFrames(options)

	try {
		const slot = options.slot ?? 1
		const preset = session.frames[slot - 1]
		if (!preset && slot > 1) return false

		return await session.draw(preset)
	} finally {
		session.dispose()
	}
}
