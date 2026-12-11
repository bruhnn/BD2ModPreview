// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

export interface SequenceEntry {
  animation: string;
  delay: number;
  // duration in sequence seconds. Null uses the animation's remaining length at the chosen speed
  duration: number | null;
  loop?: boolean;
  // overrides duration when set
  times?: number;
  // mutes the animation's own sound. Sounds added to the step play separately
  muted?: boolean;
  // offset in the source animation's seconds
  startFrom?: number;
  speed?: number;
  blendIn?: number;
  blendOut?: number;
}

export interface SequenceSound {
  // "cutscene:<file hash>" or "dating:<event name>"
  sound: string;
  delay: number;
}

export interface AnimationSequence {
  name: string;
  steps: SequenceEntry[][];
  // sounds of each step, in the same order as steps
  sounds?: SequenceSound[][];
}

export interface SoundClip {
  id: string;
  source: "cutscene" | "dating";
  name: string;
  buffer: AudioBuffer;
  channel: "voices" | "effects" | "cutscenes";
  cutsceneStart?: number;
}

export type SpineSource =
  | { type: "folder"; path: string }
  | { type: "url"; initialAnimation?: string; skeletonUrl: string; atlasUrl: string, skeletonUrlFallback?: string; atlasUrlFallback?: string };
export interface SpineAssetsData {
    // modType?: string | null,
    // modId?: string | null,
    skeletonFilename: string;
    atlasFilename: string;
    rawData?: Record<string, string>;
}

export interface SpinePlayer {
    dispose: () => void;
    play: () => void;
    pause: () => void;
    skeleton: any;
    sceneRenderer: any;
    config: any;
    bg: any;
    animationState: any;
    canvas: HTMLCanvasElement;
    setAnimation: (animation: string, loop: boolean) => void;
    setViewport: (animation: string) => void;
    addAnimation: () => void;
    draw: () => void;
}


export type ScreenshotMode = "full" | "custom";

export interface ScreenshotOptions {
    mode: ScreenshotMode;
    transparent: boolean;
    width?: number;
    height?: number;
}

export interface ScreenshotSize {
    width: number;
    height: number;
}

export interface ScreenshotInfo extends ScreenshotSize {
    maxSize: number;
    full: ScreenshotSize;
}

export type LoadStepState = "pending" | "loading" | "done" | "error";

export interface LoadStep {
	key: string;
	name: string;
	state: LoadStepState;
	loaded?: number;
	total?: number;
}
