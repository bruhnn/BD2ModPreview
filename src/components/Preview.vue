<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import {
  WifiOff,
  FileQuestion,
  ImageOff,
  FileWarning,
  CircleAlert,
  Scan,
  Camera,
  ExternalLink,
  Flame,
  GripVertical,
  PanelRightClose,
  PanelBottomClose,
  Play,
  Pause,
  Repeat,
  Hand,
  Eye,
  EyeOff,
  Check,
  Circle,
  LoaderCircle,
  Clapperboard,
  Images,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Focus,
  Image,
  Layers,
  Maximize,
  Palette,
  Shirt,
  Pencil,
  Plus,
  RotateCcw,
  SkipBack,
  Trash2,
  X,
  Expand,
  Shrink,
  TriangleAlert,
} from "@lucide/vue";
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { onClickOutside, useEventListener, useTimeoutFn } from "@vueuse/core";
import { autoUpdate, flip, offset, shift, useFloating } from "@floating-ui/vue";

import { platform } from "../backends";

import { usePreviewDrag } from "../composables/usePreviewDrag";
import { useTeleportTarget } from "../composables/useTeleportTarget";
import { usePreview } from "../composables/usePreview";
import { useModManagerStore } from "../stores/modManager";
import { usePreviewerStore } from "../stores/previewer";
import { useUIStore } from "../stores/ui";
import { useHistory } from "../composables/useHistory";
import { errorText, useLogger } from "../composables/useLogger";

import SequenceEditor from "./modals/SequenceEditor.vue";
import ScreenshotDialog from "./modals/ScreenshotDialog.vue";
import RecentFolderItem from "./RecentFolderItem.vue";
import PreviewDownloads from "./PreviewDownloads.vue";
import SoundMixer from "./SoundMixer.vue";

import type { HistoryItem } from "../types/history";
import type {
  AnimationSequence,
  SoundClip,
  ScreenshotInfo,
  ScreenshotOptions,
} from "../types/spine";

import { fileName, type LoadCause } from "../composables/previewErrors";

const errorIcons = {
  network: WifiOff,
  skeletonMissing: FileQuestion,
  atlasMissing: FileQuestion,
  textureMissing: ImageOff,
  textureFailed: ImageOff,
  unreadable: FileWarning,
  invalid: FileWarning,
  unknown: CircleAlert,
};
function errorIcon(cause: LoadCause) {
  return errorIcons[cause];
}

const { t, te } = useI18n();

const props = defineProps<{
  previewId: string;
  canAddRight: boolean;
  canAddBottom: boolean;
}>();

const previewerStore = usePreviewerStore();
const uiStore = useUIStore();
const datingButton = ref<HTMLElement | null>(null);
const datingTooltip = ref<HTMLElement | null>(null);
const datingTooltipOpen = ref(false);

const { start: closeDatingTooltip, stop: keepDatingTooltip } = useTimeoutFn(
  () => {
    datingTooltipOpen.value = false;
  },
  150,
  { immediate: false },
);

const { floatingStyles: datingTooltipStyles } = useFloating(
  datingButton,
  datingTooltip,
  {
    placement: "top-end",
    strategy: "fixed",
    middleware: [offset(8), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  },
);

const fixButton = ref<HTMLElement | null>(null);
const fixTooltip = ref<HTMLElement | null>(null);
const fixTooltipOpen = ref(false);

const { start: closeFixTooltip, stop: keepFixTooltip } = useTimeoutFn(
  () => {
    fixTooltipOpen.value = false;
  },
  150,
  { immediate: false },
);

const { floatingStyles: fixTooltipStyles } = useFloating(
  fixButton,
  fixTooltip,
  {
    placement: "bottom-start",
    strategy: "fixed",
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  },
);

function openFixTooltip() {
  keepFixTooltip();
  fixTooltipOpen.value = true;
}

const gameBackground = computed(
  () => previewerStore.getPreview(props.previewId)?.gameBackground ?? null,
);

function toggleGameBackground() {
  settings.value!.background =
    settings.value!.background.type === "game"
      ? { type: "theme" }
      : { type: "game" };
}

const playerContainer = useTemplateRef("player-container");
const panel = useTemplateRef("panel");
const teleportTarget = useTeleportTarget()

const fullscreen = ref(false)

async function toggleFullscreen() {
  try {
    if (fullscreen.value) await document.exitFullscreen()
    else await panel.value?.requestFullscreen()
  } catch (error) {
    logMessage("Could not change fullscreen", "warning", {
      Preview: title.value,
      Error: errorText(error),
    })
  }
}

useEventListener(document, "fullscreenchange", () => {
  const value = document.fullscreenElement === panel.value

  if (value === fullscreen.value) return

  fullscreen.value = value
  platform.setWindowFullscreen(value).catch(() => {})

  if (value) {
    showFullscreenHint()
  } else {
    hideFullscreenHint()
    hideControlsNow()
  }
})

const CONTROLS_HOVER_HEIGHT = 120
const controlsVisible = ref(false)

const { start: hideControlsLater, stop: stopHidingControls } = useTimeoutFn(
  () => {
    controlsVisible.value = false
  },
  400,
  { immediate: false },
)

function showControls() {
  stopHidingControls()
  controlsVisible.value = true
}

function hideControlsNow() {
  stopHidingControls()
  controlsVisible.value = false
}

useEventListener(panel, "pointermove", (event: PointerEvent) => {
  if (!fullscreen.value || !panel.value || fullscreenHint.value) return

  const bottom = panel.value.getBoundingClientRect().bottom

  if (event.clientY >= bottom - CONTROLS_HOVER_HEIGHT) showControls()
  else if (controlsVisible.value) hideControlsLater()
})

useEventListener(panel, "pointerleave", () => {
  if (fullscreen.value && !fullscreenHint.value) hideControlsLater()
})

const datingControlsVisible = ref(false)

const { start: hideDatingControlsLater, stop: stopHidingDatingControls } = useTimeoutFn(
  () => {
    datingControlsVisible.value = false
  },
  400,
  { immediate: false },
)

useEventListener(panel, "pointermove", (event: PointerEvent) => {
  if (!fullscreen.value || !panel.value) return

  const { left, right } = panel.value.getBoundingClientRect()

  if (Math.min(event.clientX - left, right - event.clientX) < CONTROLS_HOVER_HEIGHT) {
    stopHidingDatingControls()
    datingControlsVisible.value = true
  } else if (datingControlsVisible.value) hideDatingControlsLater()
})

useEventListener(panel, "pointerleave", () => {
  if (fullscreen.value) hideDatingControlsLater()
})

const fullscreenHint = ref(false)

const { start: hideFullscreenHintLater, stop: stopFullscreenHintTimer } = useTimeoutFn(
  () => {
    fullscreenHint.value = false
    hideControlsLater()
  },
  3000,
  { immediate: false },
)

function showFullscreenHint() {
  fullscreenHint.value = true
  showControls()
  hideFullscreenHintLater()
}

function hideFullscreenHint() {
  stopFullscreenHintTimer()
  fullscreenHint.value = false
}

const {
  cutsceneAvailable,
  cutsceneActive,
  globalCutscene,
  cutsceneIncomplete,
  gameBackgroundImages,
  loadingGameImage,
  selectGameBackgroundImage,
  isGameBackgroundImageSelected,
  playGameCutscene,
  minigameAvailable,
  minigameEnabled,
  minigameFever,
  minigameFeverAvailable,
  datingPoseLoadFailed,
  datingPoseError,
  datingMarkers,
  datingGroups,
  datingGroup,
  selectDatingGroup,
  datingTools,
  datingTool,
  selectDatingTool,
  datingGauge,
  datingGaugeRange,
  isDating,
  datingAvailable,
  datingAudioLocked,
  datingEnabled,
  showDatingPoints,
  showDatingAreas,
  error,
  errorInfo,
  skeletonFix,
  isLoading,
  loadSteps,
  retry,
  title,
  source,
  settings,
  currentAnimation,
  allAnimations,
  globalAnimation,
  paused,
  loopAnimation,
  animationSelection,
  playbackTime,
  duration,
  seek,
  restart,
  resetCamera,
  fitCharacter,
  centerCharacter,
  skins,
  skin,
  altVersions,
  altVersion,
  layers,
  highlightedLayer,
  hiddenLayers,
  sequences,
  activeSequence,
  animationLength,
  hasAnimationSound,
  soundClips,
  sequenceFromCutscene,
  previewSound,
  stopPreviewSound,
  playSequence,
  stopSequence,
  takeScreenshot,
  screenshotInfo,
} = usePreview(props.previewId, playerContainer);

const { isDragging, dropTarget, startDrag, moveDrag, finishDrag, cancelDrag } =
  usePreviewDrag(({ row, column, newRow }) => {
    previewerStore.movePreview(props.previewId, row, column, newRow);
  });

const modManager = useModManagerStore();
const { history } = useHistory();
const { logMessage } = useLogger();

const animationsOpen = ref(false);
const sequenceEditorOpen = ref(false);
const editingSequence = ref<number | null>(null);
const editorSounds = shallowRef<SoundClip[]>([]);
const animationButton = ref<HTMLElement | null>(null);
const animationPopover = ref<HTMLElement | null>(null);
const altOpen = ref(false);
const altButton = ref<HTMLElement | null>(null);
const altPopover = ref<HTMLElement | null>(null);
const posesOpen = ref(false);
const posesButton = ref<HTMLElement | null>(null);
const posesPopover = ref<HTMLElement | null>(null);

const syncGroup = computed({
  get: () => previewerStore.getPreview(props.previewId)?.syncGroup ?? 0,
  set: (value: number) => {
    const preview = previewerStore.getPreview(props.previewId);

    if (preview) preview.syncGroup = value || null;
  },
});

const progressPercent = computed(() => {
  if (!duration.value) return "0%"

  const ratio = Math.min(playbackTime.value / duration.value, 1)

  return `${ratio * 100}%`
})

const layersOpen = ref(false);
const layerSearch = ref("");
const layersButton = ref<HTMLElement | null>(null);
const layersPopover = ref<HTMLElement | null>(null);
const contextOpen = ref(false);
const contextPopover = ref<HTMLElement | null>(null);
const contextPoint = ref({ getBoundingClientRect: () => new DOMRect() });
const submenu = ref<"background" | "skin" | null>(null);
const submenuButton = ref<HTMLElement | null>(null);
const submenuPopover = ref<HTMLElement | null>(null);
const colorInput = ref<HTMLInputElement | null>(null);
const backgroundInput = ref<HTMLInputElement | null>(null);
const modBackgrounds = ref<[string, string][]>([]);
const backgroundsLoading = ref(false);
const backgroundsError = ref(false);
const isOpening = ref(false);
const recentExpanded = ref(true);

const filteredLayers = computed(() =>
  layers.value.filter((layer) =>
    layer.toLowerCase().includes(layerSearch.value.trim().toLowerCase()),
  ),
);

const managerMod = computed(() => {
  if (source.value?.type !== "folder") return null;

  const path = source.value.path
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();

  return (
    modManager.mods.find(
      (mod) =>
        mod.path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() === path,
    ) ?? null
  );
});

const managerDisabled = computed(
  () =>
    !modManager.connected ||
    !managerMod.value ||
    managerMod.value.errors.length > 0 ||
    modManager.pending.includes(managerMod.value.name),
);

const managerHint = computed(() =>
  !modManager.connected
    ? t("preview.managerDisconnected")
    : !managerMod.value
      ? t("preview.managerUnknown")
      : managerMod.value.errors.length
        ? t("preview.managerModErrors")
        : t("preview.managerEnable"),
);
const recentFolders = computed(() =>
  history.value.filter((item) => item.source.type === "folder").slice(0, 5),
);

const { floatingStyles: animationStyles } = useFloating(
  animationButton,
  animationPopover,
  {
    placement: "top-end",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip(), shift({ padding: 8 })],
  },
);

