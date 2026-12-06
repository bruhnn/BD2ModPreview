// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { computed, shallowRef } from "vue"

const fullscreenElement = shallowRef<Element | null>(null)

document.addEventListener("fullscreenchange", () => {
	fullscreenElement.value = document.fullscreenElement
})

export function useTeleportTarget() {
	return computed(() => fullscreenElement.value ?? "body")
}
