<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script
  setup
  lang="ts"
>
import { History, Sparkles, Image, Clapperboard, ChevronRight, RefreshCw, Pause, Repeat, SkipBack, X, Settings, Users, ImageOff, Volume1, Volume2, VolumeX, PanelRight } from "@lucide/vue"
import { computed, ref, watch } from "vue"
import { useI18n } from "vue-i18n"
import { onClickOutside } from "@vueuse/core"
import { autoUpdate, flip, offset, shift, useFloating } from "@floating-ui/vue"

import AnimationSelect from "./AnimationSelect.vue"
import { GAME_CUTSCENE, usePreviewerStore } from "../stores/previewer"
import { platform } from "../backends"
import { useCharactersStore } from "../stores/characters"
import { useUIStore } from "../stores/ui"
import { useNetworkStatus } from "../composables/useNetworkStatus"
import { NOVEL_BACKGROUNDS, novelThumbnail, novelThumbnailFailed, loadNovelBackground } from "../data/novelBackgrounds"

defineProps<{ charactersOpen: boolean }>()

const emit = defineEmits<{ characters: [] }>()
const { t } = useI18n()
const uiStore = useUIStore()
const previewerStore = usePreviewerStore()
const charactersStore = useCharactersStore()

const ART_JSDELIVR_URL = "https://cdn.jsdelivr.net/gh/bruhnn/Brown-Dust-2-Asset@master/ui/illust/illust_inven_char"
const ART_GITHUB_URL = "https://raw.githubusercontent.com/bruhnn/Brown-Dust-2-Asset/master/ui/illust/illust_inven_char"
const LOCAL_ARTS = ["illust_inven_char067203_230", "illust_inven_char004202_200", "illust_inven_char061001_83"]
  .map(name => `${import.meta.env.BASE_URL}characters-button/${name}.webp`)
const localArt = () => LOCAL_ARTS[Math.floor(Math.random() * LOCAL_ARTS.length)]
const art = ref<{ file: string, url: string } | null>(null)
const artLoaded = ref(false)
const artStyle = Math.random() < 0.5 ? "blur" : "tint"
const artColor = ref<string | null>(null)

function onArtLoad(event: Event) {
  artLoaded.value = true
  if (artStyle === "tint") artColor.value = colorOf(event.target as HTMLImageElement)
}

function colorOf(image: HTMLImageElement) {
  try {
    const size = 24
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = size
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (!context) return null
    context.drawImage(image, 0, 0, size, size)
    const data = context.getImageData(0, 0, size, size).data
    let red = 0, green = 0, blue = 0, total = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue
      const max = Math.max(data[i], data[i + 1], data[i + 2])
      const min = Math.min(data[i], data[i + 1], data[i + 2])
      const weight = 0.05 + (max - min) / 255
      red += data[i] * weight
      green += data[i + 1] * weight
      blue += data[i + 2] * weight
      total += weight
    }
    if (!total) return null
    return `rgb(${Math.round(red / total)} ${Math.round(green / total)} ${Math.round(blue / total)})`
  } catch {
    return null
  }
}

watch(() => charactersStore.characters.length, () => {
  if (art.value) return
  const files = charactersStore.characters.map(c => c.assets.character_image).filter(Boolean)
  const file = files[Math.floor(Math.random() * files.length)]
  if (file) art.value = { file, url: `${ART_JSDELIVR_URL}/${file}` }
}, { immediate: true })

function onArtError() {
  artLoaded.value = false
  artColor.value = null
  if (!art.value) return
  if (art.value.url.startsWith(ART_JSDELIVR_URL)) art.value.url = `${ART_GITHUB_URL}/${art.value.file}`
  else if (art.value.url.startsWith(ART_GITHUB_URL)) art.value.url = localArt()
  else art.value = null
}

const backgroundOpen = ref(false)
const toolbar = ref<HTMLElement | null>(null)
const backgroundButton = ref<HTMLElement | null>(null)
const popover = ref<HTMLElement | null>(null)

const { floatingStyles } = useFloating(backgroundButton, popover, {
  placement: "bottom-start",
  whileElementsMounted: autoUpdate,
  middleware: [offset(6), flip(), shift({ padding: 8 })],
})

