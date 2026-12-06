<!--
  BD2ModPreview, Copyright (c) 2025 bruhnn
  Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.
-->

<script setup lang="ts">
import { Ellipsis, EllipsisVertical, Plus } from "@lucide/vue";
import { onMounted, onUnmounted, nextTick } from "vue";
import { useI18n } from "vue-i18n";

import { useCharactersStore } from "./stores/characters";
import { useModManagerStore } from "./stores/modManager";
import { usePreviewerStore } from "./stores/previewer.ts";
import { useUIStore } from "./stores/ui";
import { useDatingScenesStore } from "./stores/datingScenes";

import { useFolderDrop } from "./composables/useFolderDrop";
import { useLaunchArgs } from "./composables/useLaunchArgs";
import { errorText, useLogger } from "./composables/useLogger";

import Toolbar from "./components/Toolbar.vue";
import Settings from "./components/modals/Settings.vue";
import WhatsNew from "./components/modals/WhatsNew.vue";
import Preview from "./components/Preview.vue";
import Logging from "./components/modals/Logging.vue";
import History from "./components/modals/History.vue";
import GameBackgroundPrompt from "./components/modals/GameBackgroundPrompt.vue";
import CharactersList from "./components/CharactersList.vue";
import Backgrounds from "./components/modals/Backgrounds.vue";

import { updateCutscenes } from "./utils/cutsceneData";
import { appHost, operatingSystem } from "./utils/appSummary";
import { isDocked, platform } from "./backends";
import { useCharactersList } from "./composables/useCharactersList.ts";
import { usePreviewGrid } from "./composables/usePreviewGrid.ts";

platform.saveWindowState()

const { logMessage, clearLogs } = useLogger();
const { t } = useI18n();

const uiStore = useUIStore();
const datingScenesStore = useDatingScenesStore();
const modManager = useModManagerStore();
const charactersStore = useCharactersStore();
const previewerStore = usePreviewerStore();

const {
  isCharacterListVisible,
  charactersWidth,
  onStartCharactersResize,
  onMoveCharactersResize,
  onStopCharactersResize,
} = useCharactersList();

const {
  rowSizes,
  columnSizes,
  previews,
  onStartResize,
  onMoveResize,
  onStopResize
} = usePreviewGrid()

const { folderDropTarget, initializeFolderDrop } = useFolderDrop();
const { initializeLaunchArgs } = useLaunchArgs();

onMounted(async () => {
  clearLogs();

  await initializeLaunchArgs();
  await uiStore.loadLanguage();

  logMessage("App started", "info", {
    Version: await platform.getVersion().catch(() => "Unknown"),
    System: `${operatingSystem()} (${appHost()})`,
    Language: uiStore.language,
  });

  // these functions we dont need to wait because they are not critical for the app to start, but we want to run them in parallel to save time
  void Promise.allSettled([
    initializeFolderDrop(),
    modManager.initialize(),
    charactersStore.loadCharacters(),
    updateCutscenes(),
    datingScenesStore.load().catch((error) => {
      logMessage("Could not load dating interactions", "warning", { Error: errorText(error) });
    }),
    uiStore.checkSupporter().then(
      () => {
        logMessage(uiStore.isSupporter ? "Supporter access active" : "Not a supporter", "info");
      },
      (error) => {
        logMessage("Could not check supporter access", "error", {
          Error: errorText(error),
          "Using saved status": uiStore.isSupporter ? "Supporter" : "Not a supporter",
        });
      },
    ),
  ]);

  if (!isDocked) await uiStore.shouldShowWhatsNew();

  if (previewerStore.previewers.length === 0) {
    previewerStore.openPreview(t("preview.newPreview"));
  }

  await nextTick();

  if (!isDocked) await platform.showWindow();

  logMessage("App ready", "success");
});

onUnmounted(() => {
  modManager.dispose();
});
</script>

