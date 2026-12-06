<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import { computed, ref } from "vue"
import { useI18n } from "vue-i18n"
import { onClickOutside } from "@vueuse/core"
import { autoUpdate, flip, offset, shift, useFloating } from "@floating-ui/vue"
import { Volume1, Volume2, VolumeX } from "@lucide/vue"
import { useUIStore } from "../stores/ui"
import { useSoundSettings } from "../composables/useSoundSettings"
import SoundTypes from "./SoundTypes.vue"
import { useTeleportTarget } from "../composables/useTeleportTarget"

const props = defineProps<{ previewId: string; dating?: boolean; audioLocked?: boolean }>()

const { t } = useI18n()
const ui = useUIStore()
const teleportTarget = useTeleportTarget()

const open = ref(false)
const button = ref<HTMLElement | null>(null)
const popover = ref<HTMLElement | null>(null)

const { floatingStyles } = useFloating(button, popover, {
  placement: "top-start",
  strategy: "fixed",
  whileElementsMounted: autoUpdate,
  middleware: [offset(6), flip(), shift({ padding: 8 })],
})
onClickOutside(popover, () => open.value = false, { ignore: [button] })

const sound = useSoundSettings()
const silent = computed(() => sound.previewSilent(props.previewId, props.dating))
const icon = computed(() => silent.value ? VolumeX : ui.soundVolume.main < 0.5 ? Volume1 : Volume2)
</script>

<template>
  <button ref="button" type="button" class="sound-button" :class="{ silent }" :aria-label="t('preview.sound.title')"
    :title="t('preview.sound.title')" aria-haspopup="dialog" :aria-expanded="open" @click="open = !open">
    <component :is="icon" :size="16" aria-hidden="true" />
  </button>
  <Teleport :to="teleportTarget">
    <div v-if="open" ref="popover" :style="floatingStyles" class="sound-mixer" role="dialog"
      :aria-label="t('preview.sound.title')" @keydown.esc="open = false; button?.focus()">
      <SoundTypes :preview-id="previewId" :dating="dating" :audio-locked="audioLocked" />
      <div class="sound-separator" />
      <button type="button" role="switch" class="sound-switch" :aria-checked="sound.previewMuted(previewId)"
        @click="sound.togglePreviewMute(previewId)">
        {{ t('preview.sound.mutePreview') }}<span class="switch-track" aria-hidden="true" />
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.sound-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.sound-button:hover,
.sound-button[aria-expanded="true"] {
  background: var(--state-hover);
}

.sound-button[aria-expanded="true"],
.sound-button.silent {
  color: var(--accent);
}

.sound-mixer {
  z-index: 100;
  width: 250px;
  max-width: calc(100vw - 16px);
  padding: 4px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  background: var(--surface-popover);
  color: var(--text-primary);
  font-size: 12px;
}

.sound-separator {
  height: 1px;
  margin: 6px 0;
  background: var(--border-default);
}

.sound-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.sound-switch:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

</style>
