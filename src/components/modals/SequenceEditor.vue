<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script
  setup
  lang="ts"
>
import type { AnimationSequence, SequenceEntry, SequenceSound, SoundClip } from "../../types/spine"

import { useI18n } from "vue-i18n"
import { Clapperboard, GripVertical, Play, Plus, Repeat, SlidersHorizontal, Volume2, VolumeX, X } from "@lucide/vue"
import { Dialog, DialogPanel, DialogTitle } from "@headlessui/vue"
import { computed, ref } from "vue"

const { t } = useI18n()
const props = defineProps<{
  animations: string[]
  animationLength: (name: string) => number
  hasAnimationSound: (name: string) => boolean
  sounds: SoundClip[]
  cutsceneSequence: () => AnimationSequence | null
  sequence: AnimationSequence | null
}>()
const emit = defineEmits<{
  close: []
  save: [sequence: AnimationSequence]
  previewSound: [id: string]
  stopSound: []
}>()

const initialName = t("preview.newSequence")
const initialAnimation = props.animations[0] ?? ""
const name = ref(props.sequence?.name ?? initialName)
const steps = ref<AnimationSequence["steps"]>(props.sequence
  ? props.sequence.steps.map(step => step.map(animation => ({ ...animation })))
  : [[{ animation: initialAnimation, delay: 0, duration: null }]])
const selected = ref(0)
const importFailed = ref(false)

// key sounds by step identity so reordering steps also moves their sounds
const stepSounds = ref(new Map<SequenceEntry[], SequenceSound[]>())

steps.value.forEach((step, index) => {
  const saved = props.sequence?.sounds?.[index] ?? []
  stepSounds.value.set(step, saved.map(sound => ({ ...sound })))
})

const cutsceneSounds = computed(() => props.sounds.filter(clip => clip.source === "cutscene"))
const voiceSounds = computed(() => props.sounds.filter(clip => clip.source === "dating" && clip.channel === "voices"))
const effectSounds = computed(() => props.sounds.filter(clip => clip.source === "dating" && clip.channel === "effects"))
const dragged = ref<{ type: "step" | "animation", index: number } | null>(null)
const dropTarget = ref<number | null>(null)

type PlayMode = "auto" | "seconds" | "times"

const valid = computed(() => name.value.trim() && steps.value.length && steps.value.every(step =>
  step.length && step.every(validEntry)) && [...stepSounds.value.values()].every(sounds =>
    sounds.every(sound => Number.isFinite(sound.delay) && sound.delay >= 0)))

type Optional = "startFrom" | "speed" | "blendIn" | "blendOut"

const optionalFields: Optional[] = ["startFrom", "speed", "blendIn", "blendOut"]
const expanded = ref(new Set<SequenceEntry>())

function validOptional(entry: SequenceEntry, field: Optional) {
  const value = entry[field] as number | "" | undefined
  if (value === undefined || value === "") return true
  if (!Number.isFinite(value)) return false

  return field === "speed" ? value > 0 : value >= 0
}

function hasOptional(entry: SequenceEntry) {
  return optionalFields.some(field => {
    const value = entry[field] as number | "" | undefined
    return value !== undefined && value !== ""
  })
}

function toggleExpanded(entry: SequenceEntry) {
  if (expanded.value.has(entry)) expanded.value.delete(entry)
  else expanded.value.add(entry)
}

function cleanEntry(entry: SequenceEntry): SequenceEntry {
  const clean = { ...entry }

  for (const field of optionalFields) {
    const value = clean[field] as number | "" | undefined
    const isDefault = field === "speed" ? value === 1 : value === 0

    if (value === undefined || value === "" || isDefault) delete clean[field]
  }

  return clean
}

function validEntry(entry: SequenceEntry) {
  if (!props.animations.includes(entry.animation)) return false
  if (!Number.isFinite(entry.delay) || entry.delay < 0) return false
  if (!optionalFields.every(field => validOptional(entry, field))) return false

  if (entry.times !== undefined) return Number.isInteger(entry.times) && entry.times >= 1

  return entry.duration === null || Number.isFinite(entry.duration) && entry.duration > 0
}

function playMode(entry: SequenceEntry): PlayMode {
  if (entry.times !== undefined) return "times"

  return entry.duration === null ? "auto" : "seconds"
}

function setPlayMode(entry: SequenceEntry, mode: PlayMode) {
  delete entry.times
  entry.duration = null

  if (mode === "times") entry.times = 1
  if (mode === "seconds") entry.duration = roundSeconds(props.animationLength(entry.animation)) || 1
}

