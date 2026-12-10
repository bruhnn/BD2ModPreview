// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { fixSkeletonJson } from "../utils/skeletonJson"
import { drawCutsceneFrame } from "./cutsceneFrames"
import { hasVisiblePixels, makeThumbnailPng, MAX_THUMBNAIL_SIZE, type CanvasPixels } from "./png"

const RENDER_SIZE = MAX_THUMBNAIL_SIZE * 2
const MAX_PIXELS_PER_UNIT = 3
const CUTSCENE_WIDTH = 1600
// null is the setup pose
const CHARACTER_POSES = [0.35, null, 0.65]

export type SpineFiles = {
	// asset name from the .modfile, e.g. "cutscene_char003803_1" or "illust_dating22_1"
	name: string
	version: "4.1" | "4.2"
	format: "json" | "binary"
	skeleton: string
	atlas: string
	textures: Record<string, string>
}

export type ThumbnailRequest = {
	type: "character" | "dating" | "cutscene"
	slot: number
	backgrounds?: boolean
	spine: SpineFiles
	parts?: SpineFiles[]
	signal: AbortSignal
}

export class ContextLostError extends Error {
	constructor() {
		super("Graphics context lost")
		this.name = "ContextLostError"
	}
}

type Scene = {
	spine: any
	version: string
	canvas: HTMLCanvasElement
	gl: WebGL2RenderingContext
	renderer: any
	atlases: any[]
	lost: boolean
	signal: AbortSignal
}

type CameraArea = { x: number; y: number; width: number; height: number }

const runtimes = new Map<string, Promise<any>>()
let datingViews: Promise<Record<string, unknown>> | undefined

function enableMipmaps(spine: any) {
	const texture = spine.GLTexture.prototype
	const { Linear, MipMapLinearLinear } = spine.TextureFilter
	const upload = texture.update

	texture.update = function () {
		upload.call(this, true)
	}

	texture.setFilters = function (minFilter: number, magFilter: number) {
		const gl = this.context.gl
		const min = minFilter === Linear ? MipMapLinearLinear : minFilter

		this.bind()
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min)
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, spine.GLTexture.validateMagFilter(magFilter))
	}
}

// both runtime files set window.spine, so each one is kept right after it loads
function loadRuntime(version: "4.1" | "4.2", previewBase: string) {
	const file = version === "4.1" ? "spine-player-4-1.js" : "spine-player-4-2.js"
	const url = new URL(`lib/${file}`, previewBase).href

	let runtime = runtimes.get(url)
	if (runtime) return runtime

	runtime = new Promise((resolve, reject) => {
		const script = document.createElement("script")
		script.src = url
		script.onload = () => {
			script.remove()
			const spine = (window as any).spine
			if (!spine) return reject(new Error("Missing Spine runtime"))
			enableMipmaps(spine)
			resolve(spine)
		}
		script.onerror = () => {
			script.remove()
			reject(new Error("Cannot load the Spine runtime"))
		}
		document.head.append(script)
	})

	runtime.catch(() => runtimes.delete(url))
	runtimes.set(url, runtime)
	return runtime
}

// variants like illust_dating22_1 have their own entry, so the full name is tried first
async function datingCamera(name: string, previewBase: string): Promise<CameraArea | undefined> {
	if (!datingViews) {
		datingViews = fetch(new URL("data/dating-views.json", previewBase)).then(response => {
			if (!response.ok) throw new Error("Dating views unavailable")
			return response.json()
		})
		datingViews.catch(() => {
			datingViews = undefined
		})
	}

	const views = await datingViews
	const scene = /^illust_dating\d+/.exec(name)?.[0]
	const rect = views[name] ?? (scene ? views[scene] : undefined)
	if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite)) return

	const [left, bottom, right, top] = rect
	if (right <= left || top <= bottom) return

	return { x: (left + right) / 2, y: (bottom + top) / 2, width: right - left, height: top - bottom }
}

function checkGraphics(scene: Scene) {
	const { gl } = scene

	if (scene.lost || gl.isContextLost()) throw new ContextLostError()

	const error = gl.getError()
	if (error === gl.OUT_OF_MEMORY) throw new Error("Graphics memory ran out")
	if (error !== gl.NO_ERROR) throw new Error(`Graphics error ${error}`)
}