const { floatingStyles: altStyles } = useFloating(altButton, altPopover, {
  placement: "top-end",
  strategy: "fixed",
  whileElementsMounted: autoUpdate,
  middleware: [offset(6), flip(), shift({ padding: 8 })],
});

const { floatingStyles: posesStyles } = useFloating(posesButton, posesPopover, {
  placement: "top-start",
  strategy: "fixed",
  whileElementsMounted: autoUpdate,
  middleware: [offset(6), flip(), shift({ padding: 8 })],
});

const { floatingStyles: layerStyles } = useFloating(
  layersButton,
  layersPopover,
  {
    placement: "top-end",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip(), shift({ padding: 8 })],
  },
);

const { floatingStyles: submenuStyles } = useFloating(
  submenuButton,
  submenuPopover,
  {
    placement: "right-start",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [flip(), shift({ padding: 8 })],
  },
);

const { floatingStyles: contextStyles } = useFloating(
  contextPoint,
  contextPopover,
  {
    placement: "bottom-start",
    strategy: "fixed",
    whileElementsMounted: autoUpdate,
    middleware: [flip(), shift({ padding: 8 })],
  },
);

function poseName(pose?: { id: number } | null) {
  const index = datingGroups.value.findIndex((item) => item.id === pose?.id);

  return index < 0 ? "" : t("preview.datingStage", { number: index + 1 });
}

function variantName(version: number) {
  const key = `preview.variants.v${version}`;

  return te(key) ? t(key) : "";
}

const toolIcons = import.meta.glob<string>("../assets/dating-tools/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

const toolIcon = (id: number) => toolIcons[`../assets/dating-tools/${id}.webp`];

function toolName(id: number) {
  return id === 0 ? t("preview.noTool") : t("preview.datingTool", { id });
}

function openSequence(index: number | null) {
  editingSequence.value = index;
  editorSounds.value = soundClips();
  animationsOpen.value = false;
  sequenceEditorOpen.value = true;
}

function closeSequenceEditor() {
  stopPreviewSound();
  sequenceEditorOpen.value = false;
}

function saveSequence(sequence: AnimationSequence) {
  if (editingSequence.value === null) sequences.value.push(sequence);
  else {
    const playing =
      activeSequence.value === sequences.value[editingSequence.value];

    sequences.value[editingSequence.value] = sequence;
    if (playing) playSequence(sequence);
  }

  closeSequenceEditor();
}

function deleteSequence(index: number) {
  if (activeSequence.value === sequences.value[index]) stopSequence();
  sequences.value.splice(index, 1);
}

const savingScreenshot = ref(false);
const screenshotDialog = ref<ScreenshotInfo | null>(null);

function openScreenshotDialog() {
  if (savingScreenshot.value || !source.value) return;

  screenshotDialog.value = screenshotInfo();
  if (!screenshotDialog.value)
    logMessage("Could not take a screenshot, nothing is loaded", "error");
}

async function saveScreenshot(options: ScreenshotOptions) {
  screenshotDialog.value = null;
  if (savingScreenshot.value || !source.value) return;

  savingScreenshot.value = true;

  try {
    const png = await takeScreenshot(options);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");

    const name = (title.value || "preview")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .trim();

    const path = await platform.saveFile(
      `${name}_${stamp}.png`,
      [{ name: "PNG", extensions: ["png"] }],
      new Uint8Array(await png.arrayBuffer()),
    );

    if (!path) return;

    logMessage("Screenshot saved", "success", { File: path });
  } catch (error) {
    logMessage("Could not save the screenshot", "error", {
      Error: errorText(error),
    });
  } finally {
    savingScreenshot.value = false;
  }
}

async function copyScreenshot(options: ScreenshotOptions) {
  screenshotDialog.value = null;
  if (savingScreenshot.value || !source.value) return;

  savingScreenshot.value = true;

  try {
    const png = await takeScreenshot(options);

    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    logMessage(t("screenshotDialog.copied"), "success");
  } catch (error) {
    logMessage("Could not copy the screenshot", "error", {
      Error: errorText(error),
    });
  } finally {
    savingScreenshot.value = false;
  }
}

function openSubmenu(name: "background" | "skin", event: Event) {
  if (name === "skin" && skins.value.length < 2) return;
  submenuButton.value = event.currentTarget as HTMLElement;
  submenu.value = name;
}

async function openContext(event: MouseEvent | KeyboardEvent) {
  if (!source.value) return;

  const rect = playerContainer.value!.getBoundingClientRect();
  const x =
    event instanceof MouseEvent ? event.clientX : rect.left + rect.width / 2;
  const y =
    event instanceof MouseEvent ? event.clientY : rect.top + rect.height / 2;

  contextPoint.value = { getBoundingClientRect: () => new DOMRect(x, y, 0, 0) };
  animationsOpen.value = false;
  layersOpen.value = false;
  submenu.value = null;
  contextOpen.value = true;
  await nextTick();
  contextPopover.value
    ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
    ?.focus();
}

function closeContext() {
  contextOpen.value = false;
  playerContainer.value?.focus();
}

function onPreviewKeydown(event: KeyboardEvent) {
  if (event.key === "F11" && !event.repeat) {
    event.preventDefault()
    toggleFullscreen()
    return
  }

  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  if (
    (event.target as HTMLElement).closest(
      "input, select, textarea, [contenteditable=true]",
    )
  )
    return;
  if (!allAnimations.value.length) return;

  switch (event.key.toLowerCase()) {
    case "f":
      fitCharacter();
      break;
    case "c":
      centerCharacter();
      break;
    case "r":
      resetCamera();
      break;
    case "s":
      if (!event.shiftKey) return;
      closeContext();
      openSequence(null);
      break;
    default:
      return;
  }

  event.preventDefault();
  if (contextOpen.value) closeContext();
}

function selectBackground(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    if (settings.value)
      settings.value.background = {
        type: "image",
        path: reader.result as string,
      };
  };

  reader.readAsDataURL(file);
  input.value = "";
}

function changeEnabled(event: Event) {
  const input = event.target as HTMLInputElement;
  const enabled = input.checked;

  input.checked = managerMod.value?.enabled ?? false;
  if (managerMod.value && !managerDisabled.value)
    modManager.setEnabled(managerMod.value, enabled);
}

function openRecentFolder(item: HistoryItem) {
  if (item.source.type !== "folder") return;

  const preview = previewerStore.getPreview(props.previewId);

  if (!preview) return;
  preview.title =
    item.source.path.split(/[\\/]/).filter(Boolean).pop() || item.source.path;
  preview.source = { type: "folder", path: item.source.path };
}

function addPreview(direction: "right" | "bottom") {
  if (previewerStore.previewLimitReached) return;

  const current = previewerStore.getPreview(props.previewId);

  if (!current) return;

  const position =
    direction === "right"
      ? { row: current.pos.row, column: current.pos.column + 1 }
      : { row: current.pos.row + 1, column: 0 };

  for (const preview of previewerStore.previewers) {
    if (direction === "right") {
      if (
        preview.pos.row === position.row &&
        preview.pos.column >= position.column
      ) {
        preview.pos.column++;
      }
    } else if (preview.pos.row >= position.row) {
      preview.pos.row++;
    }
  }

  previewerStore.openPreview(t("preview.newPreview"), null, position);
}

async function selectFolder() {
  if (isOpening.value) return;
  isOpening.value = true;

  try {
    const path = await platform.pickFolder();

    if (!path) return;

    const preview = previewerStore.getPreview(props.previewId);

    if (!preview) return;
    preview.title = path.split(/[\\/]/).filter(Boolean).pop() || path;
    preview.source = { type: "folder", path };
  } catch (error) {
    logMessage("Could not open the folder", "error", {
      Error: errorText(error),
    });
  } finally {
    isOpening.value = false;
  }
}

onClickOutside(altPopover, () => (altOpen.value = false), {
  ignore: [altButton],
});

onClickOutside(posesPopover, () => (posesOpen.value = false), {
  ignore: [posesButton],
});

onClickOutside(animationPopover, () => (animationsOpen.value = false), {
  ignore: [animationButton],
});

watch(layersOpen, (open) => {
  if (!open) highlightedLayer.value = "";
});

onClickOutside(layersPopover, () => (layersOpen.value = false), {
  ignore: [layersButton],
});

watch(
  [source, contextOpen, submenu],
  async ([value, open, menu], _previous, onCleanup) => {
    modBackgrounds.value = [];
    backgroundsError.value = false;
    backgroundsLoading.value = false;
    if (value?.type !== "folder" || !open || menu !== "background") return;

    let cancelled = false;

    onCleanup(() => (cancelled = true));
    backgroundsLoading.value = true;

    try {
      const images = await platform.getModBackgrounds(value.path);

      if (!cancelled) modBackgrounds.value = images;
    } catch (error) {
      if (!cancelled) backgroundsError.value = true;
      logMessage("Could not load the mod backgrounds", "error", {
        Error: errorText(error),
      });
    } finally {
      if (!cancelled) backgroundsLoading.value = false;
    }
  },
);

onClickOutside(contextPopover, () => (contextOpen.value = false), {
  ignore: [submenuPopover],
});

const errorExplanation = computed(() => {
  const issue = errorInfo.value;

  if (!issue) return "";

  const bothMissing =
    issue.origin === "online" &&
    ["skeletonMissing", "atlasMissing", "textureMissing"].includes(
      issue.cause,
    ) &&
    ["jsDelivr", "GitHub"].every((source) =>
      issue.results.some(
        (result) =>
          result.source === source &&
          result.cause === issue.cause &&
          result.file === issue.file,
      ),
    );

  return t(`loadError.${bothMissing ? "both" : issue.origin}.${issue.cause}`, {
    file: issue.file || t("loadError.unspecified"),
  });
});