onClickOutside(toolbar, () => backgroundOpen.value = false)

const soundOpen = ref(false)
const soundButton = ref<HTMLElement | null>(null)
const soundMenu = ref<HTMLElement | null>(null)
const { floatingStyles: soundStyles } = useFloating(soundButton, soundMenu, {
  placement: "bottom-start",
  whileElementsMounted: autoUpdate,
  middleware: [offset(6), flip(), shift({ padding: 8 })],
})
onClickOutside(soundMenu, () => soundOpen.value = false, { ignore: [soundButton] })

const soundMutes = computed(() => [
  { key: "muteEverything", on: uiStore.soundVolume.muted, toggle: () => uiStore.soundVolume.muted = !uiStore.soundVolume.muted },
  { key: "muteDating", on: uiStore.soundVolume.mutedDating, toggle: () => uiStore.soundVolume.mutedDating = !uiStore.soundVolume.mutedDating },
  {
    key: "muteCutscenes",
    on: uiStore.soundVolume.mutedCutscenes,
    toggle: () => uiStore.soundVolume.mutedCutscenes = !uiStore.soundVolume.mutedCutscenes,
  },
])
const soundIcon = computed(() => uiStore.soundVolume.muted ? VolumeX : soundMutes.value.some(item => item.on) ? Volume1 : Volume2)

const animations = computed(() => [...new Set(previewerStore.previewers.flatMap(p => p.allAnimations))])
const animationOptions = computed(() => previewerStore.previewers.some(p => p.hasGameCutscene)
  ? [GAME_CUTSCENE, ...animations.value]
  : animations.value)
const animation = computed({
  get: () => animationOptions.value.find(name => name === previewerStore.globalAnimation) || previewerStore.previewers.find(p => p.allAnimations.length)?.settings.currentAnimation || "",
  set: (value: string) => previewerStore.changeAnimationForAll(value),
})
const loop = computed({
  get: () => previewerStore.previewers.every(p => p.settings.loopAnimation),
  set: (value: boolean) => previewerStore.setLoopAnimationForAll(value),
})
const backgroundColor = computed({
  get: () => {
    const value = previewerStore.previewers[0]?.settings.background
    return value?.type === "color" ? value.color : "#000000"
  },
  set: (color: string) => previewerStore.setBackgroundColorForAll(color),
})

const fileInput = ref<HTMLInputElement | null>(null)

const gameBackground = computed(() => previewerStore.previewers.find(p => p.gameBackground)?.gameBackground ?? null)
const gameBackgroundSelected = computed(() => previewerStore.previewers.some(p => p.settings.background.type === 'game'))
function toggleGameBackground() {
  previewerStore.previewers.forEach(p => {
    if (gameBackgroundSelected.value) {
      if (p.settings.background.type === 'game') p.settings.background = { type: 'theme' }
    } else if (p.gameBackground) p.settings.background = { type: 'game' }
  })
}

const presetColors = ["#1e1f24", "#2b2f3a", "#3a2f2f", "#2f3a33", "#e9e6df"]
const currentColor = computed(() => {
  const value = previewerStore.previewers[0]?.settings.background
  return value?.type === "color" ? value.color.toLowerCase() : ""
})

const shortlist = NOVEL_BACKGROUNDS.slice(0, 3)
const { isConnected, isChecking, checkConnection } = useNetworkStatus()
async function applyShortlist(id: number) {
  const url = await loadNovelBackground(id)
  if (url) previewerStore.previewers.forEach(p => { p.settings.background = { type: "image", path: url } })
  else checkConnection()
}
watch(backgroundOpen, (open) => { if (open) checkConnection() })
const backgroundImage = computed(() => previewerStore.previewers[0]?.settings.background.type === "image")

function selectBackground(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    const path = reader.result as string
    previewerStore.setBackgroundImageForAll(path)
  }
  reader.readAsDataURL(file)
  input.value = ""
}

const canDock = !!platform.dockIntoManager && window.parent === window

function dockIntoManager() {
  const paths = previewerStore.previewers.flatMap(previewer =>
    previewer.source?.type === "folder" ? [previewer.source.path] : [])
  platform.dockIntoManager?.(paths)
}
</script>

