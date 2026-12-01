import { onMounted, onUnmounted } from "vue"
import { usePreviewerStore } from "../stores/previewer"

type VisibilityMessage = { type: "preview:visibility"; visible: boolean }

const heldFrames: FrameRequestCallback[] = []
const requestFrame = window.requestAnimationFrame.bind(window)

function holdFrames() {
    window.requestAnimationFrame = callback => {
        heldFrames.push(callback)
        return 0
    }
}

function releaseFrames() {
    window.requestAnimationFrame = requestFrame

    for (const callback of heldFrames.splice(0)) {
        requestFrame(callback)
    }
}

export function usePanelVisibility() {
    if (window.parent === window) return

    const previewerStore = usePreviewerStore()
    let pausedBeforeHide = new Map<string, boolean>()

    function hide() {
        pausedBeforeHide = new Map(previewerStore.previewers.map(previewer => [previewer.id, previewer.settings.paused]))
        previewerStore.paused = true
        holdFrames()
    }

    function show() {
        releaseFrames()

        for (const previewer of previewerStore.previewers) {
            previewer.settings.paused = pausedBeforeHide.get(previewer.id) ?? previewer.settings.paused
        }
    }

    function onMessage(event: MessageEvent<VisibilityMessage>) {
        if (event.source !== window.parent || event.origin !== location.origin) return
        if (event.data?.type !== "preview:visibility") return

        if (event.data.visible) show()
        else hide()
    }

    onMounted(() => window.addEventListener("message", onMessage))
    onUnmounted(() => window.removeEventListener("message", onMessage))
}
