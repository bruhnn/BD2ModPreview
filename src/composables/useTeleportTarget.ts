import { computed, shallowRef } from "vue"

const fullscreenElement = shallowRef<Element | null>(null)

document.addEventListener("fullscreenchange", () => {
	fullscreenElement.value = document.fullscreenElement
})

export function useTeleportTarget() {
	return computed(() => fullscreenElement.value ?? "body")
}
