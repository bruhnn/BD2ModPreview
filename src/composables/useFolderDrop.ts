// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { onUnmounted } from "vue";

import { platform } from "../backends";
import { usePreviewerStore } from "../stores/previewer";
import { basename } from "../utils/path";
import { errorText, useLogger } from "./useLogger";
import { usePreviewDrag } from "./usePreviewDrag";

export function useFolderDrop() {
	const previewerStore = usePreviewerStore();
	const { logMessage } = useLogger();

	const { dropTarget, moveDrag, cancelDrag } = usePreviewDrag(() => {}, true);

	let unlisten: (() => void) | undefined;

	async function initializeFolderDrop(): Promise<void> {
		try {
			unlisten = await platform.onDragDrop((payload) => {
				if (payload.type === "leave") {
					cancelDrag();
					return;
				}

				moveDrag({ clientX: payload.x, clientY: payload.y }, true);

				if (payload.type !== "drop") return;

				const target = dropTarget.value;

				cancelDrag();

				if (!target) return;

				for (const [index, path] of payload.paths.entries()) {
					// [TODO] check if we need this opendroppedrpeview or only openpreview
					previewerStore.openDroppedPreview(
						basename(path),
						{ type: "folder", path },
						index === 0
							? target
							: { row: target.row, column: target.column + index, newRow: false },
					);
				}
			});
					} catch (error) {
			logMessage("Could not set up folder drag and drop", "error", { Error: errorText(error) });
		}
	}

	onUnmounted(() => {
		unlisten?.();
		cancelDrag();
	});

	return { folderDropTarget: dropTarget, initializeFolderDrop };
}
