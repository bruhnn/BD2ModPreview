<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script
	setup
	lang="ts"
>
import { computed, onMounted, ref, watch } from 'vue'
import { useEventListener, useMediaQuery, useResizeObserver, useVirtualList } from '@vueuse/core'
import { Plus, Search, ChevronDown, Info, ImageOff, Heart, Sparkles } from '@lucide/vue'

import { usePreviewDrag, type PreviewDropTarget } from '../composables/usePreviewDrag'

import { RadioGroup, RadioGroupOption } from '@headlessui/vue'

import { errorText, useLogger } from '../composables/useLogger'
import { usePreviewerStore } from '../stores/previewer'
import { useCharactersStore } from '../stores/characters'
import { useDatingScenesStore } from '../stores/datingScenes'
import NoInternetState from './NoInternetState.vue'
import { useNetworkStatus } from '../composables/useNetworkStatus'
import { Character } from '../types/character'
import datingAssets from '../data/dating-assets.json'
import illustAssets from '../data/illust.json'
import { minigameCatalog, type MinigameEntry } from '../data/minigames/catalog'

import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const {
	isConnected,
	isChecking,
	checkConnection
} = useNetworkStatus()
const props = defineProps<{
	visible?: boolean
}>()

const visibleOnce = computed(() => props.visible || alreadyOpened.value)

watch(() => props.visible, (v) => {
	if (v) alreadyOpened.value = true
})

const alreadyOpened = ref(false)

const { logMessage } = useLogger()
const previewerStore = usePreviewerStore()
const charactersStore = useCharactersStore()
const datingScenesStore = useDatingScenesStore()

const draggedCharacter = ref<Character | null>(null)
type MinigameCard = MinigameEntry & { character: Character; title: string; thumbnailPath: string }
const draggedMinigame = ref<MinigameCard | null>(null)
const illustEntries = Object.entries(illustAssets).flatMap(([directory, names]) =>
	names.map(name => ({ name, path: `illust/${directory}/${name}/${name}` })),
)
type IllustEntry = typeof illustEntries[number]
const draggedIllust = ref<IllustEntry | null>(null)
const dragCard = ref({ width: 0, height: 0, x: 0, y: 0, imageWidth: '', imageHeight: '', imageTransform: '', shadow: '' })

const { isDragging, hasDragged, dragPosition, dropTarget, startDrag, moveDrag, finishDrag, cancelDrag } = usePreviewDrag(target => {
	if (isIllustTab.value && draggedIllust.value) illustClicked(draggedIllust.value, target)
	else if (draggedMinigame.value) minigameClicked(draggedMinigame.value, target)
	else if (draggedCharacter.value) characterClicked(draggedCharacter.value, target)
}, true)

watch(() => props.visible, visible => { if (!visible) cancelDrag() })

const tabs = ['standing', 'cutscene', 'dating', 'minigames', 'illust'] as const
const typeSelected = ref<typeof tabs[number]>('standing')
const isIllustTab = computed(() => typeSelected.value === 'illust')
const searchValue = ref('')
const sortValue = ref('newest')
const illustSort = ref('a-z')
const currentSort = computed({
	get: () => isIllustTab.value ? illustSort.value : sortValue.value,
	set: value => {
		if (isIllustTab.value) illustSort.value = value
		else sortValue.value = value
	},
})

// 'oldest', 'newest', 'a-z', 'z-a'

const characterTypeMap = {
	standing: { key: 'standing', image: 'character_image' },
	cutscene: { key: 'cutscene', image: 'skill_image' },
	dating: { key: 'dating_id', image: 'character_image' },
} as const

