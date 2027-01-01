<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Download, SearchCheck, Trash2 } from '@lucide/vue'
import { characterFile, checkPreview, clearCharacterCache } from '../utils/characterCache'
import { fileName } from '../composables/previewErrors'

const props = defineProps<{ urls: string[] }>()
const { t } = useI18n()
const busy = ref(false)
const completed = ref(0)
const missing = ref<string[]>([])
const status = ref('')
const confirming = ref(false)
let controller: AbortController | undefined

const message = computed(() => status.value && t('characterList.offline.' + status.value, {
	done: completed.value, total: props.urls.length, count: missing.value.length,
}))

watch(() => props.urls, () => {
	controller?.abort()
	status.value = ''
	missing.value = []
})
onUnmounted(() => controller?.abort())

async function run(download: boolean) {
	if (busy.value) return
	busy.value = true
	confirming.value = false
	completed.value = 0
	missing.value = []
	status.value = download ? 'downloading' : 'checking'
	controller = new AbortController()
	const { signal } = controller
	const queue = props.urls.values()
	const getFile = download ? (url: string) => characterFile(url, signal) : undefined

	async function worker() {
		for (const url of queue) {
			if (signal.aborted) return
			try {
				const ready = await checkPreview(url, getFile)
				if (signal.aborted) return
				if (!ready) missing.value.push(fileName(url))
			} catch (error) {
				if (signal.aborted) return
				if (error instanceof DOMException || !download) {
					status.value = 'storageError'
					controller?.abort()
					return
				}
				missing.value.push(fileName(url))
			}
			completed.value++
		}
	}

	try {
		await Promise.all([worker(), worker(), worker()])
		if (!signal.aborted) status.value = missing.value.length ? 'missing' : 'ready'
	} finally {
		busy.value = false
		controller = undefined
	}
}

function cancel() {
	status.value = 'stopped'
	controller?.abort()
}

async function clear() {
	if (!confirming.value) {
		confirming.value = true
		return
	}
	confirming.value = false
	try {
		await clearCharacterCache()
		missing.value = []
		status.value = 'cleared'
	} catch {
		status.value = 'storageError'
	}
}
</script>

<template>
	<details class="offline" @toggle="confirming = false">
		<summary>
			{{ t('characterList.offline.title') }}
			<span role="status">{{ message }}</span>
		</summary>
		<p>{{ t('characterList.offline.scope') }}</p>
		<ul v-if="status === 'missing'" class="missing">
			<li v-for="name in missing" :key="name">{{ name }}</li>
		</ul>
		<progress v-if="busy" :value="completed" :max="urls.length" :aria-label="message" />
		<div class="actions">
			<button v-if="busy" type="button" @click="cancel">{{ t('characterList.offline.stop') }}</button>
			<template v-else>
				<button type="button" :disabled="!urls.length" @click="run(true)">
					<Download :size="14" />{{ t('characterList.offline.download') }}
				</button>
				<button type="button" :disabled="!urls.length" @click="run(false)">
					<SearchCheck :size="14" />{{ t('characterList.offline.check') }}
				</button>
				<button type="button" @click="clear" @blur="confirming = false">
					<Trash2 :size="14" />{{ t(confirming ? 'characterList.offline.confirm' : 'characterList.offline.clear') }}
				</button>
			</template>
		</div>
	</details>
</template>

<style scoped>
.offline {
	margin-top: 8px;
	padding: 8px;
	background: var(--surface-panel);
	border: 1px solid var(--border-default);
	border-radius: 6px;
	font-size: 12px;
	line-height: 16px;
}

summary {
	cursor: pointer;
}

summary span {
	margin-left: 6px;
	color: var(--accent);
	font-variant-numeric: tabular-nums;
}

p {
	margin: 6px 0;
	color: var(--text-secondary);
}

.missing {
	max-height: 64px;
	overflow: auto;
	margin-bottom: 6px;
	color: var(--warning);
	font-family: var(--font-mono);
	overflow-wrap: anywhere;
}

progress {
	width: 100%;
	accent-color: var(--accent);
}

.actions, button {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 6px;
}

button {
	padding: 5px 8px;
	font: inherit;
	color: inherit;
	background: var(--surface-input);
	border: 1px solid var(--border-default);
	border-radius: 4px;
	cursor: pointer;
}

button:hover {
	background: var(--state-hover);
}
</style>