function resizeCanvas(scene: Scene, unitsWide: number, unitsHigh: number) {
	const { canvas, gl } = scene
	const density = Math.min(MAX_PIXELS_PER_UNIT, RENDER_SIZE / Math.max(unitsWide, unitsHigh))

	canvas.width = Math.max(1, Math.ceil(unitsWide * density))
	canvas.height = Math.max(1, Math.ceil(unitsHigh * density))
	gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
}

function readCanvasPixels(scene: Scene): CanvasPixels {
	const { gl } = scene

	checkGraphics(scene)

	const width = gl.drawingBufferWidth
	const height = gl.drawingBufferHeight
	const pixels = new Uint8Array(width * height * 4)

	gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
	checkGraphics(scene)

	return { pixels, width, height }
}

async function readFile(url: string, signal: AbortSignal) {
	const response = await fetch(url, { signal })
	if (!response.ok) throw new Error(`Could not read a mod file (${response.status})`)

	return response
}

async function readImage(url: string, signal: AbortSignal) {
	const response = await readFile(url, signal)
	const objectUrl = URL.createObjectURL(await response.blob())

	try {
		const image = new Image()
		image.src = objectUrl
		await image.decode()
		signal.throwIfAborted()

		return image
	} finally {
		URL.revokeObjectURL(objectUrl)
	}
}

async function readSkeleton(scene: Scene, files: SpineFiles, scale = 1) {
	const { spine, gl, signal } = scene

	if (files.version !== scene.version) throw new Error("Incompatible Spine versions in cutscene")

	const atlasFile = await readFile(files.atlas, signal)
	const atlas = new spine.TextureAtlas(await atlasFile.text())
	scene.atlases.push(atlas)

	const maxTextureSize: number = gl.getParameter(gl.MAX_TEXTURE_SIZE)

	for (const page of atlas.pages) {
		const url = files.textures[page.name]
		if (!url) throw new Error(`Missing texture ${page.name}`)

		const texture = await readImage(url, signal)

		if (Math.max(texture.naturalWidth, texture.naturalHeight) > maxTextureSize) {
			throw new Error(`Texture ${page.name} is larger than this graphics card allows`)
		}

		page.setTexture(new spine.GLTexture(scene.renderer.context, texture))
		checkGraphics(scene)
	}

	const loader = new spine.AtlasAttachmentLoader(atlas)
	const skeletonFile = await readFile(files.skeleton, signal)

	if (files.format === "json") {
		const reader = new spine.SkeletonJson(loader)
		reader.scale = scale
		const { text } = fixSkeletonJson(await skeletonFile.text(), files.name)
		return reader.readSkeletonData(JSON.parse(text))
	}

	const reader = new spine.SkeletonBinary(loader)
	reader.scale = scale
	return reader.readSkeletonData(new Uint8Array(await skeletonFile.arrayBuffer()))
}

async function renderCutscene(scene: Scene, request: ThumbnailRequest, previewBase: string) {
	const id = /^cutscene_char(\d+)/i.exec(request.spine.name)?.[1]
	if (!id) return renderCharacter(scene, request.spine, undefined, false)

	const parts = new Map<string, SpineFiles>()
	for (const part of request.parts ?? []) {
		parts.set(part.name.toLowerCase(), part)
	}
	const target = request.spine
	parts.set(target.name.toLowerCase(), target)

	const base = `cutscene_char${id}`
	const main = parts.get(base) ?? parts.get(base + "_a")

	// without a mod for the main piece the game's skeleton is downloaded, which only exists for 4.2
	if (!main && scene.version !== "4.2") throw new Error("This 4.1 add-on needs its base cutscene installed")

	const skeleton = main ? new scene.spine.Skeleton(await readSkeleton(scene, main)) : undefined

	let targetKey = target === main ? "" : undefined

	async function readPart(page: string, scale: number, key: string) {
		const part = parts.get(page.replace(/\.png$/i, "").toLowerCase())
		if (!part) return

		if (part === target) {
			targetKey = key
		}

		return readSkeleton(scene, part, scale)
	}

	const hasParts = parts.size > (main ? 1 : 0)

	// a cropped thumbnail frame makes the canvas square
	resizeCanvas(scene, CUTSCENE_WIDTH, (CUTSCENE_WIDTH * 9) / 16)

	const drawn = await drawCutsceneFrame({
		id,
		slot: request.slot,
		assetsBase: previewBase,
		backgrounds: request.backgrounds,
		renderer: scene.renderer,
		runtime: scene.spine,
		skeleton,
		signal: scene.signal,
		premultipliedAlpha: scene.atlases[0]?.pages[0]?.pma ?? true,
		targetKey: () => targetKey,
		part: hasParts ? readPart : undefined,
	})

	if (!drawn) return
	scene.signal.throwIfAborted()

	const square = scene.canvas.width === scene.canvas.height

	return makeThumbnailPng(readCanvasPixels(scene), {
		trim: !square,
		mirror: drawn === "mirror",
	})
}

