<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ImageOff } from '@lucide/vue'
import { characterFile, THUMBNAILS } from '../utils/characterCache'

const props = defineProps<{ path: string; alt: string }>()
const src = ref('')

watch(() => props.path, async (path, _, onCleanup) => {
	src.value = ''
	if (!path.startsWith(THUMBNAILS)) {
		src.value = path
		return
	}

	let disposed = false
	let objectUrl: string | undefined
	onCleanup(() => {
		disposed = true
		if (objectUrl) URL.revokeObjectURL(objectUrl)
	})
	const file = await characterFile(path).catch(() => null)
	if (!disposed && file) {
		objectUrl = URL.createObjectURL(file)
		src.value = objectUrl
	}
}, { immediate: true })
</script>

<template>
	<img v-if="src" :src="src" :alt="alt" draggable="false" @error="src = ''" />
	<div v-else class="thumbnail-fallback"><ImageOff :size="24" /></div>
</template>

<style scoped>
.thumbnail-fallback {
	display: grid;
	place-items: center;
	background: var(--surface-input);
	color: var(--text-secondary);
}
</style>
