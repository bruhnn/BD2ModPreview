type TauriInternals = {
    transformCallback(callback: (data: unknown) => void, once?: boolean): number
    unregisterCallback(id: number): void
}

type TauriParent = Window & {
    __TAURI_INTERNALS__?: TauriInternals
    __TAURI_EVENT_PLUGIN_INTERNALS__?: unknown
}

function useParentTauri() {
    const parent = window.parent as TauriParent
    const internals = parent.__TAURI_INTERNALS__
    if (!internals) return

    const callbacks = new Set<number>()

    const ownInternals = new Proxy(internals, {
        get(target, key) {
            if (key === 'transformCallback') {
                return (callback: (data: unknown) => void, once?: boolean) => {
                    const id = target.transformCallback(callback, once)
                    callbacks.add(id)
                    return id
                }
            }
            const value = Reflect.get(target, key)
            return typeof value === 'function' ? value.bind(target) : value
        },
    })

    Object.assign(window, {
        __TAURI_INTERNALS__: ownInternals,
        __TAURI_EVENT_PLUGIN_INTERNALS__: parent.__TAURI_EVENT_PLUGIN_INTERNALS__,
    })

    window.addEventListener('pagehide', () => callbacks.forEach(id => internals.unregisterCallback(id)))
}

if (import.meta.env.VITE_PREVIEW_HOST === 'embedded' && window.parent !== window && !('__TAURI_INTERNALS__' in window)) {
    useParentTauri()
}