const filteredCharacters = computed(() => {
	if (typeSelected.value === 'minigames' || typeSelected.value === 'illust') return []
	const config = characterTypeMap[typeSelected.value]

	if (!config) {
		return []
	}

	if (!charactersStore.characters) {
		logMessage('Character list is not loaded yet', 'warning')
		return []
	}

	let filtered = charactersStore.characters.filter(char => char[config.key])

	if (searchValue.value.trim() !== '') {
		const searchChar = searchValue.value.toLowerCase()
		filtered = filtered.filter(char =>
			`${charactersStore.getLocalizedName(char.character_name).toLowerCase()} ${charactersStore.getLocalizedName(char.costume_name).toLowerCase()}`.includes(searchChar)
		)
	}

	if (sortValue.value === 'oldest') {
		filtered.sort((a, b) => {
			const aDate = a.release_date ? new Date(a.release_date) : new Date('9999-12-31')
			const bDate = b.release_date ? new Date(b.release_date) : new Date('9999-12-31')
			return aDate.getTime() - bDate.getTime()
		})
	} else if (sortValue.value === 'newest') {
		filtered.sort((a, b) => {
			const aDate = a.release_date ? new Date(a.release_date) : new Date('1900-01-01')
			const bDate = b.release_date ? new Date(b.release_date) : new Date('1900-01-01')

			// if release_date is "UNRELEASED", put on top
			if (a.release_date === 'UNRELEASED') return -1
			if (b.release_date === 'UNRELEASED') return 1

			return bDate.getTime() - aDate.getTime()
		})
	} else if (sortValue.value === 'a-z') {
		filtered.sort((a, b) => charactersStore.getLocalizedName(a.character_name).localeCompare(charactersStore.getLocalizedName(b.character_name)))
	} else if (sortValue.value === 'z-a') {
		filtered.sort((a, b) => charactersStore.getLocalizedName(b.character_name).localeCompare(charactersStore.getLocalizedName(a.character_name)))
	}

	return filtered
})

const GRID_GAP = 16

const isMediumScreen = useMediaQuery('(min-width: 640px)')
const isLargeScreen = useMediaQuery('(min-width: 1280px)')

const gridColumns = computed(() => {
	if (isLargeScreen.value) return 3
	if (isMediumScreen.value) return 2

	return 1
})

const characterRows = computed(() => {
	const columns = gridColumns.value
	const rows: Character[][] = []

	for (let i = 0; i < filteredCharacters.value.length; i += columns) {
		rows.push(filteredCharacters.value.slice(i, i + columns))
	}

	return rows
})

const listWidth = ref(0)

const rowHeight = computed(() => {
	const columns = gridColumns.value
	const cardSize = (listWidth.value - GRID_GAP * (columns - 1)) / columns

	return Math.max(1, cardSize) + GRID_GAP
})

const { list: visibleRows, containerProps, wrapperProps } = useVirtualList(characterRows, {
	itemHeight: () => rowHeight.value,
	overscan: 2,
})

const listScroll = containerProps.ref

useResizeObserver(listScroll, entries => {
	listWidth.value = entries[0].contentRect.width
})

const dragListenerTarget = computed(() => isDragging.value ? window : null)

useEventListener(dragListenerTarget, 'pointermove', moveDrag)
useEventListener(dragListenerTarget, 'pointerup', finishDrag)
useEventListener(dragListenerTarget, 'pointercancel', cancelDrag)

const filteredMinigames = computed(() => {
	const search = searchValue.value.trim().toLowerCase()
	const items = minigameCatalog.flatMap(game => {
		const character = charactersStore.characters.find(char => char.costume_id === game.costumeId)
		if (!character) return []

		const title = `${charactersStore.getLocalizedName(character.character_name)} - ${charactersStore.getLocalizedName(character.costume_name)}`
		const thumbnailPath = `illust_inven_char/${character.assets.character_image}`

		return `${title} ${game.name}`.toLowerCase().includes(search) ? [{ ...game, character, title, thumbnailPath }] : []
	})
	if (sortValue.value === 'a-z') items.sort((a, b) => a.title.localeCompare(b.title))
	else if (sortValue.value === 'z-a') items.sort((a, b) => b.title.localeCompare(a.title))
	else items.sort((a, b) => {
		const aDate = a.character.release_date ?? ''
		const bDate = b.character.release_date ?? ''
		return sortValue.value === 'oldest' ? aDate.localeCompare(bDate) : bDate.localeCompare(aDate)
	})
	return items
})

const illustNameOrder = new Intl.Collator(undefined, { numeric: true })
const filteredIllusts = computed(() => {
	const search = searchValue.value.trim().toLowerCase()
	const direction = illustSort.value === 'z-a' ? -1 : 1
	return illustEntries.filter(({ name }) => name.toLowerCase().includes(search))
		.sort((a, b) => direction * illustNameOrder.compare(a.name, b.name))
})

const JSDELIVR_BASE_URL = "https://cdn.jsdelivr.net/gh/bruhnn/Brown-Dust-2-Asset@master/spine-4.2"
const GITHUB_BASE_URL = 'https://raw.githubusercontent.com/bruhnn/Brown-Dust-2-Asset/refs/heads/master/spine-4.2'
const ILLUST_JSDELIVR_URL = "https://cdn.jsdelivr.net/gh/bruhnn/Brown-Dust-2-Asset@master/ui/illust"
const ILLUST_GITHUB_URL = "https://raw.githubusercontent.com/bruhnn/Brown-Dust-2-Asset/master/ui/illust"

