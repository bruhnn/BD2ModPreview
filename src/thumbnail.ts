// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { openCutsceneFrames as openFrames, type FrameOptions } from "./thumbnail/cutsceneFrames"
import { renderThumbnail as render, type ThumbnailRequest } from "./thumbnail/render"

// manager-thumbnail.js is at the root of the build, so its URL gives the build's folder
const previewBase = new URL("./", import.meta.url).href

export function renderThumbnail(request: ThumbnailRequest) {
	return render(request, previewBase)
}

export function openCutsceneFrames(options: Omit<FrameOptions, "assetsBase">) {
	return openFrames({ ...options, assetsBase: previewBase })
}
