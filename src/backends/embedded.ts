// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { convertFileSrc, invoke } from '@tauri-apps/api/core'
import tauri from './tauri'
import { listen } from '@tauri-apps/api/event'
import type { DragDropEvent, ManagerMod, Platform, SupporterInfo } from './index'
import { stopOnClose } from '../utils/stopOnClose'

type ManagerState = { mods: ManagerMod[] }

async function audioUrl(download: Promise<{ path: string, failures: string[] }>) {
    const { path, failures } = await download
    return { url: convertFileSrc(path), failures }
}

async function onDragDropInPanel(callback: (event: DragDropEvent) => void) {
    const stop = await tauri.onDragDrop(event => {
        if (event.type === 'leave') return callback(event)

        const frame = window.frameElement?.getBoundingClientRect()
        const x = event.x - (frame?.left ?? 0)
        const y = event.y - (frame?.top ?? 0)
        const inside = !!frame && frame.width > 0 && x >= 0 && y >= 0 && x <= frame.width && y <= frame.height

        if (!inside) return callback({ type: 'leave' })

        callback({ ...event, x, y })
    })
    return stopOnClose(stop)
}

export default {
    ...tauri,

    onDragDrop: callback => window.parent === window ? tauri.onDragDrop(callback) : onDragDropInPanel(callback),

    getVersion: async () => __PREVIEW_VERSION__,

    async getLaunchArgs() {
        return {
            paths: [],
            theme: null,
            language: null
        }
    },

    async onLaunch(callback: (args: { paths: string[]; theme: string | null; language: string | null }) => void): Promise<() => void> {
        const takeAndOpen = async () => {
            const paths = await invoke<string[]>('get_preview_mods')
            if (paths.length == 0) {return}
            callback({
                paths,
                theme: null,
                language: null,
            })
        }
        const stopListening = await listen('preview:mods-queued', () => {
            takeAndOpen().catch(error => console.error('Failed to open queued mods:', error))
        })
        await takeAndOpen()
        return stopListening
    },

    getDatingAudio: hash => audioUrl(invoke('get_dating_audio', { hash })),
    getCutsceneAudio: hash => audioUrl(invoke('get_cutscene_audio', { hash })),
    getGameBackground: async hash => convertFileSrc(await invoke<string>('get_game_background', { hash })),

    connectToManager: async () => { },
    setModEnabledOnManager: (modName, enabled) => invoke<ManagerState>('set_preview_mod_enabled', { modName, enabled }),

    async onManagerEvent(callback) {
        const stopListening = await listen<ManagerMod[]>('mods-changed', event => callback({ type: 'state', mods: event.payload }))

        const { mods } = await invoke<ManagerState>('get_preview_mod_state')
        callback({ type: 'state', mods })

        return stopListening
    },

    getSupporterInfo: () => invoke<SupporterInfo>('get_supporter_status'),
    checkSupporter: () => invoke<SupporterInfo>('check_supporter_status'),
    redeemSupporterCode: code => invoke<SupporterInfo>('redeem_supporter_code', { code }),
    onSupporterChanged: callback => listen<SupporterInfo>('supporter-changed', event => callback(event.payload)),
    dockIntoManager: paths => invoke('dock_preview_window', { paths }),
} satisfies Platform