const poseErrorMessage = computed(() => {
  const failure = datingPoseError.value;

  if (!failure) return "";

  const message = t("loadError.pose", {
    pose: failure.pose,
    cause: t(`loadError.titles.${failure.issue.cause}`),
  });

  return failure.issue.origin === "online" &&
    ["network", "textureFailed", "textureMissing"].includes(failure.issue.cause)
    ? `${message} ${t("loadError.tryAgain")}`
    : message;
});
</script>
<template>
  <Teleport :to="teleportTarget" :disabled="!fullscreen">
    <ScreenshotDialog
      v-if="screenshotDialog"
      :info="screenshotDialog"
      @close="screenshotDialog = null"
      @save="saveScreenshot"
      @copy="copyScreenshot"
    />
    <SequenceEditor
      v-if="sequenceEditorOpen"
      :animations="allAnimations"
      :animation-length="animationLength"
      :has-animation-sound="hasAnimationSound"
      :sounds="editorSounds"
      :cutscene-sequence="() => sequenceFromCutscene(t('preview.cutsceneSequenceName'))"
      :sequence="editingSequence === null ? null : sequences[editingSequence]"
      @close="closeSequenceEditor"
      @preview-sound="previewSound"
      @stop-sound="stopPreviewSound"
      @save="saveSequence"
    />
  </Teleport>

  <div
    :data-preview-id="props.previewId"
    ref="panel"
    class="preview-panel"
    :class="{
      dragging: isDragging,
      fullscreen,
      'controls-visible': controlsVisible,
      'dating-controls-visible': datingControlsVisible,
    }"
    :style="
      settings?.background.type === 'image'
        ? {
            backgroundImage: `url('${settings.background.path}')`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }
        : {
            background:
              settings?.background.type === 'color'
                ? settings.background.color
                : 'var(--surface-app)',
          }
    "
  >
    <Teleport to="body">
      <div
        v-if="isDragging && dropTarget"
        class="preview-drop-target"
        :style="{
          left: dropTarget.left + 'px',
          top: dropTarget.top + 'px',
          width: dropTarget.width + 'px',
          height: dropTarget.height + 'px',
        }"
        aria-hidden="true"
      >
        <Plus :size="16" />
      </div>
    </Teleport>

    <Transition name="fullscreen-hint">
      <div v-if="fullscreenHint" class="fullscreen-hint" role="status">
        {{ t("preview.fullscreenHint") }}
      </div>
    </Transition>

    <div class="preview-titlebar">
      
      <label v-if="managerMod" class="mod-toggle" :title="managerHint">
        <input
          :checked="managerMod?.enabled ?? false"
          :disabled="managerDisabled"
          @change="changeEnabled"
          type="checkbox"
          :aria-label="managerHint"
          class="preview-checkbox"
        />
        <Check
          class="checkbox-tick"
          :size="14"
          :stroke-width="3"
          color="var(--text-on-accent)"
          aria-hidden="true"
        />
      </label>
      <span
        v-if="managerMod && modManager.errors[managerMod.name]"
        class="mod-error"
        role="alert"
        :title="modManager.errors[managerMod.name]"
        >{{ modManager.errors[managerMod.name] }}</span
      >
      <button
        v-if="skeletonFix"
        ref="fixButton"
        type="button"
        class="preview-titlebar-action skeleton-fix-button"
        :aria-label="t('preview.skeletonFix.title', { file: skeletonFix.file })"
        :aria-expanded="fixTooltipOpen"
        @mouseenter="openFixTooltip()"
        @mouseleave="closeFixTooltip()"
        @focus="openFixTooltip()"
        @blur="closeFixTooltip()"
        @keydown.esc="fixTooltipOpen = false"
      >
        <TriangleAlert :size="16" aria-hidden="true" />
      </button>
      <Teleport :to="teleportTarget">
        <div
          v-if="skeletonFix && fixTooltipOpen"
          ref="fixTooltip"
          :style="fixTooltipStyles"
          class="skeleton-fix-tooltip"
          role="tooltip"
          @mouseenter="keepFixTooltip()"
          @mouseleave="closeFixTooltip()"
        >
          <p class="skeleton-fix-title">
            {{ t("preview.skeletonFix.title", { file: skeletonFix.file }) }}
          </p>
          <ul>
            <li v-if="skeletonFix.syntaxError">
              {{
                skeletonFix.syntaxLine
                  ? t("preview.skeletonFix.syntaxAt", {
                      line: skeletonFix.syntaxLine,
                      column: skeletonFix.syntaxColumn,
                    })
                  : t("preview.skeletonFix.syntax")
              }}
            </li>
            <li v-if="skeletonFix.cutOff">
              {{ t("preview.skeletonFix.cutOff") }}
              <template v-if="skeletonFix.incomplete">
                {{
                  t(`preview.skeletonFix.incomplete.${skeletonFix.incomplete.kind}`, {
                    name: skeletonFix.incomplete.name,
                  })
                }}
              </template>
            </li>
            <li v-if="skeletonFix.removed.length">
              {{
                t(
                  "preview.skeletonFix.removed",
                  { count: skeletonFix.removed.length },
                  skeletonFix.removed.length,
                )
              }}
            </li>
          </ul>
        </div>
      </Teleport>
      <span :title="title" class="preview-name">{{ title }}</span>
      <div
        class="preview-sync-groups"
        role="group"
        :aria-label="t('preview.syncGroups')"
      >
        <button
          v-for="group in [1, 2, 3]"
          :key="group"
          type="button"
          class="preview-titlebar-action"
          :aria-pressed="
            previewerStore.getPreview(props.previewId)?.syncGroup === group
          "
          :title="t('preview.syncGroup', { group })"
          :aria-label="t('preview.syncGroup', { group })"
          @click="previewerStore.toggleSyncGroup(props.previewId, group)"
        >
          {{ group }}
        </button>
      </div>
      <select
        v-model.number="syncGroup"
        class="preview-sync-select"
        :aria-label="t('preview.syncGroups')"
        :title="t('preview.syncGroups')"
      >
        <option :value="0">{{ t("preview.none") }}</option>
        <option v-for="group in [1, 2, 3]" :key="group" :value="group">
          {{ group }}
        </option>
      </select>
      <button
        v-if="canAddRight"
        :disabled="previewerStore.previewLimitReached"
        type="button"
        :title="t('preview.addRight')"
        :aria-label="t('preview.addRight')"
        class="preview-titlebar-action"
        @click="addPreview('right')"
      >
        <PanelRightClose :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="canAddBottom"
        :disabled="previewerStore.previewLimitReached"
        type="button"
        :title="t('preview.addBottom')"
        :aria-label="t('preview.addBottom')"
        class="preview-titlebar-action"
        @click="addPreview('bottom')"
      >
        <PanelBottomClose :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        :title="t('preview.dragMove')"
        :aria-label="t('preview.rearrange')"
        class="preview-titlebar-action preview-grip"
        @pointerdown="startDrag"
        @pointermove="moveDrag"
        @pointerup="finishDrag"
        @pointercancel="cancelDrag"
        @lostpointercapture="cancelDrag"
        @keydown.esc="cancelDrag"
      >
        <GripVertical :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        :title="t('preview.closePreview')"
        :aria-label="t('preview.closePreview')"
        class="preview-close-button preview-close-button-small"
        @click="previewerStore.closePreview(props.previewId)"
      >
        <X :size="16" aria-hidden="true" />
      </button>
    </div>
    <div v-if="!source" class="empty-preview">
      <div class="empty-content">
        <div class="empty-header">
          <h3 class="empty-title">{{ t("preview.chooseFolder") }}</h3>
          <button
            type="button"
            :disabled="isOpening"
            @click="selectFolder"
            class="open-folder"
          >
            <FolderOpen :size="16" aria-hidden="true" />{{
              t("preview.openFolder")
            }}
          </button>
        </div>
        <div v-if="recentFolders.length" class="recent-section">
          <button
            type="button"
            class="recent-toggle"
            :aria-expanded="recentExpanded"
            :aria-controls="'recent-folders-' + props.previewId"
            @click="recentExpanded = !recentExpanded"
          >
            <ChevronDown
              :size="16"
              :class="{ collapsed: !recentExpanded }"
              aria-hidden="true"
            />
            {{ t("preview.recentFolders") }}
            <span class="recent-count">{{ recentFolders.length }}</span>
          </button>
          <div
            v-show="recentExpanded"
            :id="'recent-folders-' + props.previewId"
            class="recent-list"
          >
            <RecentFolderItem
              v-for="item in recentFolders"
              :key="item.id"
              :folder-history="item"
              @clicked="openRecentFolder"
            />
          </div>
        </div>
      </div>
    </div>
    <p
      v-if="cutsceneActive && cutsceneIncomplete"
      class="cutscene-warning"
      role="status"
    >
      {{ t("preview.cutsceneIncomplete") }}
    </p>
    <div v-if="source && error && errorInfo" class="preview-error" role="alert">
      <component
        :is="errorIcon(errorInfo.cause)"
        :size="20"
        class="error-icon"
        aria-hidden="true"
      />
      <p class="error-title">{{ t(`loadError.titles.${errorInfo.cause}`) }}</p>
      <p class="error-details">{{ errorExplanation }}</p>
      <button class="error-button" @click="retry">
        {{ t("common.retry") }}
      </button>
      <details :key="error" class="load-error-details">
        <summary>{{ t("loadError.details") }}</summary>
        <p v-if="source.type === 'folder'">
          {{ t("loadError.folderName") }}: {{ fileName(source.path) }}
        </p>
        <p>
          {{ t("loadError.file") }}:
          {{ errorInfo.file || t("loadError.unspecified") }}
        </p>
        <p v-for="(result, index) in errorInfo.results" :key="index">
          {{
            result.source === "folder" || result.source === "online"
              ? t(`loadError.${result.source}Label`)
              : result.source
          }}:
          {{ t(`loadError.titles.${result.cause}`) }}
          ({{ t("loadError.code") }}:
          {{ result.code || t("loadError.unavailable") }})
          <template v-if="result.file && result.file !== errorInfo.file">
            — {{ result.file }}</template
          >
        </p>
      </details>
    </div>
    <div v-show="source && !error" class="preview-stage">
      <div
        ref="player-container"
        :id="`player-container-${props.previewId}`"
        tabindex="0"
        class="player-container"
        @contextmenu.prevent="openContext"
        @pointerdown.capture="playerContainer?.focus()"
        @keydown="onPreviewKeydown"
        @keydown.shift.f10.prevent="openContext"
      />
      <PreviewDownloads :preview-id="props.previewId" />
      <div
        v-if="source && isLoading && !error"
        role="status"
        class="load-steps"
      >
        <ul>
          <li
            v-for="step in loadSteps"
            :key="step.key"
            :class="`load-step-${step.state}`"
          >
            <Check v-if="step.state === 'done'" :size="14" />
            <X v-else-if="step.state === 'error'" :size="14" />
            <LoaderCircle
              v-else-if="step.state === 'loading'"
              :size="14"
              class="load-step-spin"
            />
            <Circle v-else :size="14" />
            <span>{{
              step.key === "textures"
                ? step.total
                  ? t("preview.loadSteps.textureCount", {
                      loaded: step.loaded,
                      total: step.total,
                    })
                  : t("preview.loadSteps.textures")
                : step.name
            }}</span>
          </li>
        </ul>
      </div>
      <TransitionGroup
        v-if="datingEnabled && !isLoading"
        name="dating-point-fade"
        tag="div"
        class="dating-markers"
        aria-hidden="true"
      >
        <div
          v-for="marker in datingMarkers"
          :key="marker.key"
          class="dating-point-layer"
          :style="{
            color: marker.drag
              ? uiStore.datingPointStyle.dragColor
              : uiStore.datingPointStyle.clickColor,
          }"
        >
          <div v-if="showDatingAreas" class="dating-area" :style="marker.box" />
          <div
            v-if="showDatingPoints"
            class="dating-marker"
            :class="{
              pressed: marker.pressed,
              dragging: marker.dragging,
              hovered: marker.hovered,
            }"
            :style="{ left: `${marker.x}px`, top: `${marker.y}px` }"
          >
            <div
              class="dating-marker-motion"
              :style="{
                transform: `translate(${marker.dx}px, ${marker.dy}px)`,
              }"
            >
              <div
                class="dating-marker-scale"
                :style="{
                  transform: `scale(${uiStore.datingPointStyle.size / 100})`,
                }"
              >
                <span class="dating-marker-ring" />
                <span class="dating-marker-dot-position"
                  ><span
                    :key="marker.pop"
                    class="dating-marker-dot"
                    :class="{ pop: !!marker.pop }"
                /></span>
                <span
                  v-for="time in marker.ripples"
                  :key="time"
                  class="dating-marker-ripple"
                />
                <template v-if="marker.drag">
                  <span
                    v-for="rotation in [0, 90, 180, 270]"
                    :key="rotation"
                    class="dating-marker-arrow-axis"
                    :style="{ transform: `rotate(${rotation}deg)` }"
                  >
                    <span class="dating-marker-arrow-gap">
                      <ChevronRight
                        class="dating-marker-arrow"
                        :size="18"
                        :stroke-width="1.8"
                        aria-hidden="true"
                      />
                    </span>
                  </span>
                </template>
              </div>
            </div>
          </div>
        </div>
      </TransitionGroup>
      <div
        v-if="datingEnabled && !isLoading && datingTools.length > 1"
        class="dating-tools"
        role="group"
        :aria-label="t('preview.datingToolLabel')"
      >
        <button
          v-for="item in datingTools"
          :key="item.id"
          type="button"
          :title="toolName(item.id)"
          :aria-label="toolName(item.id)"
          :aria-pressed="datingTool === item.id"
          @click="selectDatingTool(item.id)"
        >
          <img v-if="toolIcon(item.id)" :src="toolIcon(item.id)" alt="" draggable="false" />
          <template v-else>{{ item.id }}</template>
        </button>
      </div>
      <div
        v-if="datingPoseLoadFailed && datingPoseError"
        :key="datingPoseError.attempt"
        class="dating-pose-error"
        role="alert"
      >
        <component
          :is="errorIcon(datingPoseError.issue.cause)"
          :size="16"
          class="error-icon"
          aria-hidden="true"
        />
        <span>{{ poseErrorMessage }}</span>
        <button
          type="button"
          :aria-label="t('preview.close')"
          @click="datingPoseLoadFailed = false"
        >
          <X :size="16" />
        </button>
      </div>
    </div>
    <div
      v-if="datingEnabled && datingGaugeRange"
      class="dating-gauge"
      :aria-label="t('preview.datingGauge')"
    >
      <span>{{ datingGaugeRange.y }}</span>
      <progress
        :value="datingGauge - datingGaugeRange.x"
        :max="datingGaugeRange.y - datingGaugeRange.x"
      />
      <span>{{ Math.round(datingGauge) }}</span>
    </div>
    <input
      v-if="settings"
      ref="colorInput"
      type="color"
      hidden
      :value="
        settings.background.type === 'color'
          ? settings.background.color
          : '#000000'
      "
      @input="
        settings.background = {
          type: 'color',
          color: ($event.target as HTMLInputElement).value,
        }
      "
    />
    <input
      ref="backgroundInput"
      type="file"
      accept="image/*"
      hidden
      @change="selectBackground"
    />
    <Teleport :to="teleportTarget">
      <div
        v-if="contextOpen && settings"
        ref="contextPopover"
        :style="contextStyles"
        class="preview-context"
        role="menu"
        :aria-label="t('preview.options')"
        @contextmenu.prevent
        @keydown="onPreviewKeydown"
        @keydown.esc.stop="closeContext"
      >
        <button
          type="button"
          role="menuitem"
          :disabled="!layers.length"
          @mouseenter="submenu = null"
          @click="
            fitCharacter();
            closeContext();
          "
          aria-keyshortcuts="F"
        >
          <Maximize :size="16" /><span>{{ t("preview.fit") }}</span
          ><kbd>F</kbd>
        </button>
        <button
          type="button"
          role="menuitem"
          :disabled="!layers.length"
          @mouseenter="submenu = null"
          @click="
            centerCharacter();
            closeContext();
          "
          aria-keyshortcuts="C"
        >
          <Focus :size="16" /><span>{{ t("preview.center") }}</span
          ><kbd>C</kbd>
        </button>
        <button
          type="button"
          role="menuitem"
          :disabled="!layers.length"
          @mouseenter="submenu = null"
          @click="
            resetCamera();
            closeContext();
          "
          aria-keyshortcuts="R"
        >
          <RotateCcw :size="16" /><span>{{ t("preview.resetCamera") }}</span
          ><kbd>R</kbd>
        </button>
        <button
          type="button"
          role="menuitem"
          :disabled="isLoading || savingScreenshot"
          @mouseenter="submenu = null"
          @click="
            closeContext();
            openScreenshotDialog();
          "
        >
          <Camera :size="16" /><span>{{ t("preview.saveScreenshot") }}</span>
        </button>

        <template v-if="minigameAvailable">
          <button
            type="button"
            role="menuitemcheckbox"
            :aria-checked="minigameEnabled"
            @mouseenter="submenu = null"
            @click="
              minigameEnabled = !minigameEnabled;
              closeContext();
            "
          >
            <Hand :size="16" /><span>{{
              t("preview.minigameInteractions")
            }}</span>
            <Check v-if="minigameEnabled" :size="16" />
          </button>
          <template v-if="minigameEnabled">
            <button
              type="button"
              role="menuitemcheckbox"
              :aria-checked="minigameFever"
              :disabled="!minigameFeverAvailable"
              @mouseenter="submenu = null"
              @click="
                minigameFever = !minigameFever;
                closeContext();
              "
            >
              <Flame :size="16" /><span>{{ t("preview.minigameFever") }}</span>
              <Check v-if="minigameFever" :size="16" />
            </button>
          </template>
          <div class="context-separator" />
        </template>
        <template v-if="isDating">
          <button
            type="button"
            role="menuitemcheckbox"
            :aria-checked="datingEnabled"
            @mouseenter="submenu = null"
            :disabled="!datingAvailable"
            @click="
              stopSequence();
              datingEnabled = !datingEnabled;
              closeContext();
            "
          >
            <Hand :size="16" /><span>{{
              t("preview.datingInteractions")
            }}</span>
            <Check v-if="datingEnabled" :size="16" />
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            :aria-checked="showDatingPoints"
            :disabled="!datingEnabled"
            @mouseenter="submenu = null"
            @click="
              showDatingPoints = !showDatingPoints;
              closeContext();
            "
          >
            <Eye :size="16" /><span>{{
              t("preview.showInteractionPoints")
            }}</span>
            <Check v-if="showDatingPoints" :size="16" />
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            :aria-checked="showDatingAreas"
            :disabled="!datingEnabled"
            @mouseenter="submenu = null"
            @click="
              showDatingAreas = !showDatingAreas;
              closeContext();
            "
          >
            <Eye :size="16" /><span>{{
              t("preview.showInteractionAreas")
            }}</span>
            <Check v-if="showDatingAreas" :size="16" />
          </button>
          <template v-if="datingEnabled && datingTools.length > 1">
            <div class="context-separator" />
            <button
              v-for="item in datingTools"
              :key="item.id"
              type="button"
              role="menuitemradio"
              :aria-checked="datingTool === item.id"
              @click="selectDatingTool(item.id)"
            >
              <Hand :size="16" /><span
                >{{
                  item.id === 0
                    ? t("preview.noTool")
                    : t("preview.datingTool", { id: item.id })
                }}{{ item.skin ? " (" + item.skin + ")" : "" }}</span
              >
              <Check v-if="datingTool === item.id" :size="16" />
            </button>
          </template>
        </template>
        <button
          type="button"
          role="menuitem"
          :disabled="skins.length < 2"
          :aria-haspopup="skins.length > 1 ? 'menu' : undefined"
          :aria-expanded="submenu === 'skin'"
          @mouseenter="openSubmenu('skin', $event)"
          @click="openSubmenu('skin', $event)"
        >
          <Shirt :size="16" /><span>{{
            skins.length > 1
              ? t("preview.skin")
              : t("preview.skin") + ": " + (skins[0] || t("preview.none"))
          }}</span>
          <ChevronRight v-if="skins.length > 1" :size="16" />
        </button>
        <button
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          :aria-expanded="submenu === 'background'"
          @mouseenter="openSubmenu('background', $event)"
          @click="openSubmenu('background', $event)"
        >
          <Image :size="16" /><span>{{ t("preview.background") }}</span>
          <ChevronRight :size="16" />
        </button>
        <div class="context-separator" />
        <button
          type="button"
          role="menuitem"
          :disabled="!allAnimations.length"
          @mouseenter="submenu = null"
          @click="
            closeContext();
            openSequence(null);
          "
          aria-keyshortcuts="Shift+S"
        >
          <Plus :size="16" /><span>{{ t("preview.createSequence") }}</span
          ><kbd>Shift+S</kbd>
        </button>

      </div>
      <div
        v-if="contextOpen && submenu && settings"
        ref="submenuPopover"
        :style="submenuStyles"
        class="preview-context"
        role="menu"
        :aria-label="
          submenu === 'background' ? t('preview.background') : t('preview.skin')
        "
        @contextmenu.prevent
        @keydown="onPreviewKeydown"
        @keydown.esc.stop="closeContext"
      >
        <template v-if="submenu === 'background'">
          <button
            type="button"
            role="menuitem"
            @click="
              colorInput?.click();
              closeContext();
            "
          >
            <Palette :size="16" /><span>{{ t("preview.selectColor") }}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            @click="
              backgroundInput?.click();
              closeContext();
            "
          >
            <Image :size="16" /><span>{{ t("preview.selectImage") }}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            @click="
              uiStore.openBackgrounds(props.previewId);
              closeContext();
            "
          >
            <Images :size="16" /><span>{{ t("backgroundsPanel.open") }}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            @click="
              settings.background = { type: 'theme' };
              closeContext();
            "
          >
            <RotateCcw :size="16" /><span>{{
              t("preview.resetBackground")
            }}</span>
          </button>
          <button
            v-if="gameBackground"
            type="button"
            role="menuitemradio"
            :aria-checked="settings.background.type === 'game'"
            :title="t('preview.gameBackgroundHint')"
            @click="
              toggleGameBackground();
              closeContext();
            "
          >
            <Clapperboard :size="16" /><span>{{
              t("preview.gameBackground")
            }}</span>
            <Check v-if="settings.background.type === 'game'" :size="16" />
          </button>
          <template v-if="gameBackgroundImages.length">
            <div class="context-separator" />
            <p class="background-heading">
              {{ t("preview.gameBackgroundImages") }}
            </p>
            <button
              v-for="image in gameBackgroundImages"
              :key="image.hash"
              type="button"
              role="menuitemradio"
              :aria-checked="isGameBackgroundImageSelected(image.hash)"
              :aria-busy="loadingGameImage === image.hash"
              :disabled="!!loadingGameImage"
              :title="t('preview.gameBackgroundImageHint')"
              @click="
                selectGameBackgroundImage(image.hash);
                closeContext();
              "
            >
              <Image :size="16" /><span>{{ image.name }}</span>
              <Check
                v-if="isGameBackgroundImageSelected(image.hash)"
                :size="16"
              />
            </button>
          </template>
          <template v-if="source?.type === 'folder'">
            <div class="context-separator" />
            <p class="background-heading">{{ t("preview.modBackgrounds") }}</p>
            <p
              v-if="backgroundsLoading"
              class="background-message"
              role="status"
            >
              {{ t("preview.loading") }}
            </p>
            <p
              v-else-if="backgroundsError"
              class="background-message"
              role="alert"
            >
              {{ t("preview.backgroundsFailed") }}
            </p>
            <p v-else-if="!modBackgrounds.length" class="background-message">
              {{ t("preview.noBackgrounds") }}
            </p>
            <div v-else class="mod-backgrounds">
              <button
                v-for="[name, image] in modBackgrounds"
                :key="name"
                type="button"
                role="menuitemradio"
                :aria-checked="
                  settings.background.type === 'image' &&
                  settings.background.path === image
                "
                :title="name"
                @click="
                  settings.background = { type: 'image', path: image };
                  closeContext();
                "
              >
                <img :src="image" alt="" loading="lazy" /><span>{{
                  name
                }}</span>
                <Check
                  v-if="
                    settings.background.type === 'image' &&
                    settings.background.path === image
                  "
                  :size="16"
                />
              </button>
            </div>
          </template>
        </template>
        <template v-else>
          <button
            v-for="name in skins"
            :key="name"
            type="button"
            role="menuitemradio"
            :aria-checked="skin === name"
            @click="
              skin = name;
              closeContext();
            "
          >
            {{ name }}
            <Check v-if="skin === name" :size="14" />
          </button>
        </template>
      </div>
    </Teleport>
    <div v-if="source && settings" class="preview-playback">
      <div
        v-if="!datingEnabled && !minigameEnabled"
        class="preview-progress"
        :style="{ '--progress': progressPercent }"
      >
        <span class="preview-progress-fill" />
        <span class="preview-progress-thumb" />
        <input
          type="range"
          min="0"
          :max="duration"
          step="0.01"
          :value="playbackTime"
          :disabled="!duration"
          :aria-label="t('preview.progress')"
          :title="`${playbackTime.toFixed(2)} / ${duration.toFixed(2)} s`"
          @input="seek"
        />
      </div>
      <button
        type="button"
        :aria-label="
          t(datingEnabled ? 'preview.resetDating' : 'preview.restart')
        "
        :title="t(datingEnabled ? 'preview.resetDating' : 'preview.restart')"
        :disabled="!allAnimations.length"
        @click="restart"
      >
        <RotateCcw v-if="datingEnabled" :size="16" aria-hidden="true" />
        <SkipBack v-else :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        :aria-label="
          paused ? t('preview.playPreview') : t('preview.pausePreview')
        "
        :title="paused ? t('preview.play') : t('preview.pause')"
        :disabled="!allAnimations.length"
        @click="paused = !paused"
      >
        <Play v-if="paused" :size="16" aria-hidden="true" />
        <Pause v-else :size="16" aria-hidden="true" />
      </button>
      <button
        v-if="!datingEnabled && !minigameEnabled"
        type="button"
        :aria-label="t('preview.loop')"
        :title="t('preview.loop')"
        :aria-pressed="loopAnimation"
        :disabled="!allAnimations.length"
        @click="loopAnimation = !loopAnimation"
      >
        <Repeat :size="16" aria-hidden="true" />
      </button>
      <div v-if="!minigameEnabled" class="playback-picker">
        <button
          v-if="!datingEnabled"
          ref="animationButton"
          type="button"
          class="preview-animation-select"
          :aria-label="t('preview.previewAnimation')"
          aria-haspopup="dialog"
          :aria-expanded="animationsOpen"
          :disabled="!allAnimations.length"
          @click="
            animationsOpen = !animationsOpen;
            layersOpen = false;
          "
          @keydown.esc="animationsOpen = false"
        >
          <span
            >{{
              (cutsceneActive
                ? t("preview.gameCutscene")
                : activeSequence?.name) ||
              animationSelection ||
              t("preview.global", {
                animation: currentAnimation || t("preview.noAnimation"),
              })
            }}
          </span>
          <ChevronDown :size="16" aria-hidden="true" />
        </button>
        <button
          v-else
          ref="posesButton"
          type="button"
          class="preview-animation-select dating-pose-select"
          :aria-label="t('preview.datingStageLabel')"
          aria-haspopup="dialog"
          :aria-expanded="posesOpen"
          @click="posesOpen = !posesOpen"
          @keydown.esc="posesOpen = false"
        >
          <span>{{ poseName(datingGroup) }}</span>
          <ChevronDown :size="16" aria-hidden="true" />
        </button>
        <button
          v-if="altVersions.length"
          ref="altButton"
          type="button"
          class="preview-animation-select alt-select"
          :aria-label="t('preview.alt')"
          :title="[t('preview.alt'), variantName(altVersion)].filter(Boolean).join(': ')"
          aria-haspopup="dialog"
          :aria-expanded="altOpen"
          @click="altOpen = !altOpen"
          @keydown.esc="altOpen = false"
        >
          v{{ altVersion }}
          <ChevronDown :size="16" aria-hidden="true" />
        </button>
      </div>

      <template v-if="datingEnabled">
        <span class="dating-playback-space"></span>
        <button
          type="button"
          class="dating-areas"
          :aria-label="t('preview.showInteractionPoints')"
          :title="t('preview.showInteractionPoints')"
          :aria-pressed="showDatingPoints"
          @click="showDatingPoints = !showDatingPoints"
        >
          <Eye :size="16" aria-hidden="true" /><span class="playback-label">{{
            t("preview.showInteractionPoints")
          }}</span>
        </button>
        <button
          type="button"
          class="dating-areas"
          :aria-label="t('preview.showInteractionAreas')"
          :title="t('preview.showInteractionAreas')"
          :aria-pressed="showDatingAreas"
          @click="showDatingAreas = !showDatingAreas"
        >
          <Scan :size="16" aria-hidden="true" /><span class="playback-label">{{
            t("preview.showInteractionAreas")
          }}</span>
        </button>
      </template>
      <span v-else-if="minigameEnabled" class="minigame-hint">{{
        t("preview.minigameHint")
      }}</span>
      <span v-else class="playback-spacer" />
      <button
        v-if="isDating"
        type="button"
        :aria-pressed="datingEnabled"
        :aria-disabled="!datingAvailable"
        class="dating-interactions-button"
        :aria-label="t('preview.datingInteractions')"
        :title="t('preview.datingInteractions')"
        @mouseenter="
          keepDatingTooltip();
          datingButton = $event.currentTarget as HTMLElement;
          datingTooltipOpen = !datingAvailable;
        "
        @mouseleave="closeDatingTooltip()"
        @focus="
          keepDatingTooltip();
          datingButton = $event.currentTarget as HTMLElement;
          datingTooltipOpen = !datingAvailable;
        "
        @blur="closeDatingTooltip()"
        @keydown.esc="datingTooltipOpen = false"
        @click="
          datingAvailable && (stopSequence(), (datingEnabled = !datingEnabled))
        "
      >
        <Hand :size="16" aria-hidden="true" /><span class="playback-label">{{
          t("preview.datingInteractions")
        }}</span>
      </button>
      <button
        v-if="minigameAvailable"
        type="button"
        :aria-pressed="minigameEnabled"
        class="dating-interactions-button"
        :aria-label="t('preview.minigameInteractions')"
        :title="t('preview.minigameInteractions')"
        @click="minigameEnabled = !minigameEnabled"
      >
        <Hand :size="16" aria-hidden="true" /><span class="playback-label">{{
          t("preview.minigameInteractions")
        }}</span>
      </button>
      <button
        v-if="cutsceneActive && gameBackground"
        type="button"
        class="dating-interactions-button"
        :aria-pressed="settings.background.type === 'game'"
        :aria-label="t('preview.gameBackgroundToggleHint')"
        :title="t('preview.gameBackgroundToggleHint')"
        @click="toggleGameBackground"
      >
        <Clapperboard :size="16" aria-hidden="true" /><span
          class="playback-label"
          >{{ t("preview.gameBackgroundToggle") }}</span
        >
      </button>
      <Teleport :to="teleportTarget">
        <div
          v-if="altOpen && altVersions.length && !minigameEnabled"
          ref="altPopover"
          :style="altStyles"
          class="preview-animation-options alt-options"
          role="dialog"
          :aria-label="t('preview.alt')"
          @keydown.esc="
            altOpen = false;
            altButton?.focus();
          "
        >
          <button
            v-for="value in altVersions"
            :key="value"
            type="button"
            :aria-pressed="altVersion === value"
            @click="
              altVersion = value;
              altOpen = false;
              altButton?.focus();
            "
          >
            <span>v{{ value }}</span>
            <span class="variant-name">{{ variantName(value) }}</span>
            <Check v-if="altVersion === value" :size="16" aria-hidden="true" />
          </button>
        </div>
      </Teleport>
      <Teleport :to="teleportTarget">
        <div
          v-if="datingEnabled && posesOpen"
          ref="posesPopover"
          :style="posesStyles"
          class="preview-animation-options"
          role="dialog"
          :aria-label="t('preview.datingStageLabel')"
          @keydown.esc="
            posesOpen = false;
            posesButton?.focus();
          "
        >
          <button
            v-for="item in datingGroups"
            :key="item.id"
            type="button"
            :aria-pressed="datingGroup?.id === item.id"
            @click="
              selectDatingGroup(item.id);
              posesOpen = false;
              posesButton?.focus();
            "
          >
            <span>{{ poseName(item) }}</span>
            <Check
              v-if="datingGroup?.id === item.id"
              :size="16"
              aria-hidden="true"
            />
          </button>
        </div>
      </Teleport>
      <Teleport :to="teleportTarget">
        <div
          v-if="isDating && datingTooltipOpen && !datingAvailable"
          ref="datingTooltip"
          :style="datingTooltipStyles"
          class="dating-support-tooltip"
          role="dialog"
          :aria-label="t('preview.datingInteractions')"
          @mouseenter="keepDatingTooltip()"
          @mouseleave="closeDatingTooltip()"
          @focusin="keepDatingTooltip()"
          @focusout="closeDatingTooltip()"
          @keydown.esc="datingTooltipOpen = false"
        >
          {{ t("preview.datingSupportMessage") }}
          <div class="dating-support-links">
            <button
              type="button"
              @click="platform.openUrl('https://ko-fi.com/bruhnn')"
            >
              Ko-fi
              <ExternalLink :size="12" aria-hidden="true" />
            </button>
            <button
              type="button"
              @click="platform.openUrl('https://afdian.com/a/bruhnn')"
            >
              AFDIAN
              <ExternalLink :size="12" aria-hidden="true" />
            </button>
          </div>
        </div>
      </Teleport>

      <Teleport :to="teleportTarget">
        <div
          v-if="animationsOpen"
          ref="animationPopover"
          :style="animationStyles"
          class="preview-animation-options"
          role="dialog"
          :aria-label="t('preview.previewAnimation')"
          @keydown.esc="
            animationsOpen = false;
            animationButton?.focus();
          "
        >
          <button
            type="button"
            :aria-pressed="!activeSequence && animationSelection === ''"
            @click="animationSelection = ''"
          >
            <span>{{
              t("preview.global", {
                animation: globalCutscene
                  ? t("preview.gameCutscene")
                  : globalAnimation || t("preview.noAnimation"),
              })
            }}</span>
            <Check
              v-if="!activeSequence && animationSelection === ''"
              :size="16"
              aria-hidden="true"
            />
          </button>
          <button
            v-if="cutsceneAvailable"
            type="button"
            :aria-pressed="cutsceneActive && animationSelection !== ''"
            @click="playGameCutscene"
          >
            <span>{{ t("preview.gameCutscene") }}</span>
            <Check
              v-if="cutsceneActive && animationSelection !== ''"
              :size="16"
              aria-hidden="true"
            />
          </button>
          <button
            v-for="animation in allAnimations"
            :key="animation"
            type="button"
            :aria-pressed="
              !cutsceneActive &&
              !activeSequence &&
              animationSelection === animation
            "
            @click="animationSelection = animation"
          >
            <span>{{ animation }}</span>
            <Check
              v-if="
                !cutsceneActive &&
                !activeSequence &&
                animationSelection === animation
              "
              :size="16"
              aria-hidden="true"
            />
          </button>
          <div class="sequence-options">
            <div
              v-for="(sequence, index) in sequences"
              :key="index"
              class="sequence-row"
            >
              <button
                type="button"
                :aria-pressed="activeSequence === sequence"
                @click="playSequence(sequence)"
              >
                <span>{{ sequence.name }}</span>
                <Check
                  v-if="activeSequence === sequence"
                  :size="16"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                class="sequence-action"
                :aria-label="t('preview.edit', { name: sequence.name })"
                @click="openSequence(index)"
              >
                <Pencil :size="14" />
              </button>
              <button
                type="button"
                class="sequence-action"
                :aria-label="t('preview.delete', { name: sequence.name })"
                @click="deleteSequence(index)"
              >
                <Trash2 :size="14" />
              </button>
            </div>
            <button type="button" @click="openSequence(null)">
              <span>{{ t("preview.createSequence") }}</span>
              <Plus :size="16" aria-hidden="true" />
            </button>

          </div>
        </div>
      </Teleport>

      <SoundMixer
        v-if="isDating || cutsceneAvailable || minigameAvailable"
        :preview-id="props.previewId"
        :dating="isDating"
        :audio-locked="datingAudioLocked"
      />
      <button
        ref="layersButton"
        type="button"
        :aria-label="t('preview.previewLayers')"
        :title="t('preview.previewLayers')"
        :aria-expanded="layersOpen"
        :disabled="!layers.length"
        @click="
          layersOpen = !layersOpen;
          animationsOpen = false;
        "
      >
        <Layers :size="16" aria-hidden="true" />
      </button>
      <Teleport :to="teleportTarget">
        <div
          v-if="layersOpen"
          ref="layersPopover"
          :style="layerStyles"
          class="preview-tracks preview-layers"
          role="dialog"
          :aria-label="t('preview.layers') + ': ' + title"
          @keydown.esc="
            layersOpen = false;
            layersButton?.focus();
          "
        >
          <div class="preview-tracks-title">
            <span>{{ t("preview.layers") }}</span>
            <div class="layer-actions">
              <button
                type="button"
                class="preview-close-button"
                :title="t('preview.showAllLayers')"
                :aria-label="t('preview.showAllLayers')"
                @click="hiddenLayers = []"
              >
                <Eye :size="16" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="preview-close-button"
                :title="t('preview.hideAllLayers')"
                :aria-label="t('preview.hideAllLayers')"
                @click="hiddenLayers = [...layers]"
              >
                <EyeOff :size="16" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="preview-close-button"
                :title="t('preview.resetLayers')"
                :aria-label="t('preview.resetLayers')"
                @click="
                  hiddenLayers = [];
                  layerSearch = '';
                  highlightedLayer = '';
                "
              >
                <RotateCcw :size="16" aria-hidden="true" />
              </button>
              <button
                type="button"
                class="preview-close-button"
                :title="t('preview.closeLayers')"
                :aria-label="t('preview.closeLayers')"
                @click="
                  layersOpen = false;
                  layersButton?.focus();
                "
              >
                <X :size="16" aria-hidden="true" />
              </button>
            </div>
          </div>
          <input
            v-model="layerSearch"
            type="search"
            class="preview-layer-search"
            :placeholder="t('preview.searchLayers')"
            :aria-label="t('preview.searchLayersLabel')"
          />
          <div class="preview-layer-list" @mouseleave="highlightedLayer = ''">
            <p v-if="!filteredLayers.length" class="layers-empty">
              {{ t("preview.noLayers") }}
            </p>
            <label
              v-for="layer in filteredLayers"
              :key="layer"
              class="preview-layer-row"
              @mouseenter="highlightedLayer = layer"
              @mouseleave="highlightedLayer = ''"
            >
              <input
                type="checkbox"
                :checked="!hiddenLayers.includes(layer)"
                @focus="highlightedLayer = layer"
                @blur="highlightedLayer = ''"
                @change="
                  hiddenLayers.includes(layer)
                    ? hiddenLayers.splice(hiddenLayers.indexOf(layer), 1)
                    : hiddenLayers.push(layer)
                "
              />
              <span>{{ layer }}</span>
            </label>
          </div>
        </div>
      </Teleport>
      <button
        type="button"
        :title="`${fullscreen ? t('preview.exitFullscreen') : t('preview.fullscreen')} (F11)`"
        :aria-label="fullscreen ? t('preview.exitFullscreen') : t('preview.fullscreen')"
        @click="toggleFullscreen"
      >
        <component :is="fullscreen ? Shrink : Expand" :size="16" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.preview-titlebar-action:disabled {
  opacity: 0.4;
  cursor: default;
}

