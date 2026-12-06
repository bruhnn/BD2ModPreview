<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import { ref } from "vue"
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "@headlessui/vue"
import { autoUpdate, flip, offset, shift, useFloating } from "@floating-ui/vue"
import { Check, ChevronDown } from "@lucide/vue"
import { useI18n } from "vue-i18n"

import { GAME_CUTSCENE } from "../stores/previewer"

defineProps<{ modelValue: string; animations: string[]; label: string; placeholder: string }>()
const emit = defineEmits<{ "update:modelValue": [animation: string] }>()
const { t } = useI18n()

function displayName(name: string) {
  return name === GAME_CUTSCENE ? t("preview.gameCutscene") : name
}

const button = ref()
const menu = ref()
const { floatingStyles } = useFloating(button, menu, {
  placement: "bottom-start",
  whileElementsMounted: autoUpdate,
  middleware: [offset(6), flip(), shift({ padding: 8 })],
})
</script>

<template>
  <div>
    <Listbox :model-value="modelValue" :disabled="!animations.length" @update:model-value="emit('update:modelValue', $event)">
      <ListboxButton ref="button" class="select-button" :aria-label="label" :title="label">
        <span>{{ displayName(modelValue) || placeholder }}</span>
        <ChevronDown :size="16" aria-hidden="true" />
      </ListboxButton>
      <ListboxOptions ref="menu" class="select-options" :style="floatingStyles">
        <ListboxOption v-for="name in animations" :key="name" v-slot="{ active, selected }" :value="name" as="template">
          <li :class="{ active, selected }">
            <span>{{ displayName(name) }}</span>
            <Check v-if="selected" :size="16" aria-hidden="true" />
          </li>
        </ListboxOption>
      </ListboxOptions>
    </Listbox>
  </div>
</template>

<style scoped>
.select-button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: 32px;
  padding: 0 8px 0 10px;
  border: 1px solid var(--border-default);
  border-radius: 5px;
  background: var(--surface-input);
  color: var(--text-primary);
  font-size: 12px;
  cursor: pointer;
}

.select-button:hover {
  background: var(--state-hover);
}

.select-button[aria-expanded="true"] {
  color: var(--accent);
}

.select-button:disabled {
  opacity: .5;
  cursor: default;
}

.select-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.select-button span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.select-button svg {
  flex-shrink: 0;
  color: var(--text-secondary);
}

.select-options {
  z-index: 50;
  width: max-content;
  min-width: 180px;
  max-width: min(320px, calc(100vw - 16px));
  max-height: min(300px, calc(100vh - 64px));
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  outline: none;
  background: var(--surface-popover);
  font-size: 12px;
  list-style: none;
}

li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 30px;
  padding: 6px 8px;
  border-radius: 3px;
  cursor: pointer;
}

li span {
  min-width: 0;
  overflow-wrap: anywhere;
}

li svg {
  flex-shrink: 0;
}

li.active {
  background: var(--state-hover);
}

li.selected {
  color: var(--accent);
}
</style>
