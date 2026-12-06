// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { stopOnClose } from '../utils/stopOnClose'

type Tauri = typeof import('@tauri-apps/api') & {
    dialog: typeof import('@tauri-apps/plugin-dialog')
    fs: typeof import('@tauri-apps/plugin-fs')
    opener: typeof import('@tauri-apps/plugin-opener')
    windowState: typeof import('@tauri-apps/plugin-window-state')
}

const tauri = (window.parent as unknown as { __TAURI__: Tauri }).__TAURI__

export const { invoke, convertFileSrc } = tauri.core
export const { getVersion } = tauri.app
export const { getCurrentWebview } = tauri.webview
export const { getCurrentWindow } = tauri.window
export const { open, save } = tauri.dialog
export const { BaseDirectory, exists, mkdir, readTextFile, rename, writeFile, writeTextFile } = tauri.fs
export const { openUrl } = tauri.opener
export const { saveWindowState, StateFlags } = tauri.windowState

export const listen: Tauri['event']['listen'] = async (...args) => stopOnClose(await tauri.event.listen(...args))