<template>
  <div ref="toolbar" id="toolbar" @keydown.esc="backgroundOpen = false">
    <div class="toolbar-row">
      <button v-if="canDock" class="dock-button" @click="dockIntoManager">
        <PanelRight :size="16" />
        {{ t('preview.dockIntoManager') }}
      </button>
      <button class="text-button icon-button" :aria-label="t('preview.restartAll')" :title="t('preview.restartAll')"
        :disabled="!animations.length" @click="previewerStore.restartCount++">
        <SkipBack :size="16" />
      </button>
      <button class="text-button icon-button" :aria-label="previewerStore.paused ? t('preview.playAll') : t('preview.pauseAll')"
        :title="previewerStore.paused ? t('preview.play') : t('preview.pause')" :disabled="!animations.length"
        @click="previewerStore.paused = !previewerStore.paused">
        <Pause :size="16" />
      </button>
      <button class="text-button icon-button" :aria-label="t('preview.loopAll')" :title="t('preview.loopAll')"
        :aria-pressed="loop" :disabled="!animations.length" @click="loop = !loop">
        <Repeat :size="16" />
      </button>
      <AnimationSelect v-model="animation" class="animation-select" :animations="animationOptions"
        :label="t('preview.animation')" :placeholder="t('preview.noAnimations')" />
      <button ref="backgroundButton" class="text-button icon-button" :aria-label="t('preview.background')"
        :title="t('preview.background')" :aria-expanded="backgroundOpen" @click="backgroundOpen = !backgroundOpen">
        <Image :size="16" />
      </button>
      <button ref="soundButton" class="text-button icon-button sound-menu-button" :aria-label="t('preview.sound.title')"
        :title="t('preview.sound.title')" aria-haspopup="menu" :aria-expanded="soundOpen"
        :class="{ muted: soundMutes.some(item => item.on) }" @click="soundOpen = !soundOpen">
        <component :is="soundIcon" :size="16" />
      </button>
      <div class="toolbar-actions">
        <button class="text-button icon-button" :aria-label="t('whatsNew.title')" :title="t('whatsNew.title')"
          :aria-expanded="uiStore.isWhatsNewVisible" @click="backgroundOpen = false; uiStore.openWhatsNew()">
          <Sparkles :size="16" />
        </button>
        <button class="text-button icon-button" :aria-label="t('controls.actions.viewHistory')"
          :title="t('controls.actions.viewHistory')" :aria-expanded="uiStore.isHistoryVisible"
          @click="backgroundOpen = false; uiStore.openHistory()">
          <History :size="16" />
        </button>
        <button class="text-button icon-button" :aria-label="t('preview.settings')" :title="t('preview.settings')"
          :aria-expanded="uiStore.isSettingsVisible" @click="backgroundOpen = false; uiStore.openSettings()">
          <Settings :size="16" />
        </button>
        <button class="text-button characters-button" :class="artLoaded ? `art-${artStyle}` : null"
          :style="artColor ? { '--art-color': artColor } : undefined" :aria-label="t('preview.characters')"
          :title="t('preview.characters')" :aria-expanded="charactersOpen" @click="backgroundOpen = false; $emit('characters')">
          <span v-if="art && artStyle === 'blur'" class="characters-art-blur" :class="{ loaded: artLoaded }"
            :style="{ backgroundImage: `url(${art.url})` }" aria-hidden="true" />
          <img v-if="art" class="characters-art" :class="{ loaded: artLoaded }" :src="art.url" alt="" draggable="false"
            crossorigin="anonymous" @load="onArtLoad" @error="onArtError" />
          <Users class="characters-icon" :size="16" aria-hidden="true" />
          <span class="characters-label">{{ t('preview.characters') }}</span>
        </button>
      </div>
    </div>

    <div v-if="soundOpen" ref="soundMenu" :style="soundStyles" class="sound-menu" role="menu"
      :aria-label="t('preview.sound.title')" @keydown.esc="soundOpen = false; soundButton?.focus()">
      <label class="sound-volume" :class="{ off: uiStore.soundVolume.muted }">
        <span>{{ t('preview.sound.main') }}</span>
        <span class="sound-level">{{ Math.round(uiStore.soundVolume.main * 100) }}%</span>
        <input type="range" min="0" max="100" :value="Math.round(uiStore.soundVolume.main * 100)"
          @input="uiStore.soundVolume.main = Number(($event.target as HTMLInputElement).value) / 100; uiStore.soundVolume.muted = false" />
      </label>
      <div class="sound-separator" />
      <button v-for="item in soundMutes" :key="item.key" type="button" role="menuitemcheckbox" :aria-checked="item.on"
        @click="item.toggle()">
        <span>{{ t(`preview.sound.${item.key}`) }}</span>
        <span class="switch-track" aria-hidden="true" />
      </button>
    </div>
    <div v-if="backgroundOpen" ref="popover" :style="floatingStyles" class="background-popover" role="dialog">
      <div class="background-popover-header">
        {{ t('preview.background') }}
        <span class="background-popover-actions">
          <button type="button" class="background-link" @click="previewerStore.resetBackgroundForAll()">
            {{ t('backgroundsPanel.resetShort') }}
          </button>
          <button type="button" class="close-button" :aria-label="t('preview.close')" @click="backgroundOpen = false">
            <X :size="16" />
          </button>
        </span>
      </div>

      <div class="background-swatches" role="group" :aria-label="t('preview.color')">
        <button v-for="color in presetColors" :key="color" type="button" class="background-swatch"
          :style="{ background: color }" :aria-label="color" :aria-pressed="currentColor === color"
          @click="backgroundColor = color" />
        <label class="background-swatch background-swatch-custom" :title="t('preview.color')">
          <input v-model="backgroundColor" type="color" :aria-label="t('preview.color')" />
        </label>
      </div>

      <div class="background-popover-section">
        <span>{{ t('backgroundsPanel.title') }}</span>
        <button type="button" class="background-link" @click="backgroundOpen = false; uiStore.openBackgrounds()">
          {{ t('backgroundsPanel.seeAllShort') }}<ChevronRight :size="14" aria-hidden="true" />
        </button>
      </div>
      <div v-if="!isConnected" class="background-popover-notice" role="status">
        <span>{{ t('backgroundsPanel.offline') }}</span>
        <button type="button" class="background-link" :disabled="isChecking" @click="checkConnection()">
          <RefreshCw :size="14" aria-hidden="true" />{{ t('common.retry') }}
        </button>
      </div>
      <div v-else class="background-thumbs">
        <button v-for="id in shortlist" :key="id" type="button" :title="t('backgroundsPanel.item', { number: id })"
          :aria-label="t('backgroundsPanel.item', { number: id })" @click="applyShortlist(id)">
          <img v-if="novelThumbnail(id)" loading="lazy" draggable="false" :src="novelThumbnail(id)" alt=""
            @error="novelThumbnailFailed(id)" />
          <ImageOff v-else :size="20" class="background-missing" />
        </button>
      </div>

      <div class="background-popover-divider" />
      <input ref="fileInput" type="file" accept="image/*" hidden @change="selectBackground" />
      <button type="button" class="background-popover-row" @click="fileInput?.click()">
        <Image :size="16" aria-hidden="true" /><span>{{ t('preview.chooseImage') }}</span>
      </button>
      <button v-if="backgroundImage" type="button" class="background-popover-row"
        @click="previewerStore.resetBackgroundForAll()">
        <X :size="16" aria-hidden="true" /><span>{{ t('preview.removeImage') }}</span>
      </button>

      <button v-if="gameBackground" type="button" class="background-popover-row" role="switch"
        :aria-checked="gameBackgroundSelected" :title="t('preview.gameBackgroundHint')" @click="toggleGameBackground">
        <Clapperboard :size="16" aria-hidden="true" /><span>{{ t('preview.gameBackground') }}</span>
        <span class="background-switch" :class="{ on: gameBackgroundSelected }" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
