// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { defineStore } from "pinia";
import { platform } from "../backends";
import { onScopeDispose, ref, shallowRef, watch } from "vue";
import { useUIStore } from "./ui";
import { errorText, useLogger } from "../composables/useLogger";
import type { DatingScene } from "../types/dating";
import { apiFetch } from "../utils/api";

type Scenes = { [key: string]: DatingScene };

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FRESH = 15 * 60 * 1000;
const RETRY = 30 * 1000;

export const useDatingScenesStore = defineStore("datingScenes", () => {
	const { logMessage } = useLogger();
	const uiStore = useUIStore();

	const scenes = shallowRef<Scenes>({});
	const loading = ref(false);
	const cacheKey = "DATING_SCENES_CACHE";

	let pending: Promise<void> | null = null;
	let expiration: ReturnType<typeof setTimeout> | undefined;
	let fetchedAt = 0;
	let requested = false;
	let freeOnly: boolean | undefined;

	function setScenes(value: Scenes) {
		if (JSON.stringify(value) !== JSON.stringify(scenes.value))
			scenes.value = value;
	}

	function clearCache() {
		clearTimeout(expiration);
		freeOnly = undefined;
		setScenes({});
		try {
			localStorage.removeItem(cacheKey);
		} catch (error) {
			logMessage("Could not clear saved dating interactions", "warning", { Error: errorText(error) });
		}
	}

	function refetchAt(time: number) {
		clearTimeout(expiration);
		expiration = setTimeout(
			() => {
				load(true).catch((error) => {
					clearCache();
					refetchAt(Date.now() + RETRY);
					logMessage("Could not refresh dating interactions", "warning", {
						Error: errorText(error),
						"Retry in": `${RETRY / 1000} seconds`,
					});
				});
			},
			Math.max(0, time - Date.now()),
		);
	}

	function isFresh() {
		const age = Date.now() - fetchedAt;

		return age >= 0 && age < FRESH;
	}

	function readCache(machineId: string, version: string) {
		try {
			const cache = JSON.parse(localStorage.getItem(cacheKey) ?? "null");
			const expiresAt = Date.parse(cache?.expires_at);

			if (cache?.machine_id === machineId && expiresAt > Date.now()) {
				setScenes(cache.scenes);
				if (cache.version === version) fetchedAt = cache.fetched_at ?? 0;
				freeOnly = cache.free_only;
				logMessage("Using saved dating interactions", "info", {
					Datings: Object.keys(cache.scenes ?? {}).length,
					"Valid until": new Date(expiresAt),
				});
				refetchAt(Math.min(expiresAt, Date.now() + WEEK));
			} else {
				clearCache();
			}
		} catch (error) {
			clearCache();
			logMessage("Could not read saved dating interactions", "warning", { Error: errorText(error) });
		}
	}

	function load(force = false): Promise<void> {
		requested = true;
		if (pending)
			return force
				? pending.catch(() => {}).then(() => load(true))
				: pending;
		if (!force && isFresh()) return Promise.resolve();

		loading.value = true;
		pending = (async () => {
			const machineId = await uiStore.loadMachineId();

			const version = await platform.getVersion();

			if (!fetchedAt) readCache(machineId, version);
			if (!force && isFresh()) return;

			const response = await apiFetch(
				"/datings",
				{
					cache: "no-store",
					headers: {
						"X-Machine-ID": machineId,
						"X-Preview-Version": version,
					},
				},
			);

			if (response.status === 401 || response.status === 403) {
				fetchedAt = Date.now();
				clearCache();
				logMessage("Server gave no dating access", "warning", {
					Status: response.status,
					Supporter: uiStore.isSupporter,
				});
				return;
			}

			if (!response.ok) throw new Error(`Server returned ${response.status}`);

			const data = await response.json();
			fetchedAt = Date.now();

			const value: Scenes =
				(data && typeof data.scenes === "object" ? data.scenes : data) ??
				{};

			const expiresAt = Math.min(
				Date.now() + WEEK,
				data.expires_at === undefined
					? Infinity
					: Date.parse(data.expires_at),
			);

			if (!Number.isFinite(expiresAt)) {
				throw new Error("Invalid dating cache expiration");
			}

			if (expiresAt <= Date.now()) {
				clearCache();
				refetchAt(Date.now() + RETRY);
				logMessage("Free dating interactions already ended", "warning", {
					"Server end time": data.expires_at,
					"Retry in": `${RETRY / 1000} seconds`,
				});
				return;
			}

			setScenes(value);
			freeOnly = !!data && typeof data.scenes === "object";
			logMessage("Dating interactions loaded", "success", {
				Datings: Object.keys(value).length,
				Access: freeOnly ? "Free datings only" : "All datings",
				Supporter: uiStore.isSupporter,
				"Valid until": expiresAt < Date.now() + WEEK ? new Date(expiresAt) : null,
			});
			refetchAt(expiresAt);

			try {
				localStorage.setItem(
					cacheKey,
					JSON.stringify({
						machine_id: machineId,
						version,
						fetched_at: fetchedAt,
						free_only: freeOnly,
						expires_at: new Date(expiresAt).toISOString(),
						scenes: scenes.value,
					}),
				);
			} catch (error) {
				logMessage("Could not save dating interactions", "warning", { Error: errorText(error) });
			}
		})().finally(() => {
			pending = null;
			loading.value = false;
		});

		return pending;
	}

	function refresh() {
		fetchedAt = 0;
		return requested ? load(true) : Promise.resolve();
	}

	// datings saved before supporter access changed are the wrong set, so fetch them again
	watch(
		() => uiStore.isSupporter,
		async (supporter) => {
			await pending?.catch(() => {});
			if (freeOnly === !supporter) return;
			refresh().catch((error) =>
				logMessage("Could not refresh dating interactions", "warning", { Error: errorText(error) }),
			);
		},
	);

	onScopeDispose(() => clearTimeout(expiration));

	return { scenes, loading, load, refresh };
});
