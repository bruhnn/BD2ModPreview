// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { computed, ref, watch } from "vue";
import { usePreviewerStore } from "../stores/previewer";

export const usePreviewGrid = () => {
	const previewerStore = usePreviewerStore();

	const rowSizes = ref<number[]>([]);
	const columnSizes = ref<Record<number, number[]>>({});

	let gridResize: {
		axis: "row" | "column";
		row: number;
		index: number;
		start: number;
		length: number;
		sizes: number[];
	} | null = null;

	const previewRows = computed(() => {
		const rows = [
			...new Set(previewerStore.previewers.map((p) => p.pos.row)),
		].sort((a, b) => a - b);

		return rows.map((row) => ({
			row,
			previews: previewerStore.previewers
				.filter((p) => p.pos.row === row)
				.sort((a, b) => a.pos.column - b.pos.column),
		}));
	});

	function onStartResize(
		event: PointerEvent,
		axis: "row" | "column",
		index: number,
		row = 0,
	) {
		if (event.button !== 0) return;

		const handle = event.currentTarget as HTMLElement;
		const container = handle.closest(
			axis === "row" ? "#preview-grid" : ".preview-row",
		)!;

		const panels = container.querySelectorAll(
			axis === "row" ? ":scope > .preview-row" : ":scope > .preview-cell",
		);

		const length = Array.from(panels).reduce((total, panel) => {
			const bounds = panel.getBoundingClientRect();
			return total + (axis === "row" ? bounds.height : bounds.width);
		}, 0);

		gridResize = {
			axis,
			row,
			index,
			start: axis === "row" ? event.clientY : event.clientX,
			length,
			sizes: [...(axis === "row" ? rowSizes.value : columnSizes.value[row])],
		};

		handle.setPointerCapture(event.pointerId);

		event.preventDefault();
	}

	function onMoveResize(event: PointerEvent) {
		if (!gridResize) return;

		const { axis, row, index, start, length, sizes } = gridResize;

		const delta =
			(((axis === "row" ? event.clientY : event.clientX) - start) / length) *
			sizes.reduce((a, b) => a + b, 0);

		const pair = sizes[index] + sizes[index + 1];

		const first = Math.max(
			pair * 0.1,
			Math.min(pair * 0.9, sizes[index] + delta),
		);

		const target = axis === "row" ? rowSizes.value : columnSizes.value[row];

		target[index] = first;
		target[index + 1] = pair - first;
	}

	function onStopResize() {
		gridResize = null;
	}

	watch(
		() =>
			previewRows.value
				.map((row) => row.previews.map((p) => p.id).join(","))
				.join(";"),
		() => {
			rowSizes.value = previewRows.value.map(() => 1)

			columnSizes.value = Object.fromEntries(
				previewRows.value.map((row) => [row.row, row.previews.map(() => 1)]),
            )
            
			gridResize = null;
		},
		{ immediate: true },
	);

	return {
		rowSizes,
		columnSizes,
		previews: previewRows,
		onStartResize,
		onMoveResize,
		onStopResize,
	};
};