.background-heading,
.background-message {
  padding: 6px 18px;
  color: var(--text-secondary);
}

.background-heading {
  font-weight: 500;
}

.mod-backgrounds {
  max-height: 240px;
  max-width: 340px;
  overflow-y: auto;
}

.mod-backgrounds button {
  min-height: 48px;
}

.mod-backgrounds img {
  width: 48px;
  height: 32px;
  object-fit: contain;
  flex-shrink: 0;
  border-radius: 3px;
  background: var(--surface-input);
}

.mod-backgrounds button > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-panel {
  container-type: inline-size;
  position: relative;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.preview-panel.dragging {
  opacity: 0.6;
}

.preview-panel.fullscreen .preview-titlebar {
  display: none;
}

.preview-panel.fullscreen .preview-playback {
  position: absolute;
  bottom: 16px;
  left: 50%;
  z-index: 20;
  width: min(720px, calc(100% - 32px));
  padding: 18px 10px 6px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--surface-popover);
  opacity: 0;
  pointer-events: none;
  translate: -50% 12px;
  transition: opacity 200ms ease, translate 200ms ease;
}

.preview-panel.fullscreen .preview-progress {
  top: 6px;
  left: 12px;
  right: 12px;
  border-radius: 3px;
}

.preview-panel.fullscreen .preview-progress-fill {
  border-radius: inherit;
}

