// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { useIntervalFn, useLocalStorage, useTimestamp } from '@vueuse/core';
import { defineStore } from 'pinia'
import { compareVersions, validateStrict } from 'compare-versions'
import { computed, ref, readonly, watch } from 'vue'

import { useI18n } from 'vue-i18n';
import { platform } from '../backends';
import type { PreviewSound } from '../composables/useSoundSettings';
import type { SupporterInfo } from '../backends';

export const THEMES = ['dark-1', 'dark-2', 'dark-3', 'dark-4', 'light-1', 'light-2'] as const

export const useUIStore = defineStore('ui', () => {
  const { locale, availableLocales } = useI18n()

  const soundVolume = useLocalStorage('SOUND_VOLUME', { main: 1, muted: false, mutedDating: false, mutedCutscenes: false }, { mergeDefaults: true })
  const previewSound = ref(new Map<string, PreviewSound>())
  try {
    const off = (key: string) => localStorage.getItem(key) === 'false'
    if (off('DATING_AUDIO')) soundVolume.value.mutedDating = true
    if (off('CUTSCENE_AUDIO')) soundVolume.value.mutedCutscenes = true
    for (const key of ['DATING_AUDIO', 'CUTSCENE_AUDIO', 'MINIGAME_AUDIO']) localStorage.removeItem(key)
  } catch { }
  const datingPointStyle = useLocalStorage('DATING_POINT_STYLE', { clickColor: '#ffffff', dragColor: '#ffffff', size: 100 }, { mergeDefaults: true })

  const theme = useLocalStorage('PREVIEW_THEME', localStorage.getItem('APP_THEME') ?? 'dark-3')
  const language = useLocalStorage<string>('PREVIEW_LANGUAGE', localStorage.getItem('APP_LANGUAGE') ?? 'en_US', { writeDefaults: false })
  const userThemes = useLocalStorage('PREVIEW_USER_THEMES', '')

  async function loadLanguage() {
    if (localStorage.getItem('PREVIEW_LANGUAGE') ?? localStorage.getItem('APP_LANGUAGE')) return
    try {
      const systemLocale = await platform.getUserLocale()
      const languages: Record<string, string> = { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP', ko: 'ko_KR' }
      language.value = languages[systemLocale.toLowerCase().split(/[-_]/)[0]] ?? 'en_US'
    } catch (error) {
      console.error('Failed to load system language:', error)
    }
  }

  const machineId = ref<string | null>(null)

  const supporter = ref<SupporterInfo>({ is_supporter: false, valid_until: null })
  try { localStorage.removeItem('SUPPORTER_ACCESS') } catch { }
  const now = useTimestamp({ scheduler: callback => useIntervalFn(callback, 1000) })
  const isSupporter = computed(() => {
    const { is_supporter, access_until, valid_until } = supporter.value
    if (!is_supporter) return false
    if (valid_until !== undefined && !(valid_until && Date.parse(valid_until) > now.value)) return false
    return access_until == null || new Date(access_until).getTime() > now.value
  })

  const supporterAccessUntil = computed(() => supporter.value.access_until)

  let listeningToSupporter = false

  async function checkSupporter() {
    if (!listeningToSupporter) {
      listeningToSupporter = true
      await platform.onSupporterChanged(info => { supporter.value = info })
    }

    supporter.value = await platform.getSupporterInfo()
  }

  async function redeemSupporterCode(code: string) {
    supporter.value = await platform.redeemSupporterCode(code)
  }

  async function recheckSupporter() {
    if (platform.checkSupporter) supporter.value = await platform.checkSupporter()
    else await checkSupporter()
  }

  async function loadMachineId() {
    if (!machineId.value) {
      machineId.value = await platform.getMachineId()
    }
    return machineId.value
  }

  const isSettingsVisible = ref(false)
  const isLogsVisible = ref(false)
  const isHistoryVisible = ref(false)
  const isWhatsNewVisible = ref(false)
  const isBackgroundsVisible = ref(false)
  const backgroundsTarget = ref<string | null>(null)

  async function shouldShowWhatsNew() {
    try {
      const version = await platform.getVersion()
      const key = 'DONT_SHOW_WHATS_NEW_FOR_VERSION'
      const checkVersion = () => {
        const previous = localStorage.getItem(key)
        if (previous && validateStrict(previous)) {
          if (compareVersions(version, previous) <= 0) return
          isWhatsNewVisible.value = true
        }
        localStorage.setItem(key, version)
      }

      // The panel and detached window can start together and share release notes.
      if (navigator.locks) await navigator.locks.request(key, checkVersion)
      else checkVersion()
    } catch (error) {
      console.warn("Could not check the previous Preview version", error)
    }
  }

  function openSettings() {
    isSettingsVisible.value = true
  }

  function closeSettings() {
    isSettingsVisible.value = false
  }

  function openLogs() {
    isLogsVisible.value = true
  }

  function closeLogs() {
    isLogsVisible.value = false
  }

  function openHistory() {
    isHistoryVisible.value = true
  }

  function closeHistory() {
    isHistoryVisible.value = false
  }

  function openBackgrounds(previewId: string | null = null) {
    backgroundsTarget.value = previewId
    isBackgroundsVisible.value = true
  }

  function closeBackgrounds() {
    isBackgroundsVisible.value = false
  }

  function openWhatsNew() {
    isWhatsNewVisible.value = true
  }

  function closeWhatsNew() {
    isWhatsNewVisible.value = false
  }

  const userThemesStyle = document.head.appendChild(document.createElement('style'))
  watch([theme, userThemes], () => {
    const root = document.documentElement
    root.dataset.theme = theme.value
    userThemesStyle.textContent = userThemes.value

    const [red, green, blue] = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? []).map(Number)
    root.style.colorScheme = red + green + blue > 382 ? 'light' : 'dark'
  }, { immediate: true });

  watch(language, value => {
    const previousCodes: Record<string, string> = { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP', ko: 'ko_KR' }
    const code = previousCodes[value] ?? value.replace('-', '_')
    if (value !== code) language.value = code
    locale.value = availableLocales.includes(code) ? code : 'en_US'
  }, { immediate: true });

  return {
    datingPointStyle,
    soundVolume,
    previewSound,
    machineId,
    loadMachineId,
    isSupporter,
    supporterAccessUntil,
    checkSupporter,
    recheckSupporter,
    redeemSupporterCode,
    
    theme,
    language,
    loadLanguage,

    isSettingsVisible: readonly(isSettingsVisible),
    isLogsVisible: readonly(isLogsVisible),
    isHistoryVisible: readonly(isHistoryVisible),
    isWhatsNewVisible: readonly(isWhatsNewVisible),
    isBackgroundsVisible: readonly(isBackgroundsVisible),
    backgroundsTarget: readonly(backgroundsTarget),

    shouldShowWhatsNew,
    openWhatsNew,
    openSettings,
    closeSettings,
    openLogs,
    openHistory,
    openBackgrounds,
    closeBackgrounds,
    closeLogs,
    closeWhatsNew,
    closeHistory,

  }
})