function roundSeconds(value: number) {
  return Math.round(value * 100) / 100
}

function lengthHint(entry: SequenceEntry) {
  const length = roundSeconds(props.animationLength(entry.animation))

  return length ? String(length) : ""
}

function addStep() {
  steps.value.push([{ animation: props.animations[0] ?? "", delay: 0, duration: null }])
  stepSounds.value.set(steps.value[steps.value.length - 1], [])
  selected.value = steps.value.length - 1
}

function untouched() {
  if (props.sequence || name.value !== initialName || steps.value.length !== 1) return false

  const [entry, ...rest] = steps.value[0]
  const blank = entry && !rest.length && entry.animation === initialAnimation
    && entry.delay === 0 && playMode(entry) === "auto" && !entry.loop && !entry.muted && !hasOptional(entry)

  return blank && !soundsOf(steps.value[0]).length
}

function importCutscene() {
  const imported = props.cutsceneSequence()

  importFailed.value = !imported
  if (!imported) return

  const importedSteps = imported.steps.map(step => step.map(entry => ({ ...entry })))
  const importedSounds = imported.sounds ?? []

  if (untouched()) {
    stepSounds.value.clear()
    steps.value = []
    name.value = imported.name
  }

  importedSteps.forEach((step, index) => {
    steps.value.push(step)

    const added = steps.value[steps.value.length - 1]
    const sounds = (importedSounds[index] ?? []).map(sound => ({ ...sound }))

    stepSounds.value.set(added, sounds)
  })

  selected.value = steps.value.length - importedSteps.length
}

function soundsOf(step: SequenceEntry[]) {
  return stepSounds.value.get(step) ?? []
}

function addSound() {
  const step = steps.value[selected.value]
  const first = props.sounds[0]

  if (!step || !first) return

  stepSounds.value.set(step, [...soundsOf(step), { sound: first.id, delay: 0 }])
}

function addCutsceneSounds() {
  const step = steps.value[selected.value]
  if (!step) return

  const added = cutsceneSounds.value.map(clip => ({
    sound: clip.id,
    delay: roundSeconds(clip.cutsceneStart ?? 0),
  }))

  stepSounds.value.set(step, [...soundsOf(step), ...added])
}

function removeSound(index: number) {
  const step = steps.value[selected.value]
  if (!step) return

  stepSounds.value.set(step, soundsOf(step).filter((_, soundIndex) => soundIndex !== index))
}

function soundLabel(clip: SoundClip) {
  if (clip.source === "cutscene") return t("preview.cutsceneSound", { number: clip.name })

  const last = clip.name.split("/").pop() ?? clip.name

  return last.replace(/_KR$/, "")
}

function soundLength(id: string) {
  const clip = props.sounds.find(entry => entry.id === id)

  return clip ? t("preview.secondsLong", { value: roundSeconds(clip.buffer.duration) }) : ""
}

function knownSound(id: string) {
  return props.sounds.some(clip => clip.id === id)
}

function removeStep(index: number) {
  const active = steps.value[selected.value]
  stepSounds.value.delete(steps.value[index])
  steps.value.splice(index, 1)
  selected.value = steps.value.includes(active) ? steps.value.indexOf(active) : Math.max(0, index - 1)
}

function startDrag(event: DragEvent, type: "step" | "animation", index: number) {
  dragged.value = { type, index }
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "move"
    event.dataTransfer.setData("text/plain", String(index))
  }
}

function dragOver(event: DragEvent, type: "step" | "animation", index: number) {
  if (dragged.value?.type !== type) return
  event.preventDefault()
  dropTarget.value = index
}

function drop(type: "step" | "animation", index: number) {
  if (dragged.value?.type !== type) return
  const active = steps.value[selected.value]
  if (type === "step") {
    steps.value.splice(index, 0, steps.value.splice(dragged.value.index, 1)[0])
    selected.value = steps.value.indexOf(active)
  } else {
    active.splice(index, 0, active.splice(dragged.value.index, 1)[0])
  }
  dragged.value = null
  dropTarget.value = null
}

function save() {
  if (!valid.value) return

  const sounds = steps.value.map(step => soundsOf(step))
  const sequence: AnimationSequence = {
    name: name.value.trim(),
    steps: steps.value.map(step => step.map(cleanEntry)),
  }

  if (sounds.some(step => step.length)) sequence.sounds = sounds

  emit("save", sequence)
}
</script>

