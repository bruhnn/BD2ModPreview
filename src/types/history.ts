// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

import { SpineSource } from "./spine";

export interface HistoryItem {
    id: number,
    title?: string,
    source: SpineSource,
    characterId?: string | null,
    modType?: string | null
    timestamp: string
}
