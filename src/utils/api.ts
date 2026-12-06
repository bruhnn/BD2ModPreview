// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

const API_URL = "https://bd2mm.seladonia.cyou"

// Some networks block workers.dev, so it is only used when the main domain can't be reached.
const FALLBACK_API_URL = "https://shy-waterfall-2797.bruhnn.workers.dev"

const TIMEOUT = 20 * 1000

async function fetchMain(path: string, init: RequestInit) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT)

  try {
    return await fetch(`${API_URL}${path}`, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

// Any response from the server is final, including errors. Only a failed connection tries the fallback.
export async function apiFetch(path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetchMain(path, init)
  } catch {
    return fetch(`${FALLBACK_API_URL}${path}`, init)
  }
}