const githubThumbnails = ref(new Set<string>())
const failedThumbnails = ref(new Set<string>())

function thumbnailUrl(path: string | undefined) {
	if (!path || failedThumbnails.value.has(path)) return ""
	const base = githubThumbnails.value.has(path) ? ILLUST_GITHUB_URL : ILLUST_JSDELIVR_URL
	return `${base}/${path}`
}

function onThumbnailError(path: string | undefined) {
	if (!path) return

	if (!githubThumbnails.value.has(path)) {
		const next = new Set(githubThumbnails.value)
		next.add(path)
		githubThumbnails.value = next
		return
	}

	const next = new Set(failedThumbnails.value)
	next.add(path)
	failedThumbnails.value = next
}

const partImages = import.meta.glob<string>('../assets/dating-parts/*.webp', { eager: true, query: '?url', import: 'default' })

const selectedParts = ref<Record<string, number>>({})

const datingParts = (character: Character) =>
	(datingAssets as Record<string, string[]>)[`illust_dating${character.dating_id}`] ?? []

const showParts = (character: Character) => typeSelected.value === 'dating' && datingParts(character).length > 1

const selectedPart = (character: Character) => selectedParts.value[character.id] ?? 0

const partImage = (part: string) => partImages[`../assets/dating-parts/${part}.webp`]

function cardImage(character: Character) {
	const image = showParts(character) && partImage(datingParts(character)[selectedPart(character)])

	return image || thumbnailUrl(getThumbnailPath(character))
}

const ENDPOINTS = {
	standing: 'char',
	cutscene: 'cutscenes',
	dating: 'illust/illust_dating'
} as const

function startCharacterDrag(event: PointerEvent, character: Character) {
	draggedMinigame.value = null
	if (event.button !== 0) return
	const card = event.currentTarget as HTMLElement
	const bounds = card.getBoundingClientRect()

	const img = card.querySelector('img')
	const image = img ? getComputedStyle(img) : null

	dragCard.value = {
		width: bounds.width, height: bounds.height,
		x: event.clientX - bounds.left, y: event.clientY - bounds.top,
		imageWidth: image?.width ?? '100%', imageHeight: image?.height ?? '100%', imageTransform: image?.transform ?? 'none',
		shadow: getComputedStyle(card).boxShadow,
	}
	draggedCharacter.value = character
	startDrag(event)
}

function getCharacterUrl(character: Character, type: keyof typeof ENDPOINTS): { skelUrl: string, atlasUrl: string, skelUrlFallback?: string, atlasUrlFallback?: string } | null {
	const endpoint = ENDPOINTS[type]

	let skelUrl
	let atlasUrl
	let filename: string | null = null

	switch (type) {
		case 'standing': {
			const filenames: Record<string, string> = {
				'060401': 'char101601/char101601',
			}
			filename = filenames[character.id] ?? `char${character.id}/char${character.id}`
			break
		}
		case 'cutscene': {
			const filenames: Record<string, string> = {
				'061092': 'cutscene_char061092_a/cutscene_char061092_a',
			}
			filename = filenames[character.id] ?? `cutscene_char${character.id}/cutscene_char${character.id}`
			break
		}
		case 'dating': {
			const skeleton = datingParts(character)[selectedPart(character)] ?? `illust_dating${character.dating_id}`
			filename = `${skeleton}/${skeleton}`
			break
		}
	}

	if (!filename) {
		logMessage("Unknown character type", "error", { Type: type, Character: character.id })
		return null
	}

	skelUrl = `${filename}.skel`
	atlasUrl = `${filename}.atlas`

	if (!skelUrl || !atlasUrl) {
		return null
	}

	return {
		skelUrl: `${JSDELIVR_BASE_URL}/${endpoint}/${skelUrl}`,
		atlasUrl: `${JSDELIVR_BASE_URL}/${endpoint}/${atlasUrl}`,
		skelUrlFallback: `${GITHUB_BASE_URL}/${endpoint}/${skelUrl}`,
		atlasUrlFallback: `${GITHUB_BASE_URL}/${endpoint}/${atlasUrl}`
	}
}

