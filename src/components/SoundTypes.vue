<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import { useI18n } from "vue-i18n"
import { Clapperboard, Mic, Sparkles, VolumeX } from "@lucide/vue"
import { useSoundSettings } from "../composables/useSoundSettings"

const props = defineProps<{ previewId: string; dating?: boolean; audioLocked?: boolean }>()

const { t } = useI18n()
const sound = useSoundSettings()

const channels = [
  { id: "voices", icon: Mic, mute: "muteVoices" },
  { id: "effects", icon: Sparkles, mute: "muteEffects" },
  { id: "cutscenes", icon: Clapperboard, mute: "muteCutscenes" },
] as const

const locked = (id: string) => props.audioLocked && id !== "cutscenes"

function percent(value: number) {
  return Math.round(value * 100)
}
</script>

<template>
  <div class="sound-types">
    <div v-for="channel in channels" :key="channel.id" class="sound-line"
      :class="{ off: sound.volume(channel.id, props.previewId, props.dating) === 0, locked: locked(channel.id) }">
      <button type="button" :aria-pressed="sound.channelMuted(channel.id, props.previewId)"
        :title="t(`preview.sound.${channel.mute}`)" :aria-label="t(`preview.sound.${channel.mute}`)"
        @click="sound.toggleChannel(channel.id, props.previewId)">
        <VolumeX v-if="sound.volume(channel.id, props.previewId, props.dating) === 0" :size="16" aria-hidden="true" />
        <component :is="channel.icon" v-else :size="16" aria-hidden="true" />
      </button>
      <label :for="`sound-${props.previewId}-${channel.id}`">{{ t(`preview.sound.${channel.id}`) }}</label>
      <span v-if="locked(channel.id)" class="sound-locked">{{ t('preview.sound.supportersOnly') }}</span>
      <template v-else>
        <input :id="`sound-${props.previewId}-${channel.id}`" type="range" min="0" max="100"
          :value="percent(sound.level(channel.id, props.previewId))"
          @input="sound.setLevel(channel.id, Number(($event.target as HTMLInputElement).value) / 100, props.previewId)" />
        <span class="sound-level">{{ percent(sound.level(channel.id, props.previewId)) }}%</span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.sound-line {
  display: grid;
  grid-template-columns: 28px 1fr 36px;
  grid-template-rows: auto auto;
  column-gap: 6px;
  align-items: center;
  padding: 3px 6px 3px 2px;
}

.sound-line button {
  grid-row: span 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.sound-line button:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

.sound-line button[aria-pressed="true"] {
  color: var(--accent);
}

.sound-line label {
  grid-column: 2 / 4;
  color: var(--text-secondary);
  font-size: 11px;
}

.sound-line input {
  width: 100%;
  min-width: 0;
  margin: 0;
  accent-color: var(--accent);
}

.sound-line.off input,
.sound-line.off .sound-level {
  opacity: .45;
}

.sound-line.locked button {
  color: var(--text-muted);
}

.sound-locked {
  grid-column: 2 / 4;
  color: var(--text-muted);
  font-size: 11px;
}

.sound-level {
  color: var(--text-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  text-align: right;
}
</style>
