// BD2ModPreview, Copyright (c) 2025 bruhnn
// Licensed under GPL-3.0-or-later. See LICENSE and NOTICE for the applicable section 7 terms and Spine Runtimes permission.

use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(tag = "type", content = "message")]
pub enum Error {
    DirectoryNotFound(String),             // folder path
    DirectoryInvalidError(String, String), // folder path, error
    MissingSkeletonOrJson,
    MissingAtlas,
    InvalidSkeletonFileName,
    InvalidAtlasFileName,
    InvalidFileName(String),
    MachineIdNotFound,
    IOError(String),
}

#[derive(Debug, Serialize)]
#[serde(tag = "type", content = "message")]
pub enum DownloadError {
    NetworkError(String),
    SkeletonNotFound(String),
    ServerError(String),
    Unauthorized,
    InvalidUrl(String),
    FileCreationError(String),
    WriteError(String),
    ContentLengthMissing,
    UnsupportedModType,
    CharacterIdNotFound,
}