function characterClicked(char: Character, target?: PreviewDropTarget) {
	if (typeSelected.value === 'minigames' || typeSelected.value === 'illust') return
	const urls = getCharacterUrl(char, typeSelected.value)

	if (!urls) {
		logMessage("This character has no files for the selected type", "error", { Character: char.id, Type: typeSelected.value })
		return
	}

	const title = t('preview.originalTitle', { character: charactersStore.getLocalizedName(char.character_name), costume: charactersStore.getLocalizedName(char.costume_name) })
	const source = {
		type: "url" as const,
		skeletonUrl: urls.skelUrl,
		atlasUrl: urls.atlasUrl,
		skeletonUrlFallback: urls.skelUrlFallback,
		atlasUrlFallback: urls.atlasUrlFallback,
	}
	if (target) previewerStore.openDroppedPreview(title, source, target)
	else previewerStore.openPreview(title, source)
}

function getThumbnailPath(character: Character) {
	if (typeSelected.value === 'minigames' || typeSelected.value === 'illust') return ""

	const imageKey = characterTypeMap[typeSelected.value]
	const file = imageKey ? character.assets[imageKey.image] : ""

	if (!imageKey || !file) {
		logMessage("Character image is missing", "warning", { Character: character.id, Type: typeSelected.value })
		return "illust_simple_char/illust_simple_char000201_2.png"
	}

	if (imageKey.key === "cutscene") {
		return `illust_skill_char/${file}`
	}

	return `illust_inven_char/${file}`
}

function openOnlinePreview(title: string, skeleton: string, atlas: string, target?: PreviewDropTarget, initialAnimation?: string) {
	const source = {
		type: 'url' as const,
		initialAnimation,
		skeletonUrl: `${JSDELIVR_BASE_URL}/${skeleton}`,
		atlasUrl: `${JSDELIVR_BASE_URL}/${atlas}`,
		skeletonUrlFallback: `${GITHUB_BASE_URL}/${skeleton}`,
		atlasUrlFallback: `${GITHUB_BASE_URL}/${atlas}`,
	}
	if (target) previewerStore.openDroppedPreview(title, source, target)
	else previewerStore.openPreview(title, source)
}

function minigameClicked(game: MinigameCard, target?: PreviewDropTarget) {
	openOnlinePreview(`${game.title} - ${game.name}`, game.skeleton, game.atlas, target, game.animation)
}

function illustClicked({ name, path }: IllustEntry, target?: PreviewDropTarget) {
	openOnlinePreview(name, `${path}.skel`, `${path}.atlas`, target)
}

function startIllustDrag(event: PointerEvent, illust: IllustEntry) {
	if (event.button !== 0) return
	draggedIllust.value = illust
	startDrag(event)
}

function startMinigameDrag(event: PointerEvent, game: MinigameCard) {
	if (event.button !== 0) return
	const card = event.currentTarget as HTMLElement
	const bounds = card.getBoundingClientRect()

	const img = card.querySelector('img')
	const image = img ? getComputedStyle(img) : null

	dragCard.value = {
		width: bounds.width, height: bounds.height,
		x: event.clientX - bounds.left, y: event.clientY - bounds.top,
		imageWidth: image?.width ?? '100%', imageHeight: image?.height ?? '100%', imageTransform: image?.transform ?? 'none',
		shadow: getComputedStyle(card).boxShadow,
	}
	draggedCharacter.value = null
	draggedMinigame.value = game
	startDrag(event)
}

watch(typeSelected, (type, previous) => {
	cancelDrag()
	if (type === 'illust' || previous === 'illust') listScroll.value?.scrollTo(0, 0)
})

watch(() => props.visible && typeSelected.value === 'dating', open => {
	if (open) datingScenesStore.load().catch(error => logMessage('Could not load dating interactions', 'warning', { Error: errorText(error) }))
}, { immediate: true })

const isPlayable = (character: Character) => !!datingScenesStore.scenes[`illust_dating${character.dating_id}`]

const showInteractive = (character: Character) => typeSelected.value === 'dating' && isPlayable(character)

const UPDATED_DATE = '2026-12-03'
const UPDATED_DAYS = 7

const updatedCostumes: Record<string, string[]> = {
	standing: ['061492'],
	cutscene: ['061492', '065193'],
	dating: ['061492', '065193'],
}

const updatedUntil = Date.parse(UPDATED_DATE) + UPDATED_DAYS * 24 * 60 * 60 * 1000

const showUpdated = (character: Character) => {
	if (Date.now() >= updatedUntil) return false

	return !!updatedCostumes[typeSelected.value]?.includes(character.costume_id)
}

onMounted(async () => {
	await checkConnection()
})
</script>

