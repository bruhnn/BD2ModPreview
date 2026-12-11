// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import type { SpineAssetsData } from "../types/spine"
import tauri from "./tauri"
import electron from "./electron"
import embedded from "./embedded"

export interface LaunchArgs {
  paths: string[]
  theme: string | null
  language: string | null
}


export type DragDropEvent =
  | { type: "over" | "drop"; x: number; y: number; paths: string[] }
  | { type: "leave" }

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface AudioDownload {
  url: string
  failures: string[]
}

export type AssetKind = "background" | "voice" | "cutsceneAudio"

export type AssetDownloadEvent =
  | { type: "start"; id: string; source: string }
  | { type: "progress"; id: string; received: number; total: number | null }

export interface ManagerMod {
  name: string
  path: string
  enabled: boolean
  errors: string[]
}

export type ManagerEvent =
  | { type: "state"; mods: ManagerMod[] }
  | { type: "disconnected" }


export interface SupporterInfo {
  is_supporter: boolean
  valid_until?: string | null
  access_until?: string | number | null
}

export type SupporterError =
  | { type: "InvalidCode" | "ActivationUnavailable" | "OrderNotEligible"; details: Record<string, never> }
  | { type: "ActivationFailed"; details: { code: string } }
  | { type: "Network"; details: { kind: string } }
  | { type: "BadStatus"; details: { status: number } }
export interface Platform {
  getVersion(): Promise<string>
  getUserLocale(): Promise<string>
  getMachineId(): Promise<string>
  getLaunchArgs(): Promise<LaunchArgs>
  onLaunch(callback: (args: LaunchArgs) => void): Promise<() => void>
  openUrl(url: string): Promise<void>

  showWindow(): Promise<void>
  isAlwaysOnTop(): Promise<boolean>
  setAlwaysOnTop(value: boolean): Promise<void>
  setWindowFullscreen(value: boolean): Promise<void>
  saveWindowState(): Promise<void>
  onDragDrop(callback: (event: DragDropEvent) => void): Promise<() => void>

  pickFolder(): Promise<string | null>

  saveFile(defaultName: string, filters: FileFilter[], bytes: Uint8Array): Promise<string | null>

  readAppDataText(path: string): Promise<string | null>
  writeAppDataText(path: string, text: string): Promise<void>

  getSpineAssets(folderPath: string): Promise<SpineAssetsData>

  getModBackgrounds(folderPath: string): Promise<[string, string][]>

  getDatingAudio(hash: string): Promise<AudioDownload>
  getCutsceneAudio(hash: string): Promise<AudioDownload>
  getGameBackground(hash: string): Promise<string>
  hasGameBackgrounds(hashes: string[]): Promise<boolean>
  getGameBackgroundCacheSize(): Promise<number>
  clearGameBackgroundCache(): Promise<void>
  missingAssets(kind: AssetKind, hashes: string[]): Promise<string[]>
  onAssetDownload(callback: (event: AssetDownloadEvent) => void): Promise<() => void>

  connectToManager(): Promise<void>
  setModEnabledOnManager(modName: string, enabled: boolean): Promise<{ mods: ManagerMod[] }>
  onManagerEvent(callback: (event: ManagerEvent) => void): Promise<() => void>,
  getSupporterInfo(): Promise<SupporterInfo>,
  checkSupporter?(): Promise<SupporterInfo>,
  redeemSupporterCode(code: string): Promise<SupporterInfo>,
  onSupporterChanged(callback: (info: SupporterInfo) => void): Promise<() => void>
  dockIntoManager?(paths: string[]): Promise<void>
}

export const isElectron = "electron" in window

export const isInManager = import.meta.env.VITE_PREVIEW_HOST === 'embedded'
export const isDocked = isInManager && window.parent !== window

const tauriHost = isInManager
    ? embedded
    : tauri

export const platform: Platform = isElectron ? electron : tauriHost
