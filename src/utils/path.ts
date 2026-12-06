// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

export function basename(path: string): string {
	return path.split(/[\\/]/).filter(Boolean).pop() || path;
}