.preview-panel.fullscreen.controls-visible .preview-playback,
.preview-panel.fullscreen .preview-playback:has(:focus-visible),
.preview-panel.fullscreen .preview-playback:has([aria-expanded="true"]) {
  opacity: 1;
  pointer-events: auto;
  translate: -50% 0;
}

@media (prefers-reduced-motion: reduce) {
  .preview-panel.fullscreen .preview-playback {
    transition: none;
  }
}

.fullscreen-hint {
  white-space: pre-line;
  text-align: center;
  position: absolute;
  top: 24px;
  left: 50%;
  z-index: 20;
  translate: -50% 0;
  padding: 10px 16px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-popover);
  color: var(--text-primary);
  font-size: 13px;
  pointer-events: none;
}

.fullscreen-hint-leave-active {
  transition: opacity 300ms ease;
}

.fullscreen-hint-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .fullscreen-hint-leave-active {
    transition: none;
  }
}

.preview-titlebar {
  height: 36px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border-bottom-width: 1px;
}

.mod-toggle {
  position: relative;
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.preview-checkbox {
  appearance: none;
  width: 20px;
  height: 20px;
  border-radius: 2px;
  border-width: 1px;
  cursor: pointer;
}

.preview-checkbox:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.preview-checkbox:focus-visible {
  outline-width: 2px;
  outline-style: solid;
  outline-offset: 2px;
}

.checkbox-tick {
  position: absolute;
  left: 3px;
  pointer-events: none;
  display: none;
}

.preview-checkbox:checked + .checkbox-tick {
  display: block;
}

.cutscene-warning {
  position: absolute;
  top: 40px;
  left: 12px;
  right: 12px;
  margin: 0;
  padding: 6px 8px;
  background: var(--surface-panel);
  color: var(--text-secondary);
  font-size: 12px;
  pointer-events: none;
}

.mod-error,
.preview-name {
  font-size: 12px;
  line-height: 16px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.mod-error {
  color: var(--text-secondary);
}

.preview-name {
  flex: 1;
  min-width: 0;
}

.preview-titlebar-action {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  padding: 6px;
  border-radius: 2px;
  cursor: pointer;
}

.preview-grip {
  cursor: grab;
  touch-action: none;
}

.preview-grip:active {
  cursor: grabbing;
}

.empty-preview {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 24px 16px;
  color: var(--text-secondary);
}

.empty-content {
  margin: auto;
  width: 100%;
  max-width: 560px;
}

.empty-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-default);
}