<template>
	<div class="characters-list">
		<Teleport to="body">
			<div v-if="isDragging && dropTarget" class="preview-drop-target" :style="{
				left: dropTarget.left + 'px', top: dropTarget.top + 'px',
				width: dropTarget.width + 'px', height: dropTarget.height + 'px',
			}" aria-hidden="true">
				<Plus :size="16" />
			</div>
			<div v-if="isDragging && hasDragged && draggedCharacter" class="character-drag-indicator character-ghost"
				:style="{
					left: dragPosition.x - dragCard.x + 'px', top: dragPosition.y - dragCard.y + 'px',
					width: dragCard.width + 'px', height: dragCard.height + 'px', boxShadow: dragCard.shadow,
				}" aria-hidden="true">
				<img v-if="cardImage(draggedCharacter)" :src="cardImage(draggedCharacter)"
					alt="" draggable="false" class="ghost-image"
					:style="{ width: dragCard.imageWidth, height: dragCard.imageHeight, transform: dragCard.imageTransform }" />
				<div v-else class="ghost-image thumbnail-fallback"
					:style="{ width: dragCard.imageWidth, height: dragCard.imageHeight }"><ImageOff :size="24" /></div>
				<div class="character-caption">
					<h3 class="character-name">{{ charactersStore.getLocalizedName(draggedCharacter.character_name) }}</h3>
					<p class="character-costume">{{ charactersStore.getLocalizedName(draggedCharacter.costume_name) }}</p>
				</div>
			</div>
			<div v-if="isDragging && hasDragged && draggedMinigame" class="character-drag-indicator character-ghost"
				:style="{
					left: dragPosition.x - dragCard.x + 'px', top: dragPosition.y - dragCard.y + 'px',
					width: dragCard.width + 'px', height: dragCard.height + 'px', boxShadow: dragCard.shadow,
				}" aria-hidden="true">
				<img v-if="thumbnailUrl(draggedMinigame.thumbnailPath)" :src="thumbnailUrl(draggedMinigame.thumbnailPath)"
					alt="" draggable="false" class="ghost-image"
					:style="{ width: dragCard.imageWidth, height: dragCard.imageHeight, transform: dragCard.imageTransform }" />
				<div v-else class="ghost-image thumbnail-fallback"
					:style="{ width: dragCard.imageWidth, height: dragCard.imageHeight }"><ImageOff :size="24" /></div>
				<div class="character-caption">
					<h3 class="character-name">{{ draggedMinigame.title }}</h3>
					<p class="character-costume">{{ draggedMinigame.name }}</p>
				</div>
			</div>
			<div v-if="isIllustTab && isDragging && hasDragged && draggedIllust"
				class="character-drag-indicator character-ghost illust-entry"
				:style="{ left: dragPosition.x + 12 + 'px', top: dragPosition.y + 12 + 'px' }" aria-hidden="true">
				{{ draggedIllust.name }}
			</div>
		</Teleport>
		<div class="characters-tabs">
			<RadioGroup v-model="typeSelected">
				<div class="tabs-row">
					<RadioGroupOption v-for="tab in tabs" :key="tab" :value="tab"
						v-slot="{ checked }" class="tab-option">
						<button class="tab-button" :class="{
							selected: checked,
						}">
							{{ t(`characterList.tabs.${tab}`) }}
						</button>
					</RadioGroupOption>
				</div>
			</RadioGroup>
		</div>

		<div class="characters-content">
			<!-- header -->
			<div>
				<div class="character-filters">
					<div class="search-field">
						<div class="search-icon">
							<Search :size="24" />
						</div>
						<input :disabled="!isConnected" type="search" v-model="searchValue"
							:placeholder="t(isIllustTab ? 'characterList.searchIllust' : 'characterList.searchPlaceholder')" class="search-input" />
					</div>
					<div class="sort-field">
						<select v-model="currentSort" :disabled="!isConnected" class="sort-select">
							<option v-if="!isIllustTab" value="newest">{{ t('characterList.sort.newest') }}</option>
							<option v-if="!isIllustTab" value="oldest">{{ t('characterList.sort.oldest') }}</option>
							<option value="a-z">{{ t('characterList.sort.a_z') }}</option>
							<option value="z-a">{{ t('characterList.sort.z_a') }}</option>
						</select>
						<div class="sort-arrow">
							<ChevronDown :size="20" class="sort-icon" />
						</div>
					</div>
				</div>
				<div v-if="!isIllustTab" class="search-hint">
					<p class="search-hint-text">
						<Info class="hint-icon" />
						{{ t('characterList.information') }}
					</p>
				</div>
			</div>

			<div ref="listScroll" class="character-scroll scrollbar" @scroll="containerProps.onScroll">
				<NoInternetState v-if="!isConnected" :is-checking="isChecking" @check-connection="checkConnection" />

				<template v-else-if="isIllustTab">
					<div v-if="!filteredIllusts.length" class="characters-empty">{{ t('characterList.noIllustFound') }}</div>
					<div v-else class="illust-list">
						<button v-for="illust in filteredIllusts" :key="illust.name" type="button"
							class="character-card illust-entry" :title="illust.name"
							:class="{ dragging: isDragging && hasDragged && draggedIllust?.name === illust.name }"
							@click="(!hasDragged || $event.detail === 0) && illustClicked(illust)"
							@pointerdown="startIllustDrag($event, illust)" @keydown.esc="cancelDrag">
							{{ illust.name }}
						</button>
					</div>
				</template>

				<template v-else-if="typeSelected === 'minigames'">
					<div v-if="!filteredMinigames.length" class="characters-empty">{{ t('characterList.noCharactersFound') }}</div>
					<div v-else class="character-grid">
						<div v-for="game in filteredMinigames" :key="game.id" class="character-card"
							:class="{ dragging: isDragging && hasDragged && draggedMinigame?.id === game.id }"
							role="button" tabindex="0" @click="!hasDragged && minigameClicked(game)"
							@keydown.enter.prevent="minigameClicked(game)" @keydown.space.prevent="minigameClicked(game)"
							@pointerdown.prevent="startMinigameDrag($event, game)"
							@keydown.esc="cancelDrag" @dragstart.prevent>
							<template v-if="visibleOnce">
								<img v-if="thumbnailUrl(game.thumbnailPath)" loading="lazy" draggable="false"
									:src="thumbnailUrl(game.thumbnailPath)" :alt="game.title" class="character-image"
									@error="onThumbnailError(game.thumbnailPath)" />
								<div v-else class="character-image thumbnail-fallback"><ImageOff :size="24" /></div>
							</template>
							<div class="character-caption">
								<h3 class="character-name">{{ game.title }}</h3>
								<p class="character-costume">{{ game.name }}</p>
							</div>
						</div>
					</div>
				</template>

				<div v-else-if="!charactersStore.characters" class="characters-empty">
					{{ t('characterList.loadingCharacters') }}
				</div>

				<div v-else-if="filteredCharacters.length === 0" class="characters-empty">
					{{ t('characterList.noCharactersFound') }}
				</div>

				<div v-else class="sort-field" :style="wrapperProps.style">
					<div v-for="row in visibleRows" :key="row.index" class="character-grid character-row">
						<div v-for="character in row.data" :key="character.id"
							@click="!hasDragged && characterClicked(character)"
							@pointerdown.prevent="startCharacterDrag($event, character)"
							@keydown.esc="cancelDrag" @dragstart.prevent
							:class="{ dragging: isDragging && hasDragged && draggedCharacter?.id === character.id }"
							class="character-card">
							<template v-if="visibleOnce">
								<img v-if="cardImage(character)" loading="lazy" draggable="false"
									:src="cardImage(character)"
									:alt="charactersStore.getLocalizedName(character.character_name)" class="character-image"
									@error="onThumbnailError(getThumbnailPath(character))" />
								<div v-else class="character-image thumbnail-fallback"><ImageOff :size="24" /></div>
							</template>

							<span v-if="(typeSelected === 'standing' || typeSelected === 'cutscene') && character.dating_id"
								class="dating-heart" :title="t('characterList.hasDating')" :aria-label="t('characterList.hasDating')">
								<Heart :size="12" fill="currentColor" aria-hidden="true" />
							</span>

							<div v-if="showParts(character)" class="part-picker">
								<button v-for="(part, index) in datingParts(character)" :key="part" type="button" class="part-option"
									:title="t('preview.datingPart', { number: index + 1 })"
									:aria-label="t('preview.datingPart', { number: index + 1 })"
									:aria-pressed="selectedPart(character) === index" @pointerdown.stop
									@click.stop="selectedParts[character.id] = index">
									<img v-if="partImage(part)" :src="partImage(part)" alt="" draggable="false" />
									<template v-else>{{ index + 1 }}</template>
								</button>
							</div>

							<div class="character-caption">
								<h3 class="character-name">{{ charactersStore.getLocalizedName(character.character_name) }}</h3>
								<p class="character-costume">{{ charactersStore.getLocalizedName(character.costume_name) }}</p>
								<span v-if="showInteractive(character)" class="dating-badge dating-chip"
									:title="t('characterList.interactiveHint')">
									<Heart :size="11" fill="currentColor" aria-hidden="true" />{{ t('characterList.interactive') }}
								</span>
								<span v-if="showUpdated(character)" class="dating-badge dating-chip updated-chip"
									:title="t('characterList.updatedHint')">
									<Sparkles :size="11" fill="currentColor" aria-hidden="true" />{{ t('characterList.updated') }}
								</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>