#toolbar {
  container-type: inline-size;
  position: relative;
  flex-shrink: 0;
  color: var(--text-primary);
  background: var(--surface-app);
  font-size: 14px;
  z-index: 40;
}

.toolbar-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border-default);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
  margin-left: auto;
}

button {
  height: 32px;
  border: 1px solid var(--border-default);
  background: var(--surface-input);
  color: var(--text-primary);
  font: inherit;
}

button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 12px;
  border-radius: 6px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}

button:hover {
  border-color: var(--border-strong);
}

button:disabled {
  opacity: .5;
  cursor: default;
}

button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

svg {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.dock-button {
  flex-shrink: 0;
}

.icon-button {
  width: 32px;
  flex-shrink: 0;
  padding: 6px;
}

.animation-select {
  width: 210px;
  flex: 0 1 210px;
  max-width: 210px;
  min-width: 0;
  margin: 0 4px 0 6px;
}

.text-button {
  border-color: transparent;
  background: transparent;
}

.text-button:hover,
.text-button[aria-expanded="true"] {
  background: var(--state-hover);
  border-color: transparent;
}

input[type="color"] {
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 32px;
  padding: 3px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  background: var(--surface-input);
  cursor: pointer;
}

.sound-menu-button.muted {
  color: var(--accent);
}

.sound-menu {
  position: absolute;
  z-index: 50;
  width: 250px;
  padding: 4px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  background: var(--surface-popover);
  font-size: 12px;
}

.sound-volume {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 6px;
  padding: 6px 8px 4px;
}

.sound-volume input {
  grid-column: 1 / -1;
  width: 100%;
  margin: 0;
  accent-color: var(--accent);
}

.sound-volume.off input,
.sound-volume.off .sound-level {
  opacity: .45;
}

.sound-level {
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.sound-separator {
  height: 1px;
  margin: 4px 0;
  background: var(--border-default);
}

.sound-menu button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  height: 30px;
  padding: 6px 8px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  font-weight: 400;
}

.sound-menu button:hover {
  background: var(--state-hover);
  border-color: transparent;
}

.sound-menu button[aria-checked="true"] {
  color: var(--text-primary);
}

.background-popover {
  position: absolute;
  width: 280px;
  max-width: calc(100vw - 16px);
  padding: 12px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-popover);
}