.empty-title {
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  color: var(--text-primary);
}

.open-folder {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font-size: 12px;
  line-height: 16px;
  border-radius: 4px;
  background: var(--surface-card);
  border: 1px solid var(--border-default);
  color: var(--text-primary);
  cursor: pointer;
}

.open-folder:hover,
.error-button:hover {
  background: var(--state-hover);
}

.open-folder:disabled {
  opacity: 0.5;
}

.recent-section {
  margin-top: 12px;
}

.recent-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 0;
  margin-bottom: 8px;
  font-size: 14px;
  line-height: 20px;
  font-weight: 500;
  color: var(--text-primary);
  cursor: pointer;
}

.recent-toggle:hover {
  color: var(--accent);
}

.recent-toggle .collapsed {
  transform: rotate(-90deg);
}

.recent-count {
  margin-left: auto;
  font-size: 12px;
  line-height: 16px;
  font-weight: 400;
  color: var(--text-muted);
}

.recent-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.preview-error {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 16px;
  text-align: center;
}

.error-title {
  font-size: 14px;
  line-height: 20px;
  color: var(--text-primary);
}

.error-details {
  font-size: 12px;
  line-height: 16px;
  color: var(--text-secondary);
  overflow-wrap: break-word;
}

.error-actions {
  display: flex;
  gap: 8px;
}

