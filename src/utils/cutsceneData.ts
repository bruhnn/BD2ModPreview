// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { platform } from "../backends"
import bundledIndex from "../data/cutscenes/index.json"
import type { Scene } from "../composables/useGameCutscene"
import { errorText, useLogger } from "../composables/useLogger"

const revisions: Record<string, number> = bundledIndex
const bundled = import.meta.glob<{ default: Scene }>("../data/cutscenes/[0-9]*.json")
const { logMessage } = useLogger()
let updating: Promise<void> | undefined

// thumbnail versions this Preview doesn't know are accepted, not checked
function validThumbnails(thumbnails: any) {
  if (thumbnails === undefined) return true
  if (!thumbnails || !Number.isInteger(thumbnails.version)) return false
  if (thumbnails.version !== 1) return true

  return Array.isArray(thumbnails.frames) && thumbnails.frames.length > 0 &&
    thumbnails.frames.every((frame: any) => frame && Number.isInteger(frame.frame) && frame.frame >= 0 &&
      (frame.camera === undefined ||
        [frame.camera.x, frame.camera.y, frame.camera.side].every(Number.isFinite)))
}

function validScene(data: any): data is Scene {
  return data && Number.isInteger(data.revision) && data.revision > 0 &&
    validThumbnails(data.thumbnails) &&
    Number.isFinite(data.duration) && data.duration > 0 &&
    Array.isArray(data.nodes) && data.nodes.length > 0 &&
    data.nodes.every((node: any) => node && typeof node.path === "string" &&
      node.position && node.scale && node.size && node.pivot && node.anchorMin && node.anchorMax && node.color) &&
    Array.isArray(data.curves) && Array.isArray(data.tracks) && data.tracks.length > 0 &&
    data.tracks.every((track: any) => track && Number.isInteger(track.node) &&
      track.node >= 0 && track.node < data.nodes.length && Array.isArray(track.clips) &&
      track.clips.every((clip: any) => clip && typeof clip.name === "string" &&
        [clip.start, clip.duration, clip.clipIn, clip.speed].every(Number.isFinite)))
}

async function readSaved(id: string): Promise<Scene | null> {
  try {
    const text = await platform.readAppDataText(`cutscenes/${id}.json`)
    if (text === null) return null
    const data = JSON.parse(text)
    if (!validScene(data)) throw new Error("Invalid saved timeline")
    return data
  } catch (error) {
    logMessage("Could not read a saved cutscene", "warning", { Cutscene: id, Error: errorText(error) })
    return null
  }
}

async function download(file: string, valid: (data: any) => boolean): Promise<any> {
  const sources = [
    `https://cdn.jsdelivr.net/gh/bruhnn/BD2ModPreview@main/src/data/cutscenes/${file}.json`,
    `https://raw.githubusercontent.com/bruhnn/BD2ModPreview/main/src/data/cutscenes/${file}.json`,
  ]
  for (const url of sources) {
    try {
      const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(5000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = await response.json()
      if (!valid(data)) throw new Error("Invalid data or revision")
      return data
    } catch (error) {
      logMessage("Could not download a cutscene", "warning", { Cutscene: file, Server: new URL(url).hostname, Error: errorText(error) })
    }
  }
  return null
}

export function updateCutscenes(): Promise<void> {
  return updating ??= (async () => {
    try {
      const index: Record<string, number> | null = await download("index", data =>
        data && typeof data === "object" && !Array.isArray(data) &&
        Object.entries(data).every(([id, revision]) => /^\d+$/.test(id) &&
          Number.isInteger(revision) && (revision as number) > 0),
      )
      if (!index) return
      let updated = 0
      for (const [id, revision] of Object.entries(index)) {
        const saved = await readSaved(id)
        if (Math.max(saved?.revision ?? 0, revisions[id] ?? 0) >= revision) continue
        const data = await download(id, data => validScene(data) && data.revision === revision)
        if (!data) continue
        try {
          await platform.writeAppDataText(`cutscenes/${id}.json`, JSON.stringify(data))
          updated++
        } catch (error) {
          logMessage("Could not save a cutscene update", "warning", { Cutscene: id, Error: errorText(error) })
        }
      }
      if (updated) logMessage("Game cutscenes updated", "success", { Updated: updated })
    } catch (error) {
      logMessage("Could not update game cutscenes", "warning", { Error: errorText(error) })
    }
  })()
}

export async function loadCutscene(id: string): Promise<Scene | null> {
  if (!/^\d+$/.test(id)) return null
  const saved = await readSaved(id)
  // the bundled copy wins on equal revisions, so an older download can't hide newer bundled data
  if (saved && saved.revision > (revisions[id] ?? 0)) return saved
  const load = bundled[`../data/cutscenes/${id}.json`]
  if (revisions[id] && load) return (await load()).default
  await updateCutscenes()
  return readSaved(id)
}