.background-popover-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 500;
  margin-bottom: 10px;
}

.background-popover-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.background-popover button {
  height: auto;
  border: 0;
  background: transparent;
  font-weight: 400;
  white-space: normal;
}

.background-popover button:hover {
  border-color: transparent;
}

.background-popover .background-link {
  gap: 2px;
  padding: 2px 6px;
  border-radius: 4px;
  color: var(--text-secondary);
  font-size: 12px;
}

.background-popover .background-link:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

.background-popover .background-link svg {
  width: 14px;
  height: 14px;
}

.background-swatches {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}

.background-popover .background-swatch {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  border: 1px solid var(--border-default);
  border-radius: 6px;
}

.background-popover .background-swatch:hover {
  border-color: var(--border-strong);
}

.background-popover .background-swatch[aria-pressed="true"] {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.background-swatch-custom {
  overflow: hidden;
  cursor: pointer;
  background: conic-gradient(#d85a30, #ba7517, #639922, #378add, #7f77dd, #d85a30);
}

.background-swatch-custom input[type="color"] {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}

.background-popover-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 14px 0 6px;
  color: var(--text-secondary);
  font-size: 12px;
}

.background-popover-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  padding: 6px 8px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  color: var(--text-secondary);
  font-size: 12px;
}

.background-thumbs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.background-popover .background-thumbs button {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-input);
}

.background-popover .background-thumbs button:hover {
  border-color: var(--accent);
}

.background-popover .background-thumbs button:has(.background-missing) {
  display: grid;
  place-items: center;
  color: var(--text-secondary);
}

.background-thumbs img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.background-popover-divider {
  height: 1px;
  margin: 12px -12px 6px;
  background: var(--border-default);
}

.background-popover .background-popover-row {
  justify-content: flex-start;
  gap: 10px;
  width: 100%;
  padding: 7px 8px;
  border-radius: 6px;
  color: var(--text-primary);
  text-align: left;
}

.background-popover .background-popover-row:hover {
  background: var(--state-hover);
}

