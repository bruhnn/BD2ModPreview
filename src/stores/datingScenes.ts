import { defineStore } from "pinia";
import { platform } from "../backends";
import { onScopeDispose, shallowRef, watch } from "vue";
import { useUIStore } from "./ui";
import { errorText, useLogger } from "../composables/useLogger";
import type { DatingScene } from "../types/dating";

type Scenes = { [key: string]: DatingScene };

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FRESH = 5 * 60 * 1000;
const RETRY = 30 * 1000;

export const useDatingScenesStore = defineStore("datingScenes", () => {
	const { logMessage } = useLogger();
	const uiStore = useUIStore();

	const scenes = shallowRef<Scenes>({});
	const cacheKey = "DATING_SCENES_CACHE";

	let pending: Promise<void> | null = null;
	let expiration: ReturnType<typeof setTimeout> | undefined;
	let nextRefetch = Infinity;
	let fetchedAt = 0;
	let requested = false;

	function setScenes(value: Scenes) {
		if (JSON.stringify(value) !== JSON.stringify(scenes.value))
			scenes.value = value;
	}

	function clearCache() {
		clearTimeout(expiration);
		nextRefetch = Infinity;
		setScenes({});
		try {
			localStorage.removeItem(cacheKey);
		} catch (error) {
			logMessage("Could not clear saved dating interactions", "warning", { Error: errorText(error) });
		}
	}

	function refetchAt(time: number) {
		clearTimeout(expiration);
		nextRefetch = time;
		expiration = setTimeout(
			() => {
				nextRefetch = Infinity;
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

	function readCache(machineId: string) {
		try {
			const cache = JSON.parse(localStorage.getItem(cacheKey) ?? "null");
			const expiresAt = Date.parse(cache?.expires_at);

			if (cache?.machine_id === machineId && expiresAt > Date.now()) {
				setScenes(cache.scenes);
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

	function unlockEnd() {
		const end = uiStore.unlockEndsAt;
		return end !== null && end > Date.now() ? end : Infinity;
	}

	function load(force = false): Promise<void> {
		requested = true;
		if (pending)
			return force
				? pending.catch(() => {}).then(() => load(true))
				: pending;
		if (!force && Date.now() - fetchedAt < FRESH) return Promise.resolve();

		pending = (async () => {
			const machineId = await uiStore.loadMachineId();

			if (!fetchedAt) readCache(machineId);

			const response = await fetch(
				"https://shy-waterfall-2797.bruhnn.workers.dev/datings",
				{
					cache: "no-store",
					headers: {
						"X-Machine-ID": machineId,
						"X-Preview-Version": await platform.getVersion(),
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
				unlockEnd(),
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
			const freeOnly = !!data && typeof data.scenes === "object";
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
						expires_at: new Date(expiresAt).toISOString(),
						scenes: scenes.value,
					}),
				);
			} catch (error) {
				logMessage("Could not save dating interactions", "warning", { Error: errorText(error) });
			}
		})().finally(() => {
			pending = null;
		});

		return pending;
	}

	function refresh() {
		fetchedAt = 0;
		return requested ? load(true) : Promise.resolve();
	}

	watch(
		() => uiStore.unlockEndsAt,
		() => {
			const end = unlockEnd();
			if (requested && end < nextRefetch) refetchAt(end);
		},
	);

	onScopeDispose(() => clearTimeout(expiration));

	return { scenes, load, refresh };
});