async function renderCharacter(scene: Scene, files: SpineFiles, datingArea: CameraArea | undefined, isDating: boolean) {
	const { spine, renderer, gl } = scene

	const data = await readSkeleton(scene, files)
	scene.signal.throwIfAborted()

	const skeleton = new spine.Skeleton(data)

	let animation = data.animations.find((animation: { name: string }) => /idle|loop|wait/i.test(animation.name))
	if (!animation) {
		animation = data.animations[0]
	}

	if (!data.defaultSkin && data.skins.length) {
		skeleton.setSkin(data.skins[0])
	}

	const offset = new spine.Vector2()
	const bounds = new spine.Vector2()

	for (const fraction of CHARACTER_POSES) {
		skeleton.setToSetupPose()

		if (animation && fraction !== null) {
			const time = animation.duration * fraction
			animation.apply(skeleton, 0, time, false, null, 1, spine.MixBlend.setup, spine.MixDirection.mixIn)
		}

		skeleton.updateWorldTransform(spine.Physics?.update)

		let area = datingArea
		if (!area) {
			skeleton.getBounds(offset, bounds, [], new spine.SkeletonClipping())

			const validBounds = bounds.x > 0 && bounds.y > 0 && Number.isFinite(bounds.x) && Number.isFinite(bounds.y)
			if (!validBounds) continue

			area = { x: offset.x + bounds.x / 2, y: offset.y + bounds.y / 2, width: bounds.x, height: bounds.y }
		}

		resizeCanvas(scene, area.width, area.height)

		renderer.camera.position.x = area.x
		renderer.camera.position.y = area.y
		renderer.camera.setViewport(area.width, area.height)

		gl.clearColor(0, 0, 0, 0)
		gl.clear(gl.COLOR_BUFFER_BIT)

		renderer.begin()
		renderer.drawSkeleton(skeleton, scene.atlases[0].pages[0]?.pma)
		renderer.end()

		const captured = readCanvasPixels(scene)
		if (!hasVisiblePixels(captured.pixels)) continue

		const thumbnail = makeThumbnailPng(captured, { trimBlack: isDating })
		if (thumbnail) return thumbnail
	}
}

export async function renderThumbnail(request: ThumbnailRequest, previewBase: string): Promise<string | undefined> {
	const { spine: files, signal } = request

	const spine = await loadRuntime(files.version, previewBase)

	let datingArea: CameraArea | undefined
	if (request.type === "dating") {
		datingArea = await datingCamera(files.name.toLowerCase(), previewBase)
	}

	signal.throwIfAborted()

	const canvas = document.createElement("canvas")

	const gl = canvas.getContext("webgl2", {
		alpha: true,
		preserveDrawingBuffer: true,
		antialias: false,
		depth: false,
		stencil: false,
	})

	if (!gl) throw new Error("WebGL2 is unavailable")

	const scene: Scene = {
		spine,
		version: files.version,
		canvas,
		gl,
		renderer: undefined,
		atlases: [],
		lost: false,
		signal,
	}

	canvas.addEventListener("webglcontextlost", () => {
		scene.lost = true
	})

	try {
		scene.renderer = new spine.SceneRenderer(canvas, gl)
		checkGraphics(scene)

		if (request.type === "cutscene") {
			return await renderCutscene(scene, request, previewBase)
		}

		return await renderCharacter(scene, files, datingArea, request.type === "dating")
	} finally {
		for (const atlas of scene.atlases) {
			atlas.dispose()
		}

		scene.renderer?.dispose()
		gl.getExtension("WEBGL_lose_context")?.loseContext()
	}
}
