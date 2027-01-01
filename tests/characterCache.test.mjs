// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import assert from "node:assert/strict"
import test from "node:test"
import { checkPreview, textureUrls } from "../src/utils/characterCache.ts"

const base = "https://example.org/preview/"
const skeleton = base + "example.skel"
const atlas = base + "example.atlas"
const text = "one.png\r\nsize:1,1\r\nsprite.png\r\nbounds:0,0,1,1\r\n\r\ntwo.png\r\nsize:1,1\r\n"

test("check every atlas page, ignoring region names ending in .png", async () => {
	const files = new Map([
		[skeleton, new Blob(["skeleton"])],
		[atlas, new Blob([text])],
		[base + "one.png", new Blob(["first"])],
	])
	const read = async url => files.get(url)
	assert.equal(await checkPreview(skeleton, read), false)
	files.set(base + "two.png", new Blob(["second"]))
	assert.equal(await checkPreview(skeleton, read), true)
	files.delete(atlas)
	assert.equal(await checkPreview(skeleton, read), false)
	files.delete(skeleton)
	assert.equal(await checkPreview(skeleton, read), false)
})

test("a thumbnail has no companion atlas", async () => {
	const thumbnail = base + "thumb.png"
	assert.equal(await checkPreview(thumbnail, async url => url === thumbnail && new Blob(["png"])), true)
})

test("an atlas cannot redirect the bulk downloader outside its folder", () => {
	for (const name of ["", "../image.png", "https://example.org/image.png", "file:\\image.png", "bad.html"])
		assert.throws(() => textureUrls(atlas, name + "\nsize:1,1\n"))
})
