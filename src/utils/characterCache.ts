// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

// The embedded and standalone players can both use IndexedDB. Store binary files
// individually so interrupted downloads can resume without fetching completed pages.
const CDN = "https://cdn.jsdelivr.net/gh/bruhnn/Brown-Dust-2-Asset@master/"
const GITHUB = "https://raw.githubusercontent.com/bruhnn/Brown-Dust-2-Asset/"
export const SPINE = CDN + "spine-4.2/"
export const FALLBACK = GITHUB + "refs/heads/master/spine-4.2/"
export const THUMBNAILS = CDN + "ui/illust/"

let opening: Promise<IDBDatabase> | undefined

function database() {
	return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open("bd2-character-previews", 1)
		request.onupgradeneeded = () => request.result.createObjectStore("files")
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
	const db = await database()
	return new Promise<T>((resolve, reject) => {
		const tx = db.transaction("files", mode)
		const request = run(tx.objectStore("files"))
		tx.oncomplete = () => resolve(request.result)
		tx.onabort = () => reject(tx.error)
	})
}

export function clearCharacterCache() {
	return transaction("readwrite", store => store.clear())
}

function key(url: string) {
	return url.startsWith(FALLBACK) ? SPINE + url.slice(FALLBACK.length) : url
}

async function read(url: string): Promise<Blob | undefined> {
	const value = await transaction("readonly", store => store.get(key(url)))
	if (value instanceof Blob && value.size) return value
}

export function textureUrls(atlasUrl: string, text: string) {
	const pages = text.trim().split(/\r?\n\s*\r?\n/).map(block => block.split(/\r?\n/, 1)[0].trim())
	// Spine resolves each page relative to its atlas. Never follow arbitrary URLs
	// from a downloaded atlas when populating the offline cache.
	if (pages.some(page => !/^[\w .-]+\.png$/i.test(page)))
		throw new Error("Invalid texture page")
	return [...new Set(pages.map(page => atlasUrl.slice(0, atlasUrl.lastIndexOf("/") + 1) + page))]
}

async function download(url: string, signal?: AbortSignal) {
	const controller = new AbortController()
	const cancel = () => controller.abort()
	const timeout = setTimeout(cancel, 20000)
	signal?.addEventListener("abort", cancel)
	try {
		const response = await fetch(url, { cache: "no-cache", signal: controller.signal })
		if (!response.ok) throw new Error(`HTTP ${response.status}`)
		const file = await response.blob()
		if (!file.size || file.type.includes("text/html")) throw new Error("Invalid asset")
		if (url.endsWith(".atlas")) textureUrls(url, await file.text())
		else if (url.endsWith(".skel")) {
			const header = await file.slice(8, 32).text()
			if (!/4\.[12]\./.test(header)) throw new Error("Invalid skeleton")
		} else {
			const header = new Uint8Array(await file.slice(0, 8).arrayBuffer())
			if (header.join() !== "137,80,78,71,13,10,26,10") throw new Error("Invalid PNG")
		}
		return file
	} catch (error) {
		if (controller.signal.aborted && !signal?.aborted) throw new Error("Download timed out")
		throw error
	} finally {
		clearTimeout(timeout)
		signal?.removeEventListener("abort", cancel)
	}
}

// An ordinary preview should still work if the webview denies persistent storage.
// Explicit downloads must report storage errors instead of claiming offline success.
export async function characterFile(url: string, signal?: AbortSignal) {
	const cached = await read(url).catch(error => {
		if (signal) throw error
	})
	if (cached) return cached
	signal?.throwIfAborted()
	let file: Blob
	const path = key(url)
	try {
		file = await download(url, signal)
	} catch (error) {
		if (!url.startsWith(CDN)) throw error
		signal?.throwIfAborted()
		const mirror = url.startsWith(SPINE) ? FALLBACK + url.slice(SPINE.length) : GITHUB + "master/" + url.slice(CDN.length)
		file = await download(mirror, signal)
	}
	await transaction("readwrite", store => store.put(file, path)).catch(error => {
		if (signal) throw error
	})
	return file
}

export function dataUri(file: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(reader.result as string)
		reader.onerror = () => reject(reader.error)
		reader.readAsDataURL(file)
	})
}

export async function checkPreview(url: string, file = read) {
	if (!await file(url)) return false
	if (!url.endsWith(".skel")) return true
	const atlasUrl = url.replace(/\.skel$/, ".atlas")
	const atlas = await file(atlasUrl)
	if (!atlas) return false
	for (const page of textureUrls(atlasUrl, await atlas.text())) {
		if (!await file(page)) return false
	}
	return true
}