.background-popover-row svg {
  color: var(--text-secondary);
}

.background-popover-row span:not(.background-switch) {
  flex: 1;
}

.background-switch {
  position: relative;
  flex-shrink: 0;
  width: 30px;
  height: 17px;
  border-radius: 9px;
  background: var(--border-strong);
}

.background-switch::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--text-primary);
  transition: transform 150ms ease;
}

.background-switch.on {
  background: var(--accent);
}

.background-switch.on::after {
  background: var(--text-on-accent);
  transform: translateX(13px);
}

@container (max-width: 600px) {
  .toolbar-row {
    padding-left: 8px;
    padding-right: 8px;
  }

  .animation-select {
    flex: 1;
  }
}

@container (max-width: 720px) {
  .toolbar-row:has(.dock-button) {
    flex-wrap: wrap;
  }
}

@container (max-width: 480px) {

  .toolbar-row,
  .toolbar-actions {
    gap: 4px;
  }

  .toolbar-row {
    flex-wrap: wrap;
  }

  .animation-select {
    min-width: 70px;
  }
}

.characters-button {
  position: relative;
  flex-shrink: 0;
  margin-left: 6px;
  width: 130px;
  overflow: hidden;
  isolation: isolate;
  justify-content: flex-start;
  transition: width 250ms ease;
}

.characters-label {
  transition: opacity 200ms ease;
}

.characters-icon {
  position: absolute;
  left: 50%;
  top: 50%;
  translate: -50% -50%;
  opacity: 0;
  transition: opacity 200ms ease;
}

.characters-art {
  position: absolute;
  top: -14px;
  right: -6px;
  z-index: -2;
  width: 72px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 400ms ease, transform 300ms ease-in-out;
}

.characters-art.loaded {
  opacity: 1;
}

.characters-button:hover .characters-art {
  transform: scale(1.08);
}

.characters-button::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(90deg, var(--surface-input) 45%, transparent 85%);
  pointer-events: none;
  transition: opacity 200ms ease;
}

.characters-button[aria-expanded="true"]::before {
  background: linear-gradient(90deg, var(--state-hover) 45%, transparent 85%);
}

.characters-art-blur {
  position: absolute;
  inset: -30px;
  z-index: -3;
  background-size: cover;
  background-position: center 20%;
  filter: blur(28px) saturate(2.2);
  opacity: 0;
  pointer-events: none;
  transition: opacity 400ms ease;
}

.characters-art-blur.loaded {
  opacity: .45;
}

.characters-button.art-blur::before {
  background: linear-gradient(90deg, color-mix(in srgb, var(--surface-input) 50%, transparent) 45%, transparent 85%);
}

.characters-button.art-blur[aria-expanded="true"]::before {
  background: linear-gradient(90deg, color-mix(in srgb, var(--state-hover) 70%, transparent) 45%, transparent 85%);
}

.characters-button.art-tint {
  border-color: color-mix(in srgb, var(--art-color, var(--border-default)) 30%, var(--border-default));
}

.characters-button.art-tint::before {
  background: linear-gradient(90deg, color-mix(in srgb, var(--art-color, var(--surface-input)) 14%, var(--surface-input)) 45%, transparent 85%);
}

.characters-button.art-tint[aria-expanded="true"]::before {
  background: linear-gradient(90deg, color-mix(in srgb, var(--art-color, var(--state-hover)) 14%, var(--state-hover)) 45%, transparent 85%);
}

@container (max-width: 600px) {
  .characters-button {
    width: 32px;
  }

  .characters-label,
  .characters-art.loaded,
  .characters-art-blur.loaded,
  .characters-button::before {
    opacity: 0;
  }

  .characters-button.art-tint {
    border-color: var(--border-default);
  }

  .characters-icon {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .characters-button,
  .characters-label,
  .characters-icon,
  .characters-art,
  .characters-art-blur,
  .characters-button::before {
    transition: none;
  }
}

button[aria-pressed="true"] {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 14%, transparent);
}

.close-button {
  background: transparent;
  border: 0;
  padding: 0;
  color: var(--text-secondary);
}

.close-button:hover {
  color: var(--text-primary);
}
</style>
