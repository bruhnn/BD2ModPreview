// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

export type DatingViews = Record<string, number[]>;

let request: Promise<DatingViews> | null = null;

export function loadDatingViews() {
	request ??= fetch(`${import.meta.env.BASE_URL}data/dating-views.json`)
		.then((response) => {
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return response.json();
		})
		.catch((error) => {
			request = null;
			throw error;
		});
	return request;
}

const VIEW = 3500;

export function outsideDatingView(skeleton: any, bone: any, view: number[] | null = null, corners: number[][] = []) {
	if (!bone?.active) return Infinity;
	const scaleX = skeleton.scaleX || 1;
	const scaleY = skeleton.scaleY || 1;
	if (!view) {
		const x = (bone.worldX - skeleton.x) / scaleX;
		const y = (bone.worldY - skeleton.y) / scaleY;
		return Math.max(Math.abs(x), Math.abs(y)) - VIEW;
	}
	let left = Infinity;
	let bottom = Infinity;
	let right = -Infinity;
	let top = -Infinity;
	for (const [cx, cy] of corners.length ? corners : [[0, 0]]) {
		const world = bone.localToWorld({ x: cx, y: cy });
		const x = (world.x - skeleton.x) / scaleX;
		const y = (world.y - skeleton.y) / scaleY;
		left = Math.min(left, x);
		right = Math.max(right, x);
		bottom = Math.min(bottom, y);
		top = Math.max(top, y);
	}
	return Math.max(view[0] - right, left - view[2], view[1] - top, bottom - view[3]);
}

export function inDatingView(skeleton: any, bone: any, view: number[] | null = null, corners: number[][] = []) {
	return outsideDatingView(skeleton, bone, view, corners) <= 0;
}