.error-button {
  padding: 8px 12px;
  font-size: 12px;
  line-height: 16px;
  border-radius: 4px;
  border: 1px solid var(--border-default);
}

.dating-pose-error {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--border-default);
  background: var(--surface-panel);
  color: var(--text-primary);
  font-size: 12px;
}

.dating-pose-error span {
  flex: 1;
  min-width: 0;
}

.dating-pose-error::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--error);
  transform-origin: left;
  animation: pose-error-countdown 6s linear forwards;
}

@keyframes pose-error-countdown {
  to {
    transform: scaleX(0);
  }
}

.error-icon {
  color: var(--error);
  flex: none;
}

.load-error-details {
  font-size: 12px;
  color: var(--text-secondary);
  max-width: 100%;
  overflow-wrap: anywhere;
}

.load-error-details summary {
  cursor: pointer;
}

.load-error-details p {
  margin-top: 6px;
}

.dating-pose-error button {
  display: flex;
  flex: none;
  padding: 4px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.load-steps {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 2;
}

.load-steps ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  font-family: var(--font-mono, monospace);
  color: var(--text-secondary);
}

.load-steps li {
  display: flex;
  align-items: center;
  gap: 8px;
}

.load-step-done {
  color: var(--text-primary);
}

.load-step-error {
  color: var(--error);
}

.load-step-pending {
  opacity: 0.5;
}

.load-step-spin {
  animation: load-step-rotate 0.8s linear infinite;
}

@keyframes load-step-rotate {
  to {
    transform: rotate(360deg);
  }
}

.player-container {
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  outline: none;
}

.layers-empty {
  color: var(--text-secondary);
  padding: 8px 0;
}

.sequence-row {
  display: flex;
  align-items: center;
}

.sequence-row > button:first-child {
  flex: 1;
  min-width: 0;
}

.preview-animation-options .sequence-action {
  width: 28px;
  flex-shrink: 0;
  justify-content: center;
  padding: 6px;
}

.sequence-options {
  border-top: 1px solid var(--border-default);
  margin-top: 4px;
  padding-top: 4px;
}

.preview-panel {
  overflow: hidden;
  border: 1px solid var(--border-default);
  border-radius: 7px;
}

.preview-titlebar {
  background: var(--surface-panel);
  color: var(--text-primary);
  border-color: var(--border-default);
}

.preview-checkbox {
  background: var(--surface-input);
  border-color: var(--border-default);
  outline-color: var(--accent);
}

.preview-checkbox:hover {
  border-color: var(--state-hover);
}

.preview-checkbox:checked {
  background: var(--accent);
  border-color: transparent;
}

.preview-titlebar-action {
  color: var(--text-secondary);
}

.preview-titlebar-action:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

.preview-sync-groups {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  margin-right: 4px;
}

.preview-sync-groups .preview-titlebar-action {
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.preview-sync-groups .preview-titlebar-action[aria-pressed="true"] {
  background: var(--accent);
  color: var(--text-on-accent);
}

.preview-playback {
  position: relative;
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 10px 12px 6px;
  background: var(--surface-panel);
  color: var(--text-primary);
}

.preview-playback button {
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

.dating-playback-space,
.playback-spacer {
  flex: 1;
}

.preview-progress {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: var(--surface-input);
  transition: height 120ms ease;
}

.preview-progress:hover,
.preview-progress:focus-within {
  height: 6px;
}

.preview-progress-fill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: var(--progress);
  background: var(--accent);
}

.preview-progress-thumb {
  position: absolute;
  top: 50%;
  left: var(--progress);
  width: 12px;
  height: 12px;
  margin: -6px 0 0 -6px;
  border-radius: 50%;
  background: var(--text-primary);
  opacity: 0;
  pointer-events: none;
  transition: opacity 120ms ease;
}

.preview-progress:hover .preview-progress-thumb,
.preview-progress:has(input:focus-visible) .preview-progress-thumb {
  opacity: 1;
}

.preview-playback .preview-progress input {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 12px;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}

.preview-playback .preview-progress input:disabled {
  cursor: default;
}

.preview-progress:has(input:disabled) {
  pointer-events: none;
}

.preview-progress:has(input:disabled) .preview-progress-fill {
  opacity: 0.5;
}

@media (prefers-reduced-motion: reduce) {
  .preview-progress,
  .preview-progress-thumb {
    transition: none;
  }
}

.preview-playback .dating-areas,
.preview-playback .dating-interactions-button {
  width: auto;
  gap: 6px;
  padding: 5px 8px;
  font-size: 12px;
}

.preview-sync-select {
  display: none;
}

.preview-sync-select {
  width: 58px;
  height: 28px;
  flex-shrink: 0;
  padding: 0 4px;
  border: 1px solid var(--border-default);
  border-radius: 3px;
  background: var(--surface-input);
  color: var(--text-secondary);
  font-size: 12px;
}

.preview-playback button:hover {
  background: var(--state-hover);
}

.preview-playback button[aria-pressed="true"] {
  background: var(--state-hover);
  color: var(--accent);
}

.preview-playback svg {
  width: 16px;
  height: 16px;
}

.preview-playback :disabled {
  opacity: 0.5;
  cursor: default;
}

.preview-playback button[aria-expanded="true"] {
  color: var(--accent);
}

.preview-tracks {
  z-index: 100;
  width: 290px;
  max-width: calc(100vw - 16px);
  max-height: calc(100vh - 16px);
  overflow-y: auto;
  padding: 12px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-popover);
  color: var(--text-primary);
  font-size: 12px;
}

.preview-tracks-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 14px;
  font-weight: 500;
}

.preview-playback .preview-animation-select {
  flex: 0 1 170px;
  width: 170px;
  min-width: 0;
  margin-left: 6px;
  padding: 0 8px 0 10px;
  border: 1px solid var(--border-default);
  background: var(--surface-input);
  gap: 8px;
  font-size: 12px;
}

.preview-playback .preview-animation-select.dating-pose-select {
  flex-basis: 125px;
  width: 125px;
}

.playback-picker {
  display: flex;
  flex: 0 1 auto;
  min-width: 98px;
}

.playback-picker:has(.alt-select) {
  min-width: 150px;
}

.preview-playback .preview-animation-select:has(+ .alt-select) {
  border-radius: 5px 0 0 5px;
}

.preview-playback .preview-animation-select.alt-select {
  flex: none;
  width: auto;
  margin-left: -1px;
  padding: 0 6px 0 9px;
  gap: 5px;
  border-radius: 0 5px 5px 0;
}

.preview-animation-options.alt-options {
  min-width: 96px;
}

.preview-panel.fullscreen .preview-playback:has(.dating-pose-select) .playback-label {
  display: none;
}

.preview-animation-select span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.preview-animation-select svg {
  flex-shrink: 0;
  color: var(--text-secondary);
}

.preview-animation-options {
  z-index: 100;
  width: max-content;
  min-width: 180px;
  max-width: min(320px, calc(100vw - 16px));
  max-height: min(300px, calc(100vh - 16px));
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  background: var(--surface-popover);
  color: var(--text-primary);
  font-size: 12px;
}

.preview-animation-options button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 30px;
  padding: 6px 8px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.preview-animation-options button span {
  overflow-wrap: anywhere;
  min-width: 0;
}

.preview-animation-options button svg {
  flex-shrink: 0;
}

.preview-animation-options button:hover {
  background: var(--state-hover);
}

.preview-animation-options button[aria-pressed="true"] {
  color: var(--accent);
}

.preview-layers {
  display: flex;
  flex-direction: column;
  max-height: min(360px, calc(100vh - 16px));
  overflow: hidden;
}

.preview-layers > .preview-tracks-title,
.preview-layer-search {
  flex-shrink: 0;
}

.layer-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.preview-layer-row:hover {
  background: var(--state-hover);
}

.preview-layer-list {
  min-height: 0;
  overflow-y: auto;
}

.preview-layer-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  cursor: pointer;
}

.preview-layer-row input {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
  cursor: pointer;
}

.preview-layer-row span {
  min-width: 0;
  overflow-wrap: anywhere;
}

.preview-layer-search {
  width: 100%;
  height: 30px;
  margin-bottom: 8px;
  padding: 0 8px;
  border: 1px solid var(--border-default);
  border-radius: 3px;
  background: var(--surface-input);
  color: var(--text-primary);
  font: inherit;
}