<style scoped>
.characters-list {
	height: 100%;
	display: flex;
	flex-direction: column;
	background: var(--surface-app);
	color: var(--text-primary);
}

.character-ghost {
	user-select: none;
	overflow: hidden;
	border-radius: 8px;
	background: var(--surface-panel);
	opacity: .6;
}

.ghost-image,
.character-image {
	flex: 1;
	object-fit: cover;
}

.character-image {
	width: 100%;
	aspect-ratio: 1;
}

.thumbnail-fallback {
	display: grid;
	place-items: center;
	background: var(--surface-input);
	color: var(--text-secondary);
}

.character-caption {
	container-type: inline-size;
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	background: linear-gradient(to top, rgb(0 0 0 / .8), transparent);
	padding: 32px 12px 12px;
}

.character-name {
	font-weight: 700;
	color: white;
}

.character-costume {
	font-size: 14px;
	line-height: 20px;
	color: rgb(255 255 255 / .8);
}

.characters-tabs {
	container-type: inline-size;
	display: flex;
	gap: 8px;
	flex-direction: column;
	margin-bottom: 8px;
	flex-shrink: 0;
}

.tabs-row {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(116px, 100%), 1fr));
	background: color-mix(in srgb, var(--surface-panel) 60%, transparent);
	padding: 16px 8px;
	gap: 4px;
	flex-shrink: 0;
}

