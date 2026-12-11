import { jsonrepair } from "jsonrepair";

// Fixes for hand-edited Spine skeleton JSON from mod folders. Syntax errors are
// repaired with jsonrepair, then references to things that don't exist (a
// timeline for a deleted bone, a skin entry for a renamed slot...) are dropped
// so Spine can still load the rest instead of refusing the whole file.

export interface SkeletonJsonFix {
	file: string;
	// The original parse error, when the syntax had to be repaired.
	syntaxError: string | null;
	syntaxLine: number | null;
	syntaxColumn: number | null;
	// The file ends in the middle of the data (brackets or a string were left
	// open), so it was cut off and everything after that point is missing.
	cutOff: boolean;
	// What was being written where the file was cut, removed because it is only
	// partly there.
	incomplete: { kind: "animation" | "attachment"; name: string } | null;
	// Human-readable descriptions of every broken reference that was removed.
	removed: string[];
}

export class SkeletonJsonError extends Error {}

const BOM = /^\uFEFF/;

// Reads the skeleton from its URL (a data URI or a local file URL) and returns
// the URL to load it from: the same one when nothing needed fixing, or a data
// URI with the fixed JSON.
export async function fixSkeletonUrl(url: string, file: string) {
	let text: string;
	try {
		text = await readText(url);
	} catch {
		// Leave it to Spine, which reports a missing or unreadable file.
		return { url, fix: null };
	}
	const result = fixSkeletonJson(text, file);
	return {
		url: result.text === text ? url : encodeDataUri(result.text),
		fix: result.fix,
	};
}

export function fixSkeletonJson(
	original: string,
	file: string,
): { text: string; fix: SkeletonJsonFix | null } {
	const text = original.replace(BOM, "");
	const fix: SkeletonJsonFix = {
		file,
		syntaxError: null,
		syntaxLine: null,
		syntaxColumn: null,
		cutOff: false,
		incomplete: null,
		removed: [],
	};

	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		Object.assign(fix, {
			syntaxError: message,
			...errorLocation(message, text),
			cutOff: isCutOff(text),
		});

		try {
			data = JSON.parse(jsonrepair(text));
		} catch {
			throw new SkeletonJsonError(
				`Could not load skeleton JSON ${file}: ${message}`,
			);
		}
	}

	// A wrong guess by the repair (a missing bracket in the middle of the file
	// closed at the end instead) usually leaves the file in the wrong shape.
	// Refuse it instead of previewing something that isn't the mod.
	const shapeError = checkShape(data);
	if (shapeError)
		throw new SkeletonJsonError(
			`Could not load skeleton JSON ${file}: ${
				fix.syntaxError
					? `${fix.syntaxError}. It could not be fixed automatically (${shapeError}).`
					: shapeError
			}`,
		);

	if (fix.cutOff) fix.incomplete = removeIncomplete(data as Skeleton);
	removeBrokenReferences(data as Skeleton, fix.removed);

	if (!fix.syntaxError && !fix.removed.length) return { text, fix: null };
	return { text: JSON.stringify(data), fix };
}

async function readText(url: string) {
	if (url.startsWith("data:")) {
		const comma = url.indexOf(",");
		const data = url.slice(comma + 1);
		if (!url.slice(0, comma).endsWith(";base64"))
			return decodeURIComponent(data);
		return new TextDecoder().decode(
			Uint8Array.from(atob(data), (char) => char.charCodeAt(0)),
		);
	}
	const response = await fetch(url);
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return response.text();
}

function encodeDataUri(text: string) {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (let i = 0; i < bytes.length; i += 0x8000)
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return `data:application/json;base64,${btoa(binary)}`;
}

function lineCount(text: string) {
	let lines = 1;
	for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) lines++;
	return lines;
}

function errorLocation(message: string, text: string) {
	const line = message.match(/line (\d+) column (\d+)/i);
	if (line) return { syntaxLine: +line[1], syntaxColumn: +line[2] };

	const position = message.match(/position (\d+)/i);
	if (!position) return {};
	const before = text.slice(0, +position[1]);
	return {
		syntaxLine: lineCount(before),
		syntaxColumn: before.length - before.lastIndexOf("\n"),
	};
}

function isCutOff(text: string) {
	let depth = 0;
	let inString = false;
	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		if (inString) {
			if (char === "\\") i++;
			else if (char === '"') inString = false;
		} else if (char === '"') inString = true;
		else if (char === "/" && text[i + 1] === "/") {
			const end = text.indexOf("\n", i);
			i = end < 0 ? text.length : end;
		} else if (char === "/" && text[i + 1] === "*") {
			const end = text.indexOf("*/", i + 2);
			i = end < 0 ? text.length : end + 1;
		} else if (char === "{" || char === "[") depth++;
		else if (char === "}" || char === "]") depth--;
	}
	// A file that still ends with a closing bracket is missing one in the
	// middle, which jsonrepair puts back where it belongs.
	const last = text.trimEnd().slice(-1);
	return inString || (depth > 0 && last !== "}" && last !== "]");
}