<template>
  <Dialog :open="true" class="sequence-modal" @close="emit('close')">
    <div class="sequence-backdrop" aria-hidden="true" />
    <div class="sequence-container">
      <DialogPanel class="sequence-panel" @dragend="dragged = null; dropTarget = null">
        <header>
          <DialogTitle>{{ t('preview.editSequence') }}</DialogTitle>
          <button type="button" class="icon" :aria-label="t('preview.closeEditor')" @click="emit('close')">
            <X :size="16" />
          </button>
        </header>
        <form @submit.prevent="save">
          <div class="name-row">
            <label class="name">{{ t('preview.name') }}<input v-model="name" required /></label>
            <button type="button" :title="t('preview.importCutsceneHint')" @click="importCutscene">
              <Clapperboard :size="14" />{{ t('preview.importCutscene') }}
            </button>
          </div>
          <p v-if="importFailed" class="import-failed" role="alert">{{ t('preview.importCutsceneMissing') }}</p>
          <div class="tabs" role="tablist" :aria-label="t('preview.sequenceSteps')">
            <div v-for="(_, index) in steps" :key="index" class="tab" :class="{
              active: selected === index,
              dropping: dragged?.type === 'step' && dropTarget === index,
            }" draggable="true" @dragstart="startDrag($event, 'step', index)"
              @dragover="dragOver($event, 'step', index)" @drop.prevent.stop="drop('step', index)">
              <button :id="'sequence-tab-' + index" type="button" role="tab" :aria-selected="selected === index"
                aria-controls="sequence-step" @click="selected = index">{{ t('preview.step', { number: index + 1 })
                }}</button>
              <button type="button" class="icon" :aria-label="t('preview.closeStep', { number: index + 1 })"
                @click="removeStep(index)">
                <X :size="14" />
              </button>
            </div>
            <div class="tab add-tab"><button type="button" :aria-label="t('preview.addStep')" @click="addStep">
                <Plus :size="16" />
              </button></div>
          </div>
          <div v-if="steps[selected]" id="sequence-step" role="tabpanel" :aria-labelledby="'sequence-tab-' + selected">
            <div class="columns"><span /><span>{{ t('preview.animation') }}</span><span>{{ t('preview.startAfter')
                }}</span><span>{{ t('preview.playFor') }}</span><span /></div>
            <div v-for="(entry, index) in steps[selected]" :key="index" class="animation-row"
              :class="{ dropping: dragged?.type === 'animation' && dropTarget === index }"
              @dragover="dragOver($event, 'animation', index)" @drop.prevent.stop="drop('animation', index)">
              <button type="button" class="icon grip" draggable="true"
                :aria-label="t('preview.reorderAnimation', { number: index + 1 })"
                @dragstart.stop="startDrag($event, 'animation', index)">
                <GripVertical :size="14" />
              </button>
              <div class="animation-choice"><select v-model="entry.animation"
                  :aria-label="t('preview.animationNumber', { number: index + 1 })">
                  <option v-for="animation in animations" :key="animation">{{ animation }}</option>
                </select>
                <button type="button" class="icon" :aria-label="t('preview.loopNumber', { number: index + 1 })"
                  :title="t('preview.loopDuration')" :aria-pressed="!!entry.loop || entry.times !== undefined"
                  :disabled="entry.times !== undefined" @click="entry.loop = !entry.loop">
                  <Repeat :size="14" />
                </button>
                <button type="button" class="icon" :aria-label="t('preview.moreSettingsNumber', { number: index + 1 })"
                  :title="t('preview.moreSettings')" :aria-expanded="expanded.has(entry)"
                  :aria-pressed="hasOptional(entry)" @click="toggleExpanded(entry)">
                  <SlidersHorizontal :size="14" />
                </button>
                <button v-if="hasAnimationSound(entry.animation)" type="button" class="icon"
                  :aria-label="t('preview.ownSoundNumber', { number: index + 1 })" :title="t('preview.ownSound')"
                  :aria-pressed="!entry.muted" @click="entry.muted = !entry.muted">
                  <VolumeX v-if="entry.muted" :size="14" />
                  <Volume2 v-else :size="14" />
                </button>
              </div>
              <div class="time"><input v-model.number="entry.delay" type="number" min="0" step="any" required
                  :aria-label="t('preview.delayNumber', { number: index + 1 })" /><span>s</span></div>
              <div class="duration">
                <input v-if="playMode(entry) === 'times'" v-model.number="entry.times" type="number" min="1" step="1"
                  required :aria-label="t('preview.durationNumber', { number: index + 1 })" />
                <input v-else-if="playMode(entry) === 'seconds'" v-model.number="entry.duration" type="number"
                  min="0.001" step="any" required :aria-label="t('preview.durationNumber', { number: index + 1 })" />
                <input v-else type="number" disabled :placeholder="lengthHint(entry)"
                  :title="t('preview.animationLength')"
                  :aria-label="t('preview.durationNumber', { number: index + 1 })" />
                <select :value="playMode(entry)" :aria-label="t('preview.playModeNumber', { number: index + 1 })"
                  @change="setPlayMode(entry, ($event.target as HTMLSelectElement).value as PlayMode)">
                  <option value="auto">{{ t('preview.auto') }}</option>
                  <option value="seconds">{{ t('preview.seconds') }}</option>
                  <option value="times">{{ t('preview.times') }}</option>
                </select>
              </div>
              <button type="button" class="icon" :aria-label="t('preview.removeAnimation', { number: index + 1 })"
                @click="steps[selected].splice(index, 1)">
                <X :size="14" />
              </button>
              <div v-if="expanded.has(entry)" class="more-settings">
                <label>{{ t('preview.startFrom') }}
                  <div class="time"><input v-model.number="entry.startFrom" type="number" min="0" step="any"
                      placeholder="0" /><span>s</span></div>
                </label>
                <label>{{ t('preview.speed') }}
                  <input v-model.number="entry.speed" type="number" min="0.01" step="any" placeholder="1" />
                </label>
                <label>{{ t('preview.blendIn') }}
                  <div class="time"><input v-model.number="entry.blendIn" type="number" min="0" step="any"
                      placeholder="0" /><span>s</span></div>
                </label>
                <label>{{ t('preview.blendOut') }}
                  <div class="time"><input v-model.number="entry.blendOut" type="number" min="0" step="any"
                      placeholder="0" /><span>s</span></div>
                </label>
                <p>{{ t('preview.moreSettingsHelp') }}</p>
              </div>
            </div>
            <button type="button" class="add-animation"
              @click="steps[selected].push({ animation: animations[0] ?? '', delay: 0, duration: null })">
              <Plus :size="14" />{{ t('preview.addAnimation') }}
            </button>

            <h3 class="sounds-title">{{ t('preview.sounds') }}</h3>
            <p v-if="!sounds.length" class="empty">{{ t('preview.noSounds') }}</p>
            <template v-else>
              <div v-if="soundsOf(steps[selected]).length" class="columns sound-columns"><span /><span>{{
                t('preview.sound.title') }}</span><span>{{ t('preview.startAfter') }}</span><span>{{
                  t('preview.length') }}</span><span /></div>
              <div v-for="(entry, index) in soundsOf(steps[selected])" :key="index" class="sound-row">
                <button type="button" class="icon" :aria-label="t('preview.listenSound', { number: index + 1 })"
                  :title="t('preview.listen')" :disabled="!knownSound(entry.sound)"
                  @click="emit('previewSound', entry.sound)">
                  <Play :size="14" />
                </button>
                <select v-model="entry.sound" :aria-label="t('preview.soundNumber', { number: index + 1 })"
                  @change="emit('stopSound')">
                  <option v-if="!knownSound(entry.sound)" :value="entry.sound">{{ t('preview.missingSound') }}</option>
                  <optgroup v-if="cutsceneSounds.length" :label="t('preview.cutsceneSounds')">
                    <option v-for="clip in cutsceneSounds" :key="clip.id" :value="clip.id">{{ soundLabel(clip) }}
                    </option>
                  </optgroup>
                  <optgroup v-if="voiceSounds.length" :label="t('preview.voiceSounds')">
                    <option v-for="clip in voiceSounds" :key="clip.id" :value="clip.id">{{ soundLabel(clip) }}</option>
                  </optgroup>
                  <optgroup v-if="effectSounds.length" :label="t('preview.effectSounds')">
                    <option v-for="clip in effectSounds" :key="clip.id" :value="clip.id">{{ soundLabel(clip) }}
                    </option>
                  </optgroup>
                </select>
                <div class="time"><input v-model.number="entry.delay" type="number" min="0" step="any" required
                    :aria-label="t('preview.soundDelayNumber', { number: index + 1 })" /><span>s</span></div>
                <span class="sound-length">{{ soundLength(entry.sound) }}</span>
                <button type="button" class="icon" :aria-label="t('preview.removeSound', { number: index + 1 })"
                  @click="removeSound(index)">
                  <X :size="14" />
                </button>
              </div>
              <div class="sound-actions">
                <button type="button" class="add-animation" @click="addSound">
                  <Plus :size="14" />{{ t('preview.addSound') }}
                </button>
                <button v-if="cutsceneSounds.length" type="button" class="add-animation" :title="t('preview.addCutsceneSoundsHint')"
                  @click="addCutsceneSounds">
                  <Plus :size="14" />{{ t('preview.addCutsceneSounds') }}
                </button>
              </div>
            </template>
          </div>
          <p>{{ t('preview.sequenceHelp') }}</p>
          <footer><button type="submit" :disabled="!valid">{{ t('preview.saveSequence') }}</button></footer>
        </form>
      </DialogPanel>
    </div>
  </Dialog>
