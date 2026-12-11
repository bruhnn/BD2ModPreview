// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

export const MAX_THUMBNAIL_SIZE = 512

type Rect = { x: number; y: number; width: number; height: number }

export type CanvasPixels = {
	pixels: Uint8Array
	width: number
	height: number
}

type PngOptions = {
	trim?: boolean
	trimBlack?: boolean
	mirror?: boolean
}

function boxWeights(sourceSize: number, outputSize: number) {
	const scale = sourceSize / outputSize
	const result: { first: number; weights: number[] }[] = []

	for (let i = 0; i < outputSize; i++) {
		const start = i * scale
		const end = Math.min(sourceSize, start + scale)
		const first = Math.floor(start)
		const weights: number[] = []

		for (let j = first; j < end; j++) {
			const covered = Math.min(end, j + 1) - Math.max(start, j)
			weights.push(covered / scale)
		}

		result.push({ first, weights })
	}

	return result
}

function shrink(source: Uint8Array, sourceWidth: number, area: Rect, width: number, height: number) {
	const across = boxWeights(area.width, width)
	const down = boxWeights(area.height, height)

	const rows = new Float32Array(width * area.height * 4)

	for (let y = 0; y < area.height; y++) {
		const rowStart = ((area.y + y) * sourceWidth + area.x) * 4

		for (let x = 0; x < width; x++) {
			const { first, weights } = across[x]!
			const out = (y * width + x) * 4

			for (let k = 0; k < weights.length; k++) {
				const from = rowStart + (first + k) * 4
				const weight = weights[k]!
				rows[out] += source[from]! * weight
				rows[out + 1] += source[from + 1]! * weight
				rows[out + 2] += source[from + 2]! * weight
				rows[out + 3] += source[from + 3]! * weight
			}
		}
	}

	const result = new Float32Array(width * height * 4)

	for (let y = 0; y < height; y++) {
		const { first, weights } = down[y]!

		for (let x = 0; x < width; x++) {
			const out = (y * width + x) * 4

			for (let k = 0; k < weights.length; k++) {
				const from = ((first + k) * width + x) * 4
				const weight = weights[k]!
				result[out] += rows[from]! * weight
				result[out + 1] += rows[from + 1]! * weight
				result[out + 2] += rows[from + 2]! * weight
				result[out + 3] += rows[from + 3]! * weight
			}
		}
	}

	return result
}

// WebGL rows go bottom to top with premultiplied colors, ImageData rows top to bottom with plain colors
function toImageData(pixels: Float32Array, width: number, height: number, mirror: boolean) {
	const image = new ImageData(width, height)

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const sourceY = height - 1 - y
			const sourceX = mirror ? width - 1 - x : x
			const from = (sourceY * width + sourceX) * 4
			const out = (y * width + x) * 4

			const alpha = Math.min(255, Math.max(0, pixels[from + 3]!))
			image.data[out + 3] = alpha

			if (alpha === 0) continue

			for (let c = 0; c < 3; c++) {
				image.data[out + c] = Math.min(pixels[from + c]!, alpha) * 255 / alpha
			}
		}
	}

	return image
}

function visibleArea(pixels: Uint8Array, width: number, height: number, trimBlack: boolean): Rect | undefined {
	let left = width
	let top = height
	let right = -1
	let bottom = -1

	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4
			const transparent = pixels[i + 3] === 0
			const black = pixels[i] === 0 && pixels[i + 1] === 0 && pixels[i + 2] === 0

			if (transparent || (trimBlack && black)) continue

			if (x < left) left = x
			if (x > right) right = x
			if (y < top) top = y
			bottom = y
		}
	}

	if (right < left) return

	return { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

export function hasVisiblePixels(pixels: ArrayLike<number>) {
	for (let i = 3; i < pixels.length; i += 4) {
		if (pixels[i]! > 8) return true
	}

	return false
}

// an almost all black frame usually means the textures did not load
function looksBlack(image: ImageData) {
	const pixels = image.data
	let visible = 0
	let black = 0

	for (let i = 0; i < pixels.length; i += 4) {
		if (pixels[i + 3]! <= 8) continue

		visible++

		if (Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!) < 10) {
			black++
		}
	}

	return visible > 0 && black / visible > 0.97
}

export function makeThumbnailPng(captured: CanvasPixels, options: PngOptions = {}) {
	const { trim = true, trimBlack = false, mirror = false } = options

	let area: Rect | undefined = { x: 0, y: 0, width: captured.width, height: captured.height }
	if (trim) {
		area = visibleArea(captured.pixels, captured.width, captured.height, trimBlack)
	}

	if (!area) return

	const scale = Math.min(1, MAX_THUMBNAIL_SIZE / Math.max(area.width, area.height))
	const width = Math.max(1, Math.round(area.width * scale))
	const height = Math.max(1, Math.round(area.height * scale))

	const pixels = shrink(captured.pixels, captured.width, area, width, height)
	const image = toImageData(pixels, width, height, mirror)

	if (!hasVisiblePixels(image.data)) return
	if (looksBlack(image)) return

	const canvas = document.createElement("canvas")
	canvas.width = width
	canvas.height = height
	canvas.getContext("2d")!.putImageData(image, 0, 0)

	return canvas.toDataURL("image/png").slice("data:image/png;base64,".length)
}
