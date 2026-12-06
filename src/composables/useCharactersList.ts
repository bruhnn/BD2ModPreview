// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { ref } from "vue";

export const useCharactersList = () => {
	const isCharacterListVisible = ref(false);
	const charactersWidth = ref(40);
	let charactersResize: { start: number; width: number } | null = null;

	const toggleCharacterListVisibility = () => {
		isCharacterListVisible.value = !isCharacterListVisible.value;
	};

	function onStartCharactersResize(event: PointerEvent) {
		if (event.button !== 0) return;
		charactersResize = {
			start: event.clientX,
			width: charactersWidth.value,
		};
		const handle = event.currentTarget as HTMLElement;
		handle.setPointerCapture(event.pointerId);
		event.preventDefault();
	}

	function onMoveCharactersResize(event: PointerEvent) {
		if (!charactersResize) return;
		charactersWidth.value = Math.max(
			20,
			Math.min(
				80,
				charactersResize.width +
					((charactersResize.start - event.clientX) / window.innerWidth) *
						100,
			),
		);
	}

	function onStopCharactersResize() {
		charactersResize = null;
	}

	return {
		isCharacterListVisible,
		charactersWidth,
		toggleCharacterListVisibility,
		onStartCharactersResize,
		onMoveCharactersResize,
		onStopCharactersResize,
	};
};
