// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

export function stopOnClose(stop: () => void) {
    window.addEventListener('pagehide', () => stop())
    return stop
}