.tab-button {
	cursor: pointer;
	width: 100%;
	border-radius: 8px;
	padding: 10px 8px;
	white-space: nowrap;
	font-size: 14px;
	font-weight: 500;
	line-height: 20px;
	color: var(--text-secondary);
}

.tab-button:hover {
	background: color-mix(in srgb, var(--state-hover) 70%, transparent);
}

.tab-button:focus {
	outline: none;
	box-shadow: 0 0 0 2px var(--surface-panel), 0 0 0 4px var(--accent);
}

.tab-button:active {
	outline: none;
	box-shadow: none;
}

.tab-button.selected {
	background: var(--surface-card);
	color: var(--text-primary);
	box-shadow: 0 1px 3px rgb(0 0 0 / .1), 0 1px 2px -1px rgb(0 0 0 / .1);
}

.tab-button.selected:hover {
	background: color-mix(in srgb, var(--state-hover) 50%, transparent);
}

.characters-content {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-height: 0;
	padding: 0 8px;
	gap: 16px;
}

.character-filters {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.search-field {
	position: relative;
	flex-shrink: 0;
	flex: 1;
}

.search-icon {
	position: absolute;
	top: 0;
	bottom: 0;
	left: 0;
	padding-left: 12px;
	display: flex;
	align-items: center;
	pointer-events: none;
}

.search-input {
	width: 100%;
	padding: 12px 16px 12px 40px;
}

.search-input,
.sort-select {
	background: var(--surface-input);
	border: 1px solid var(--border-default);
	border-radius: 8px;
	color: var(--text-primary);
	transition: background-color 200ms, border-color 200ms, box-shadow 200ms;
}

.search-input::placeholder {
	color: var(--text-muted);
}

.search-input:focus,
.sort-select:focus {
	outline: none;
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 50%, transparent);
	border-color: color-mix(in srgb, var(--accent) 50%, transparent);
}

.search-input:hover,
.sort-select:hover {
	background: var(--state-hover);
}

.sort-field {
	position: relative;
}

.sort-select {
	appearance: none;
	padding: 12px 40px 12px 16px;
	cursor: pointer;
	min-width: 120px;
}

.sort-arrow {
	position: absolute;
	top: 0;
	bottom: 0;
	right: 0;
	padding-right: 12px;
	display: flex;
	align-items: center;
	pointer-events: none;
}

.sort-icon {
	color: var(--text-secondary);
}

.search-hint {
	margin-top: 8px;
	padding: 8px;
	background: color-mix(in srgb, var(--surface-panel) 40%, transparent);
	border: 1px solid color-mix(in srgb, var(--border-default) 30%, transparent);
	border-radius: 6px;
}

.search-hint-text {
	font-size: 12px;
	line-height: 16px;
	color: var(--text-secondary);
	display: flex;
	align-items: center;
}