.preview-layer-search:focus {
  outline: 1px solid var(--accent);
}

.preview-layer-search::placeholder {
  color: var(--text-muted);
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

.preview-context {
  z-index: 110;
  min-width: 260px;
  max-width: calc(100vw - 16px);
  max-height: calc(100vh - 16px);
  overflow-y: auto;
  padding: 8px 0;
  border: 1px solid var(--border-default);
  border-radius: 10px;
  background: var(--surface-popover);
  color: var(--text-primary);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.22);
  font-size: 12px;
}

.preview-context button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: calc(100% - 12px);
  min-height: 28px;
  margin: 0 6px;
  padding: 6px 12px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font: inherit;
  line-height: 16px;
  cursor: pointer;
  text-align: left;
}

.preview-context button > span {
  flex: 1;
}

.preview-context button > svg {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  stroke-width: 1.75;
  color: var(--text-secondary);
}

.preview-context kbd {
  margin-left: auto;
  color: var(--text-secondary);
  font: inherit;
  font-size: 11px;
  white-space: nowrap;
}

.preview-context button:hover:not(:disabled),
.preview-context button[aria-expanded="true"] {
  background: var(--state-hover);
}

.preview-context button:disabled {
  opacity: 0.5;
  cursor: default;
}

.preview-context :focus-visible {
  outline: 1px solid var(--accent);
  outline-offset: -1px;
}

.context-separator {
  margin: 8px 0;
  border-top: 1px solid var(--border-default);
}

.preview-titlebar .dating-interactions-button {
  width: auto;
  gap: 6px;
  padding: 5px 8px;
  font-size: 12px;
  white-space: nowrap;
}

.preview-titlebar .dating-interactions-button[aria-pressed="true"] {
  color: var(--accent);
  background: var(--state-hover);
}

.preview-titlebar .dating-interactions-button[aria-disabled="true"],
.preview-playback .dating-interactions-button[aria-disabled="true"] {
  color: var(--text-secondary);
  cursor: default;
}

.skeleton-fix-button,
.skeleton-fix-button:hover {
  color: var(--warning);
}

.skeleton-fix-tooltip {
  z-index: 10000;
  width: 300px;
  max-width: calc(100vw - 16px);
  padding: 10px 12px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-popover);
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.skeleton-fix-tooltip p,
.skeleton-fix-tooltip ul {
  margin: 0;
}

.skeleton-fix-tooltip ul {
  padding-left: 16px;
  margin-top: 4px;
}

.skeleton-fix-title {
  color: var(--text-primary);
}

.dating-support-tooltip {
  z-index: 10000;
  width: 300px;
  max-width: calc(100vw - 16px);
  padding: 12px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--surface-popover);
  color: var(--text-primary);
  font-size: 12px;
  line-height: 1.5;
  pointer-events: auto;
}

.dating-support-links {
  display: flex;
  gap: 12px;
  margin-top: 8px;
}

.dating-support-links button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
}

.dating-support-links button:hover {
  text-decoration: underline;
}

.minigame-hint {
  flex: 1;
  min-width: 0;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.4;
}

.dating-gauge {
  position: absolute;
  top: 50%;
  left: 12px;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  background: var(--surface-popover);
  color: var(--text-primary);
  font-size: 12px;
  pointer-events: none;
}

.dating-gauge progress {
  width: 6px;
  height: 100px;
  writing-mode: vertical-lr;
  direction: rtl;
  appearance: none;
  border: none;
  background: transparent;
}

.dating-gauge progress::-webkit-progress-bar {
  background: var(--surface-input);
  border-radius: 3px;
}

.dating-gauge progress::-webkit-progress-value {
  background: var(--accent);
  border-radius: 3px;
}

.preview-panel.fullscreen .dating-tools {
  opacity: 0;
  pointer-events: none;
  translate: 12px 0;
  transition: opacity 200ms ease, translate 200ms ease;
}

.preview-panel.fullscreen:is(.controls-visible, .dating-controls-visible) .dating-tools,
.preview-panel.fullscreen .dating-tools:has(:focus-visible) {
  opacity: 1;
  translate: 0 0;
}

.preview-panel.fullscreen:is(.controls-visible, .dating-controls-visible) .dating-tools {
  pointer-events: auto;
}

@media (prefers-reduced-motion: reduce) {
  .preview-panel.fullscreen .dating-tools {
    transition: none;
  }
}

@container (max-width: 940px) {
  .preview-playback:has(.dating-pose-select) .playback-label {
    display: none;
  }
}

@container (max-width: 760px) {
  .preview-playback {
    gap: 2px;
    padding: 10px 6px 6px;
  }

  .preview-playback .playback-label {
    display: none;
  }

  .preview-playback .dating-areas,
  .preview-playback .dating-interactions-button {
    width: 30px;
    padding: 5px;
  }
}

@container (max-width: 480px) {
  .preview-sync-groups {
    display: none;
  }

  .preview-sync-select {
    display: block;
  }

  .preview-titlebar {
    gap: 4px;
    padding: 0 6px;
  }
}

@container (max-width: 480px) {
  .preview-playback {
    flex-wrap: wrap;
  }

  .playback-picker {
    flex: 1 1 98px;
    max-width: max-content;
  }

  .playback-picker:has(.alt-select) {
    flex-basis: 150px;
  }
}

@container (max-width: 360px) {
  .preview-playback {
    gap: 2px;
  }

  .preview-playback button {
    width: 28px;
  }

  .preview-playback .dating-areas,
  .preview-playback .dating-interactions-button {
    width: 28px;
  }
}

@container (max-width: 280px) {
  .preview-titlebar {
    height: auto;
    min-height: 36px;
    flex-wrap: wrap;
    padding-top: 4px;
    padding-bottom: 4px;
  }

  .preview-name {
    min-width: 40px;
  }

  .preview-playback {
    flex-wrap: wrap;
  }
}
</style>
<style scoped>
.preview-stage {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.dating-markers {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.dating-tools {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 1;
  display: grid;
  gap: 6px;
}

.dating-tools button {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  padding: 4px;
  border: 0;
  border-radius: 6px;
  background: rgb(149 172 205 / 0.5);
  color: var(--text-primary);
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease-out;
}

.dating-tools button:hover {
  background: rgb(149 172 205 / 0.75);
}

.dating-tools button[aria-pressed="true"] {
  background: var(--accent);
}

.dating-tools button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.dating-tools img {
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: contain;
}

.alt-options .variant-name {
  flex: 1;
  color: var(--text-secondary);
}

.dating-point-layer {
  position: absolute;
  inset: 0;
}

.dating-point-fade-enter-active,
.dating-point-fade-leave-active {
  transition: opacity 0.15s ease-out;
}

.dating-point-fade-enter-from,
.dating-point-fade-leave-to {
  opacity: 0;
}

.dating-marker-scale {
  position: absolute;
  width: 0;
  height: 0;
  transform-origin: 0 0;
}

.dating-area {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  box-sizing: border-box;
  border: 1px dashed color-mix(in srgb, currentColor 75%, transparent);
  border-radius: 6px;
  background: color-mix(in srgb, currentColor 10%, transparent);
}

.dating-marker {
  position: absolute;
  width: 0;
  height: 0;
  color: inherit;
  opacity: 0.6;
  transition: opacity 0.15s ease-out;
}

.dating-marker.hovered,
.dating-marker.pressed,
.dating-marker.dragging {
  opacity: 1;
}

.dating-marker-motion {
  position: absolute;
  width: 0;
  height: 0;
  transition: transform 0.2s ease-out;
}

.dating-marker.dragging .dating-marker-motion {
  transition: none;
}

.dating-marker-dot-position {
  position: absolute;
  width: 5px;
  height: 5px;
  transform: translate(-50%, -50%);
}

.dating-marker-dot {
  display: block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  box-shadow:
    0 0 4px 1px color-mix(in srgb, currentColor 70%, transparent),
    0 0 10px 3px color-mix(in srgb, currentColor 25%, transparent);
}

.dating-marker-dot.pop {
  animation: dating-dot-pop 0.4s ease-out;
}

.dating-marker-ring {
  position: absolute;
  width: 22px;
  height: 22px;
  box-sizing: border-box;
  border-radius: 50%;
  transform: translate(-50%, -50%) scale(1);
  border: 1px solid color-mix(in srgb, currentColor 85%, transparent);
  box-shadow:
    0 0 8px 1px color-mix(in srgb, currentColor 55%, transparent),
    inset 0 0 6px color-mix(in srgb, currentColor 35%, transparent);
  transition:
    transform 0.3s cubic-bezier(0.34, 1.9, 0.5, 1),
    border-color 0.15s,
    box-shadow 0.15s,
    opacity 0.2s;
}

.dating-marker.pressed .dating-marker-ring {
  transform: translate(-50%, -50%) scale(0.8);
  border-color: inherit;
  box-shadow:
    0 0 12px 3px color-mix(in srgb, currentColor 80%, transparent),
    inset 0 0 8px color-mix(in srgb, currentColor 60%, transparent);
}

.dating-marker.dragging .dating-marker-ring {
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.3);
}

.dating-marker-ripple {
  position: absolute;
  width: 22px;
  height: 22px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 2px solid currentColor;
  box-shadow: 0 0 10px 2px color-mix(in srgb, currentColor 70%, transparent);
  animation: dating-ripple 0.6s cubic-bezier(0.1, 0.7, 0.2, 1) both;
}

.dating-marker-arrow-axis,
.dating-marker-arrow-gap {
  position: absolute;
  width: 0;
  height: 0;
}

.dating-marker-arrow-gap {
  transform: translateX(16px);
  transition:
    transform 0.25s cubic-bezier(0.3, 1.6, 0.5, 1),
    opacity 0.12s,
    filter 0.15s;
}

.dating-marker-arrow {
  position: absolute;
  width: 18px;
  height: 18px;
  max-width: none;
  transform: translate(-50%, -50%);
  filter: drop-shadow(
    0 0 3px color-mix(in srgb, currentColor 80%, transparent)
  );
}

.dating-marker.dragging .dating-marker-arrow-gap {
  transform: translateX(24px);
  animation: dating-nudge 1.2s ease-in-out 0.3s infinite;
}

@keyframes dating-dot-pop {
  0%,
  100% {
    transform: scale(1);
  }

  30% {
    transform: scale(1.8);
  }
}

@keyframes dating-ripple {
  from {
    opacity: 1;
    transform: translate(-50%, -50%) scale(0.9);
    border-width: 2px;
  }

  to {
    opacity: 0;
    transform: translate(-50%, -50%) scale(2.4);
    border-width: 0.5px;
  }
}

@keyframes dating-nudge {
  0%,
  100% {
    transform: translateX(24px);
  }

  50% {
    transform: translateX(calc(24px - 1.5px));
  }
}
</style>