</template>

<style scoped>
:global(.sequence-modal) {
  position: relative;
  z-index: 10000;
}

.sequence-backdrop {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / .55);
}

.sequence-container {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow-y: auto;
}

.sequence-panel {
  width: 720px;
  max-width: 100%;
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-app);
  color: var(--text-primary);
  font-size: 13px;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

header h2 {
  font-size: 14px;
  font-weight: 500;
}

button,
input,
select {
  min-width: 0;
  height: 30px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  background: var(--surface-input);
  color: inherit;
  font: inherit;
  padding: 0 8px;
}

button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
}

button:hover {
  background: var(--state-hover);
}

button:disabled {
  opacity: .45;
  cursor: default;
}

.icon {
  width: 24px;
  padding: 0;
  border: 0;
  background: transparent;
}

.name-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-bottom: 18px;
}

.name {
  display: grid;
  flex: 1;
  gap: 7px;
}

.import-failed {
  margin: -10px 0 18px;
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
  border-bottom: 1px solid var(--border-default);
  margin-bottom: 18px;
}

.tab {
  display: flex;
  align-items: center;
  padding: 0 3px;
  border: 1px solid var(--border-default);
  border-bottom: 2px solid transparent;
  border-radius: 4px 4px 0 0;
  background: var(--surface-input);
  cursor: grab;
}