.hint-icon {
	width: 16px;
	height: 16px;
	margin-right: 6px;
	color: var(--accent);
}

.character-scroll {
	overflow-y: auto;
	flex: 1;
	min-height: 0;
	padding-right: 4px;
	padding-bottom: 16px;
	user-select: none;
}

.character-scroll:focus {
	outline: none;
}

.characters-empty {
	text-align: center;
	color: var(--text-secondary);
}

.illust-list {
	display: grid;
	gap: 6px;
}

.illust-entry {
	padding: 10px 12px;
	text-align: left;
	white-space: nowrap;
	text-overflow: ellipsis;
	touch-action: pan-y;
}

.character-grid {
	display: grid;
	grid-template-columns: repeat(1, minmax(0, 1fr));
	gap: 16px;
}

@media (min-width: 640px) {
	.character-grid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (min-width: 1280px) {
	.character-grid {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
}

.character-card {
	position: relative;
	cursor: pointer;
	user-select: none;
	overflow: hidden;
	border-radius: 8px;
	background: var(--surface-panel);
	box-shadow: 0 4px 6px -1px rgb(0 0 0 / .1), 0 2px 4px -2px rgb(0 0 0 / .1);
	transition: box-shadow 300ms ease-in-out, opacity 300ms ease-in-out;
}

.character-row {
	margin-bottom: 16px;
}

.character-card:hover {
	box-shadow: 0 20px 25px -5px rgb(0 0 0 / .1), 0 8px 10px -6px rgb(0 0 0 / .1);
}

.character-card.dragging {
	opacity: .6;
}

.character-image {
	transition: transform 300ms ease-in-out;
}

.character-card:hover .character-image {
	transform: scale(1.15);
}

.preview-drop-target {
	position: fixed;
	z-index: 200;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
	border: 1px solid var(--accent);
	border-radius: 4px;
	background: var(--surface-popover);
	color: var(--accent);
}

.dating-heart {
	position: absolute;
	top: 8px;
	right: 8px;
	z-index: 1;
	display: flex;
	color: #f472b6;
	filter: drop-shadow(0 1px 2px rgb(0 0 0 / .6));
}

.part-picker {
	position: absolute;
	top: 8px;
	right: 8px;
	z-index: 1;
	display: grid;
	gap: 6px;
	width: clamp(30px, 21%, 46px);
}

.part-option {
	display: grid;
	place-items: center;
	overflow: hidden;
	aspect-ratio: 1;
	padding: 0;
	border: 0;
	border-radius: 6px;
	background: var(--surface-card);
	color: var(--text-primary);
	font-size: 13px;
	font-weight: 600;
	cursor: pointer;
}

.part-option img {
	width: 100%;
	height: 100%;
	opacity: .6;
	transition: opacity 150ms ease-out;
}

.part-option:hover img,
.part-option[aria-pressed="true"] img {
	opacity: 1;
}

.part-option[aria-pressed="true"] {
	box-shadow: 0 0 0 2px var(--accent);
}

.part-option:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.dating-badge {
	position: relative;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	overflow: hidden;
	background: linear-gradient(90deg, #f472b6, #db2777);
	color: #fff;
	font-size: 11px;
	font-weight: 700;
	white-space: nowrap;
}

.dating-badge::after {
	content: "";
	position: absolute;
	inset: 0;
	background: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / .55) 50%, transparent 70%);
	translate: -110% 0;
	pointer-events: none;
}

/* .character-card:hover .dating-badge::after {
	animation: dating-shine .9s ease-in-out;	
} */

@keyframes dating-shine {
	0% { translate: -110% 0; }
	100% { translate: 110% 0; }
}

@media (prefers-reduced-motion: reduce) {
	.dating-badge::after { animation: none; }
}

.dating-chip {
	margin-top: 6px;
	height: 20px;
	padding: 0 12px 0 8px;
	clip-path: polygon(0 0, 100% 0, calc(100% - 7px) 50%, 100% 100%, 0 100%);
}

.updated-chip {
	background: linear-gradient(90deg, #60a5fa, #2563eb);
}

@container (min-width: 178px) {
	.dating-chip + .updated-chip {
		margin-left: -7px;
		padding-left: 14px;
		background: linear-gradient(90deg, #818cf8, #60a5fa 25%, #2563eb);
		clip-path: polygon(7px 0, 100% 0, calc(100% - 7px) 50%, 100% 100%, 7px 100%, 0 50%);
	}
}

.character-drag-indicator {
	position: fixed;
	z-index: 201;
	pointer-events: none;
}
</style>