<template>
  <div id="app">
    <Teleport to="body">
      <div
        v-if="folderDropTarget"
        class="folder-drop-target"
        :style="{
          left: folderDropTarget.left + 'px',
          top: folderDropTarget.top + 'px',
          width: folderDropTarget.width + 'px',
          height: folderDropTarget.height + 'px',
        }"
      >
        <Plus :size="18" />
      </div>
    </Teleport>

    <!-- #modals> -->
    <Logging :show="uiStore.isLogsVisible" @close="uiStore.closeLogs" />
    <History :show="uiStore.isHistoryVisible" @close="uiStore.closeHistory" />
    <WhatsNew
      :show="uiStore.isWhatsNewVisible"
      @close="uiStore.closeWhatsNew"
    />
    <GameBackgroundPrompt />
    <Backgrounds
      :show="uiStore.isBackgroundsVisible"
      @close="uiStore.closeBackgrounds"
    />
    <!-- modals# -->

    <main id="main">
      <Toolbar
        :characters-open="isCharacterListVisible"
        @characters="isCharacterListVisible = !isCharacterListVisible"
      />

      <div id="workspace">
        <div id="content">
          <div
            id="preview-grid"
            :style="{
              gridTemplateRows: rowSizes
                .map((size) => `minmax(0, ${size}fr)`)
                .join(' '),
            }"
          >
            <div
              v-for="(row, rowIndex) in previews"
              :key="row.row"
              class="preview-row"
              :style="{
                gridTemplateColumns: (
                  columnSizes[row.row] || row.previews.map(() => 1)
                )
                  .map((size) => `minmax(0, ${size}fr)`)
                  .join(' '),
              }"
            >
              <div
                v-for="(preview, columnIndex) in row.previews"
                :key="preview.id"
                class="preview-cell"
              >
                <Preview
                  :preview-id="preview.id"
                  :can-add-right="columnIndex === row.previews.length - 1"
                  :can-add-bottom="rowIndex === previews.length - 1"
                />
                <div
                  v-if="columnIndex < row.previews.length - 1"
                  class="resize-divider resize-column"
                  :title="t('preview.resize')"
                  role="separator"
                  aria-orientation="vertical"
                  @pointerdown="
                    onStartResize($event, 'column', columnIndex, row.row)
                  "
                  @pointermove="onMoveResize"
                  @pointerup="onStopResize"
                  @pointercancel="onStopResize"
                  @lostpointercapture="onStopResize"
                  @dblclick="
                    columnSizes[row.row][columnIndex] = columnSizes[row.row][
                      columnIndex + 1
                    ] =
                      1
                  "
                >
                  <EllipsisVertical :size="12" />
                </div>
              </div>
              <div
                v-if="rowIndex < previews.length - 1"
                class="resize-divider resize-row"
                :title="t('preview.resize')"
                role="separator"
                aria-orientation="horizontal"
                @pointerdown="onStartResize($event, 'row', rowIndex)"
                @pointermove="onMoveResize"
                @pointerup="onStopResize"
                @pointercancel="onStopResize"
                @lostpointercapture="onStopResize"
                @dblclick="rowSizes[rowIndex] = rowSizes[rowIndex + 1] = 1"
              >
                <Ellipsis :size="12" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>

    <Transition name="characters">
      <aside
        v-show="isCharacterListVisible"
        id="characters-list"
        :aria-label="t('preview.characters')"
        :style="{ '--characters-width': `${charactersWidth}vw` }"
      >
        <div
          class="resize-divider resize-characters"
          :title="t('preview.resize')"
          role="separator"
          :aria-label="t('preview.resizeCharacters')"
          aria-orientation="vertical"
          @pointerdown="onStartCharactersResize"
          @pointermove="onMoveCharactersResize"
          @pointerup="onStopCharactersResize"
          @pointercancel="onStopCharactersResize"
          @lostpointercapture="onStopCharactersResize"
        >
          <EllipsisVertical :size="12" aria-hidden="true" />
        </div>
        <div id="characters-content">
          <CharactersList :visible="isCharacterListVisible" />
        </div>
      </aside>
    </Transition>
    <Settings
      :show="uiStore.isSettingsVisible"
      @close="uiStore.closeSettings"
    />
  </div>
</template>

<style scoped>
.folder-drop-target {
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

#main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}

#workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  position: relative;
}

#content {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

#characters-list {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 0 0 var(--characters-width);
  min-width: 0;
  min-height: 0;
  border-left: 1px solid var(--border-default);
  overflow: hidden;
  background: var(--surface-panel);
}

#characters-content {
  flex: 1;
  width: var(--characters-width);
  min-height: 0;
  overflow: hidden;
}

#characters-list.characters-enter-active,
#characters-list.characters-leave-active {
  transition:
    flex-basis 200ms ease-out,
    transform 200ms ease-out;
}

#characters-list.characters-enter-from,
#characters-list.characters-leave-to {
  flex-basis: 0;
  transform: translateX(100%);
  border-left-width: 0;
}

@media (prefers-reduced-motion: reduce) {
  #characters-list.characters-enter-active,
  #characters-list.characters-leave-active {
    transition: none;
  }
}

#preview-grid {
  display: grid;
  gap: 8px;
  padding: 8px;
  width: 100%;
  height: 100%;
}

.preview-row {
  position: relative;
  display: grid;
  gap: 8px;
  min-width: 0;
  min-height: 0;
}

.preview-cell {
  position: relative;
  min-width: 0;
  min-height: 0;
}

.resize-divider {
  position: absolute;
  z-index: 10;
  touch-action: none;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
}

.resize-divider::before {
  content: "";
  position: absolute;
  background: var(--border-default);
  opacity: 0;
  transition: opacity 120ms ease-out;
}

.resize-column::before,
.resize-characters::before {
  top: 0;
  bottom: 0;
  width: 2px;
}

.resize-row::before {
  left: 0;
  right: 0;
  height: 3px;
}

.resize-divider svg {
  position: relative;
  flex-shrink: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease-out;
}

.resize-column svg,
.resize-characters svg {
  box-sizing: content-box;
  padding: 4px 0;
}

.resize-row svg {
  box-sizing: content-box;
  padding: 0 6px;
}

#characters-list .resize-characters {
  left: 0;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
}

.resize-column {
  right: -7px;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: col-resize;
}

.resize-row {
  left: 0;
  right: 0;
  bottom: -7px;
  height: 6px;
  cursor: row-resize;
}

.resize-divider:hover::before,
.resize-divider:active::before {
  opacity: 0;
}

.resize-divider:hover svg,
.resize-divider:active svg {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .resize-divider::before,
  .resize-divider svg {
    transition: none;
  }
}
</style>