.tab button {
  border: 0;
  background: transparent;
}

.tab.active {
  border-bottom-color: var(--accent);
  background: var(--state-hover);
}

.tab .icon {
  color: var(--text-secondary);
}

.add-tab {
  cursor: pointer;
}

.columns,
.animation-row {
  display: grid;
  grid-template-columns: 20px minmax(90px, 1fr) 90px 180px 24px;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.columns {
  color: var(--text-secondary);
  font-size: 12px;
}

.grip {
  width: 20px;
  cursor: grab;
  color: var(--text-secondary);
}

.time {
  position: relative;
  min-width: 0;
}

.time input {
  width: 100%;
  padding-right: 20px;
}

.time span {
  position: absolute;
  right: 7px;
  top: 6px;
  color: var(--text-secondary);
  pointer-events: none;
}

.animation-choice {
  display: flex;
  gap: 4px;
  min-width: 0;
}

.animation-choice select {
  flex: 1;
}

.animation-choice button[aria-pressed="true"] {
  color: var(--accent);
  background: var(--state-hover);
}

.duration {
  display: flex;
  gap: 4px;
}

.duration input {
  flex: 1;
  width: 0;
}

.duration select {
  flex: 0 0 auto;
  width: 90px;
}

.add-animation {
  margin: 4px 0 18px 28px;
  background: transparent;
}

.more-settings {
  grid-column: 2 / -1;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
}

.more-settings label {
  display: grid;
  gap: 4px;
  color: var(--text-secondary);
  font-size: 12px;
}

.more-settings input {
  width: 100%;
}

.more-settings p {
  grid-column: 1 / -1;
}

.sounds-title {
  margin: 4px 0 10px;
  font-size: 13px;
  font-weight: 500;
}

.empty {
  margin-bottom: 18px;
}

.sound-row {
  display: grid;
  grid-template-columns: 20px minmax(90px, 1fr) 90px 180px 24px;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

.sound-length {
  color: var(--text-secondary);
  font-size: 12px;
}

.sound-actions {
  display: flex;
  flex-wrap: wrap;
}

.sound-actions .add-animation + .add-animation {
  margin-left: 8px;
}

p {
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
}

footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 18px;
}

.tab.dropping {
  box-shadow: inset 2px 0 var(--accent);
}

.animation-row.dropping {
  box-shadow: 0 -2px var(--accent);
}

@media (max-width: 520px) {
  .more-settings {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sequence-container {
    padding: 8px;
  }

  .sequence-panel {
    padding: 12px;
  }

  .columns,
  .animation-row,
  .sound-row {
    grid-template-columns: 16px minmax(60px, 1fr) 60px 130px 20px;
    gap: 4px;
  }

  input,
  select {
    padding-left: 4px;
  }

  .duration select {
    width: 72px;
  }
}
</style>