// The last entry of the section the file was cut in is only partly there.
// Half an animation or a mesh without all its vertices would play wrong or
// crash Spine, so it's removed. Bones and slots are kept: missing fields fall
// back to defaults.
function removeIncomplete(data: Skeleton): SkeletonJsonFix["incomplete"] {
	const section = Object.keys(data).pop();
	if (section === "animations" && isObject(data.animations)) {
		const name = Object.keys(data.animations).pop();
		if (name === undefined) return null;
		delete data.animations[name];
		return { kind: "animation", name };
	}
	if (section === "skins") {
		const skin = Array.isArray(data.skins)
			? data.skins[data.skins.length - 1]
			: undefined;
		const slots: Json = isObject(skin?.attachments) ? skin.attachments : {};
		const slot = Object.keys(slots).pop();
		const attachments = slot === undefined ? null : slots[slot];
		const name = isObject(attachments) && Object.keys(attachments).pop();
		if (!name) return null;
		delete attachments[name];
		return { kind: "attachment", name: `${slot}/${name}` };
	}
	return null;
}

type Json = Record<string, any>;
interface Skeleton {
	skeleton?: Json;
	bones: Json[];
	slots?: Json[];
	ik?: Json[];
	transform?: Json[];
	path?: Json[];
	physics?: Json[];
	skins?: Json[] | Record<string, Json>;
	events?: Json;
	animations?: Record<string, Json>;
}

const isObject = (value: unknown): value is Json =>
	!!value && typeof value === "object" && !Array.isArray(value);

function checkShape(data: unknown): string | null {
	if (!isObject(data)) return "the file is not a JSON object";
	if (!isObject(data.skeleton)) return 'the "skeleton" section is missing';
	if (!Array.isArray(data.bones) || !data.bones.length)
		return 'the "bones" list is missing';
	for (const key of ["slots", "ik", "transform", "path", "physics"])
		if (data[key] !== undefined && !Array.isArray(data[key]))
			return `"${key}" is not a list`;
	for (const key of ["events", "animations"])
		if (data[key] !== undefined && !isObject(data[key]))
			return `"${key}" is not an object`;
	if (
		data.skins !== undefined &&
		!Array.isArray(data.skins) &&
		!isObject(data.skins)
	)
		return '"skins" is not a list';

	const items = [
		...data.bones,
		...(data.slots ?? []),
		...(data.ik ?? []),
		...(data.transform ?? []),
		...(data.path ?? []),
		...(data.physics ?? []),
		...(Array.isArray(data.skins) ? data.skins : []),
	];
	if (items.some((item) => !isObject(item) || typeof item.name !== "string"))
		return "an entry without a name was found";
	return null;
}

const CONSTRAINTS = ["ik", "transform", "path", "physics"] as const;

