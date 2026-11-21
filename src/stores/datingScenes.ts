import { defineStore } from "pinia";
import { platform } from "../backends";
import { onScopeDispose, shallowRef, watch } from "vue";
import { useUIStore } from "./ui";
import { useLogger } from "../composables/useLogger";
import type { DatingScene } from "../types/dating";

type Scenes = { [key: string]: DatingScene };

const WEEK = 7 * 24 * 60 * 60 * 1000;
const FRESH = 5 * 60 * 1000;
const RETRY = 30 * 1000;

export const useDatingScenesStore = defineStore("datingScenes", () => {
	const { logMessage } = useLogger();
	const uiStore = useUIStore();

	const scenes = shallowRef<Scenes>({});
	const full = shallowRef(false);
	const cacheKey = "DATING_SCENES_CACHE";

	let pending: Promise<void> | null = null;
	let expiration: ReturnType<typeof setTimeout> | undefined;
	let fetchedAt = 0;
	let requested = false;

	function setScenes(value: Scenes, isFull: boolean) {
		if (
			full.value !== isFull ||
			JSON.stringify(value) !== JSON.stringify(scenes.value)
		)
			scenes.value = value;
		full.value = isFull;
	}

	function clearCache() {
		clearTimeout(expiration);
		setScenes({}, false);
		try {
			localStorage.removeItem(cacheKey);
		} catch (error) {
			logMessage(`Failed to clear dating cache: ${error}`, "warning");
		}
	}

	function refetchAt(time: number) {
		clearTimeout(expiration);
		expiration = setTimeout(
			() => {
				load(true).catch((error) => {
					clearCache();
					refetchAt(Date.now() + RETRY);
					logMessage(
						`Failed to refresh dating interactions: ${error}`,
						"warning",
					);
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
				setScenes(cache.scenes, cache.full !== false);
				refetchAt(Math.min(expiresAt, Date.now() + WEEK));
			} else {
				clearCache();
			}
		} catch (error) {
			clearCache();
			logMessage(`Failed to read dating cache: ${error}`, "warning");
		}
	}

	function load(force = false) {
		if (pending) return pending;
		requested = true;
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
				return;
			}

			if (!response.ok) {
				throw new Error(
					`Failed to load dating scenes: ${response.status}`,
				);
			}

			const data = await response.json();
			fetchedAt = Date.now();

			const isFull = !(data && typeof data.scenes === "object");
			const value: Scenes = (isFull ? data : data.scenes) ?? {};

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
				return;
			}

			setScenes(value, isFull);
			refetchAt(expiresAt);

			try {
				localStorage.setItem(
					cacheKey,
					JSON.stringify({
						machine_id: machineId,
						expires_at: new Date(expiresAt).toISOString(),
						full: isFull,
						scenes: scenes.value,
					}),
				);
			} catch (error) {
				logMessage(`Failed to save dating cache: ${error}`, "warning");
			}
		})().finally(() => {
			pending = null;
		});

		return pending;
	}

	watch(
		() => uiStore.isSupporter,
		() => {
			fetchedAt = 0;
			if (!requested) return;
			load(true).catch((error) =>
				logMessage(
					`Failed to reload dating interactions: ${error}`,
					"warning",
				),
			);
		},
	);

	onScopeDispose(() => clearTimeout(expiration));

	return { scenes, full, load };
});
