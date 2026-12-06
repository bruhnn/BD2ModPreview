// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import type { LoadStep } from "../types/spine"
import { fileName } from "../composables/previewErrors"

const RESPONSE_TIMEOUT = 8000

const checked = new Set<string>()

async function refresh(url: string) {
	const controller = new AbortController()
	const timeout = setTimeout(() => controller.abort(), RESPONSE_TIMEOUT)

	const response = await fetch(url, {
		cache: "no-cache",
		signal: controller.signal,
	}).finally(() => clearTimeout(timeout))

	return response.arrayBuffer()
}

export async function refreshAssets(
	skeletonUrl: string,
	atlasUrl: string,
	onProgress: (steps: LoadStep[]) => void = () => {},
) {
	if (checked.has(skeletonUrl)) return

	const skeleton: LoadStep = { key: skeletonUrl, name: fileName(skeletonUrl), state: "loading" }
	const atlas: LoadStep = { key: atlasUrl, name: fileName(atlasUrl), state: "loading" }
	const textures = { key: "textures", name: "", state: "pending" as LoadStep["state"], loaded: 0, total: 0 }

	const report = () => onProgress([{ ...skeleton }, { ...atlas }, { ...textures }])

	async function load(url: string, step: LoadStep) {
		const data = await refresh(url)

		step.state = "done"
		report()

		return data
	}

	async function loadTextures() {
		const data = await load(atlasUrl, atlas)
		const pages = new TextDecoder().decode(data).match(/^\S+\.png\s*$/gm) ?? []

		textures.state = "loading"
		textures.total = pages.length
		report()

		await Promise.all(
			pages.map(async (page) => {
				await refresh(new URL(page.trim(), atlasUrl).href)

				textures.loaded++
				report()
			}),
		)
	}

	report()

	try {
		await Promise.all([load(skeletonUrl, skeleton), loadTextures()])

		checked.add(skeletonUrl)
	} catch {}
}
