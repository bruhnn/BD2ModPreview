// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

// Tried in order. BD2ModManager 4.5.0 to 4.5.2 only allows seladonia.cyou in its CSP,
// and some networks block workers.dev, so it comes last.
const API_URLS = [
  "https://bd2mm.irminia.com",
  "https://bd2mm.seladonia.cyou",
  "https://shy-waterfall-2797.bruhnn.workers.dev",
]

const TIMEOUT = 20 * 1000

async function fetchWithTimeout(url: string, init: RequestInit) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT)

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

// Any response from the server is final, including errors. Only a failed connection tries the next URL.
export async function apiFetch(path: string, init: RequestInit): Promise<Response> {
  let lastError: unknown

  for (const url of API_URLS) {
    try {
      return await fetchWithTimeout(`${url}${path}`, init)
    } catch (error) {
      lastError = error
    }
  }

  throw lastError
}
