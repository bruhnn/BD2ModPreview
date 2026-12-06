// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import type { AssetDownloadEvent, DragDropEvent, LaunchArgs, Platform } from "."
import { createWebSupporter } from "./webSupporter"

interface ElectronBridge {
  invoke(command: string, args?: Record<string, unknown>): Promise<{ ok: true; value: unknown } | { ok: false; error: unknown }>
  getPathForFile(file: File): string
  onAssetDownload(callback: (event: AssetDownloadEvent) => void): () => void
  onLaunch(callback: (args: LaunchArgs) => void): () => void
}

declare global {
  interface Window {
    electron?: ElectronBridge
  }
}

//{ type, message }
async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const result = await window.electron!.invoke(command, args)
  if (!result.ok) throw result.error
  return result.value as T
}

async function audioUrl(download: Promise<{ data: string, failures: string[] }>) {
  const { data, failures } = await download
  return { url: `data:audio/ogg;base64,${data}`, failures }
}

export default {
  getVersion: () => call("get_version"),
  getUserLocale: () => call("get_user_locale"),
  getMachineId: () => call("get_machine_id"),
  ...createWebSupporter(() => call<string>("get_machine_id")),
  getLaunchArgs: () => call("get_launch_args"),
  async onLaunch(callback) {
    const stop = window.electron!.onLaunch(callback)
    const pending = await call<LaunchArgs[]>("listen_launches")
    pending.forEach(callback)
    return stop
  },
  openUrl: url => call("open_url", { url }),

  showWindow: () => call("show_window"),
  isAlwaysOnTop: () => call("is_always_on_top"),
  setAlwaysOnTop: value => call("set_always_on_top", { value }),
  setWindowFullscreen: async () => {},

  saveWindowState: async () => {},

  async onDragDrop(callback) {
    const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files")
    const paths = (event: DragEvent) =>
      [...(event.dataTransfer?.files ?? [])].map(file => window.electron!.getPathForFile(file)).filter(Boolean)
    const at = (type: "over" | "drop", event: DragEvent): DragDropEvent =>
      ({ type, x: event.clientX, y: event.clientY, paths: type === "drop" ? paths(event) : [] })

    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      callback(at("over", event))
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      callback(at("drop", event))
    }
    // relatedTarget is null only when the pointer leaves the window.
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) callback({ type: "leave" })
    }

    window.addEventListener("dragover", over)
    window.addEventListener("drop", drop)
    window.addEventListener("dragleave", leave)

    return () => {
      window.removeEventListener("dragover", over)
      window.removeEventListener("drop", drop)
      window.removeEventListener("dragleave", leave)
    }
  },

  pickFolder: () => call("pick_folder"),
  saveFile: (defaultName, filters, bytes) => call("save_file", { defaultName, filters, bytes }),
  readAppDataText: path => call("read_app_data_text", { path }),
  writeAppDataText: (path, text) => call("write_app_data_text", { path, text }),

  getSpineAssets: folderPath => call("get_spine_assets", { folderPath }),
  getModBackgrounds: folderPath => call("get_mod_backgrounds", { folderPath }),

  getDatingAudio: hash => audioUrl(call("get_dating_audio", { hash })),
  getCutsceneAudio: hash => audioUrl(call("get_cutscene_audio", { hash })),
  getGameBackground: hash => call("get_game_background", { hash }),
  hasGameBackgrounds: hashes => call("has_game_backgrounds", { hashes }),
  getGameBackgroundCacheSize: () => call("get_game_background_cache_size"),
  clearGameBackgroundCache: () => call("clear_game_background_cache"),
  missingAssets: (kind, hashes) => call("missing_assets", { kind, hashes }),
  onAssetDownload: async callback => window.electron!.onAssetDownload(callback),

  connectToManager: () => Promise.reject(new Error("BD2MM connection is only supported on Windows")),
  setModEnabledOnManager: () => Promise.reject(new Error("BD2MM connection is only supported on Windows")),
  onManagerEvent: async () => () => {},
} satisfies Platform
