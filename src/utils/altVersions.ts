// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

const ALT_NAME = /^(.+)_v(\d+)$/

const originalTimelines = new WeakMap<object, any[]>()

export function findAltVersions(data: any): number[] {
	const versions = new Set<number>()

	for (const animation of data.animations) {
		const match = ALT_NAME.exec(animation.name)

		if (match && data.findAnimation(match[1])) versions.add(Number(match[2]))
	}

	return versions.size ? [...[...versions].sort((a, b) => b - a), 1] : []
}

export function setAltVersion(data: any, version: number) {
	if (!findAltVersions(data).length) return

	for (const animation of data.animations) {
		if (ALT_NAME.test(animation.name)) continue

		const original = originalTimelines.get(animation) ?? animation.timelines
		originalTimelines.set(animation, original)

		const variant = data.findAnimation(`${animation.name}_v${version}`)
		animation.setTimelines(variant?.timelines ?? original)
	}
}
