// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { isElectron, platform } from "../backends";
import { useUIStore } from "../stores/ui";

export function operatingSystem() {
	const agent = navigator.userAgent;
	if (/Windows/i.test(agent)) return "Windows";
	if (/Mac OS/i.test(agent)) return "macOS";
	if (/Linux/i.test(agent)) return "Linux";
	return navigator.platform || "Unknown";
}

export function appHost() {
	if (isElectron) return "Electron";
	return import.meta.env.VITE_PREVIEW_HOST === "embedded" ? "Embedded" : "Tauri";
}

export async function appSummary(): Promise<[string, string][]> {
	const uiStore = useUIStore();
	const version = await platform.getVersion().catch(() => "Unknown");
	const machineId = await uiStore.loadMachineId().catch(() => "Unknown");

	const summary: [string, string][] = [
		["BD2 Mod Preview", version],
		["System", `${operatingSystem()} (${appHost()})`],
		["Language", uiStore.language],
		["Supporter", uiStore.isSupporter ? "Yes" : "No"],
	];
	summary.push(["Machine ID", machineId]);
	return summary;
}
