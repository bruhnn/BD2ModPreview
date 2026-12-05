export function stopOnClose(stop: () => void) {
    window.addEventListener('pagehide', () => stop())
    return stop
}