function removeBrokenReferences(data: Skeleton, removed: string[]) {
	// Bones: a parent must be defined before its child. Attach orphans to the
	// root bone so they keep moving with the character.
	const bones = new Set<string>();
	const root = data.bones[0].name;
	for (const bone of data.bones) {
		if (bone.parent !== undefined && !bones.has(bone.parent)) {
			removed.push(
				`bone "${bone.name}": parent "${bone.parent}" not found, attached to "${root}"`,
			);
			if (bone.name === root) delete bone.parent;
			else bone.parent = root;
		}
		bones.add(bone.name);
	}

	// Slots must belong to an existing bone.
	data.slots = (data.slots ?? []).filter((slot) => {
		if (bones.has(slot.bone)) return true;
		removed.push(`slot "${slot.name}": bone "${slot.bone}" not found`);
		return false;
	});
	const slots = new Set(data.slots.map((slot) => slot.name));

	// Constraints need every bone and target they point at.
	const constraints = {} as Record<(typeof CONSTRAINTS)[number], Set<string>>;
	for (const kind of CONSTRAINTS) {
		const list = data[kind];
		if (list)
			data[kind] = list.filter((constraint) => {
				const missing = [
					...(constraint.bones ?? []),
					...(kind === "physics" ? [constraint.bone] : []),
				].find((name: string) => !bones.has(name));
				const target = constraint.target;
				const targetMissing =
					target !== undefined &&
					!(kind === "path" ? slots.has(target) : bones.has(target));
				if (!missing && !targetMissing) return true;
				removed.push(
					`${kind} constraint "${constraint.name}": ${
						missing ? `bone "${missing}"` : `target "${target}"`
					} not found`,
				);
				return false;
			});
		constraints[kind] = new Set((data[kind] ?? []).map((item) => item.name));
	}

	// Skins: drop entries for missing slots, and attachments that point at
	// something missing. Skins can be a list (4.x) or an object (3.x).
	const skinList: Json[] = Array.isArray(data.skins)
		? data.skins
		: Object.entries(data.skins ?? {}).map(([name, attachments]) => ({
				name,
				attachments,
			}));
	const attachmentsBySkin = new Map<string, Json>();
	for (const skin of skinList) {
		if (!isObject(skin.attachments)) skin.attachments = {};
		attachmentsBySkin.set(skin.name, skin.attachments);
		for (const slot of Object.keys(skin.attachments))
			if (!slots.has(slot) || !isObject(skin.attachments[slot])) {
				removed.push(`skin "${skin.name}": slot "${slot}" not found`);
				delete skin.attachments[slot];
			}
		if (skin.bones)
			skin.bones = keep(skin.bones, bones, `skin "${skin.name}" bone`, removed);
		for (const kind of CONSTRAINTS)
			if (skin[kind])
				skin[kind] = keep(
					skin[kind],
					constraints[kind],
					`skin "${skin.name}" ${kind} constraint`,
					removed,
				);
	}
	for (const skin of skinList)
		for (const [slot, entries] of Object.entries(skin.attachments as Json))
			for (const [name, attachment] of Object.entries(entries as Json)) {
				const problem = attachmentProblem(
					attachment,
					slot,
					slots,
					attachmentsBySkin,
				);
				if (!problem) continue;
				removed.push(
					`skin "${skin.name}": attachment "${slot}/${name}" ${problem}`,
				);
				delete (entries as Json)[name];
			}
	if (!Array.isArray(data.skins) && data.skins)
		for (const skin of skinList) data.skins[skin.name] = skin.attachments;

	const events = new Set(Object.keys(data.events ?? {}));

	for (const [name, animation] of Object.entries(data.animations ?? {})) {
		const label = `animation "${name}"`;
		if (!isObject(animation)) {
			removed.push(`${label}: not a valid animation`);
			delete data.animations![name];
			continue;
		}
		dropKeys(animation.bones, bones, `${label} bone`, removed);
		dropKeys(animation.slots, slots, `${label} slot`, removed);
		for (const kind of CONSTRAINTS)
			dropKeys(
				animation[kind],
				constraints[kind],
				`${label} ${kind} constraint`,
				removed,
			);

		// Deform and sequence timelines: skin -> slot -> attachment.
		for (const key of ["attachments", "deform"]) {
			const bySkin = animation[key];
			if (!isObject(bySkin)) continue;
			for (const [skin, bySlot] of Object.entries(bySkin)) {
				const skinAttachments = attachmentsBySkin.get(skin);
				if (!skinAttachments || !isObject(bySlot)) {
					removed.push(`${label}: skin "${skin}" not found`);
					delete bySkin[skin];
					continue;
				}
				for (const [slot, byAttachment] of Object.entries(bySlot)) {
					const existing = skinAttachments[slot];
					if (!existing || !isObject(byAttachment)) {
						removed.push(
							`${label}: slot "${slot}" not found in skin "${skin}"`,
						);
						delete bySlot[slot];
						continue;
					}
					for (const attachment of Object.keys(byAttachment))
						if (!(attachment in existing)) {
							removed.push(
								`${label}: attachment "${slot}/${attachment}" not found in skin "${skin}"`,
							);
							delete byAttachment[attachment];
						}
				}
			}
		}

		for (const key of ["drawOrder", "draworder"]) {
			const frames = animation[key];
			if (!Array.isArray(frames)) continue;
			for (const frame of frames)
				if (Array.isArray(frame?.offsets))
					frame.offsets = frame.offsets.filter((offset: Json) => {
						if (slots.has(offset?.slot)) return true;
						removed.push(
							`${label}: draw order slot "${offset?.slot}" not found`,
						);
						return false;
					});
		}

		if (Array.isArray(animation.events))
			animation.events = animation.events.filter((event: Json) => {
				if (events.has(event?.name)) return true;
				removed.push(`${label}: event "${event?.name}" not found`);
				return false;
			});
	}
}

function attachmentProblem(
	attachment: unknown,
	slot: string,
	slots: Set<string>,
	skins: Map<string, Json>,
): string | null {
	if (!isObject(attachment)) return "is not valid";
	if (
		attachment.type === "clipping" &&
		attachment.end !== undefined &&
		!slots.has(attachment.end)
	)
		return `ends at slot "${attachment.end}", which was not found`;
	if (attachment.type === "linkedmesh") {
		const skin = skins.get(attachment.skin ?? "default");
		if (!skin?.[slot]?.[attachment.parent])
			return `links to mesh "${attachment.parent}", which was not found`;
	}
	return null;
}

function keep(
	names: unknown,
	existing: Set<string>,
	label: string,
	removed: string[],
) {
	if (!Array.isArray(names)) return [];
	return names.filter((name) => {
		if (existing.has(name)) return true;
		removed.push(`${label} "${name}" not found`);
		return false;
	});
}

function dropKeys(
	timelines: unknown,
	existing: Set<string>,
	label: string,
	removed: string[],
) {
	if (!isObject(timelines)) return;
	for (const name of Object.keys(timelines))
		if (!existing.has(name)) {
			removed.push(`${label} "${name}" not found`);
			delete timelines[name];
		}
}
