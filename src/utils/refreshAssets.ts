// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import type { LoadStep } from "../types/spine"
import { fileName } from "../composables/previewErrors"
import { characterFile, dataUri, textureUrls } from "./characterCache"

export async function refreshAssets(
	skeletonUrl: string,
	atlasUrl: string,
	onProgress: (steps: LoadStep[]) => void = () => {},
) {
	const raw: Record<string, string> = {}

	const skeleton: LoadStep = { key: skeletonUrl, name: fileName(skeletonUrl), state: "loading" }
	const atlas: LoadStep = { key: atlasUrl, name: fileName(atlasUrl), state: "loading" }
	const textures = { key: "textures", name: "", state: "pending" as LoadStep["state"], loaded: 0, total: 0 }

	const report = () => onProgress([{ ...skeleton }, { ...atlas }, { ...textures }])

	async function load(url: string, step: LoadStep) {
		const data = await characterFile(url)
		raw[url] = await dataUri(data)

		step.state = "done"
		report()

		return data
	}

	async function loadTextures() {
		const data = await load(atlasUrl, atlas)
		const pages = textureUrls(atlasUrl, await data.text())

		textures.state = "loading"
		textures.total = pages.length
		report()

		await Promise.all(
			pages.map(async (page) => {
				raw[page] = await dataUri(await characterFile(page))

				textures.loaded++
				report()
			}),
		)
	}

	report()

	try {
		await Promise.all([load(skeletonUrl, skeleton), loadTextures()])

		return raw
	} catch {}
}
