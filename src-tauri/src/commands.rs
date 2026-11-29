use crate::download::{download_file, get_download_info};
use crate::errors::{DownloadError, Error};
use crate::types::{DownloadFinished, SpineAssetData};
use crate::utils::{detect_folder_type, file_to_data_uri};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use sha2::{Sha256, Digest};
use tauri::{AppHandle, Emitter};
use log::{error};

#[tauri::command]
pub fn get_user_locale() -> String {
    sys_locale::get_locale().unwrap_or_else(|| String::from("en-US"))
}

#[tauri::command]
pub fn get_spine_assets(folder_path: String) -> Result<SpineAssetData, Error> {
    let dir_path = Path::new(&folder_path);

    let mut raw_data = HashMap::new();
    let mut skel_path: Option<PathBuf> = None;
    let mut atlas_path: Option<PathBuf> = None;

    if !dir_path.exists() {
        return Err(Error::DirectoryNotFound(folder_path));
    }

    let entries = fs::read_dir(dir_path).map_err(|error| {
        Error::DirectoryInvalidError(folder_path.to_string(), error.to_string())
    })?;

    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension().and_then(|s| s.to_str()) {
                match ext {
                    "json" | "skel" => {
                        skel_path = Some(path.clone());
                        let (file_name, data_uri) = file_to_data_uri(&path)?;
                        raw_data.insert(file_name, data_uri);
                    }
                    "atlas" => {
                        atlas_path = Some(path.clone());
                        let (file_name, data_uri) = file_to_data_uri(&path)?;
                        raw_data.insert(file_name, data_uri);
                    }
                    "png" => {
                        let (file_name, data_uri) = file_to_data_uri(&path)?;
                        raw_data.insert(file_name, data_uri);
                    }
                    _ => {}
                }
            }
        }
    }

    let skel_file = skel_path.ok_or(Error::MissingSkeletonOrJson)?;
    let atlas_file = atlas_path.ok_or(Error::MissingAtlas)?;

    let skeleton_filename = skel_file
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or(Error::InvalidSkeletonFileName)?
        .to_string();

    let atlas_filename = atlas_file
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or(Error::InvalidAtlasFileName)?
        .to_string();

    let (mod_type, id_option) = detect_folder_type(folder_path.clone());

    Ok(SpineAssetData {
        mod_type,
        mod_id: id_option,
        skeleton_filename,
        atlas_filename,
        raw_data,
    })
}

#[tauri::command]
pub fn get_mod_backgrounds(folder_path: String) -> Result<Vec<(String, String)>, Error> {
    let path = Path::new(&folder_path).join("textures");
    let entries = match fs::read_dir(&path) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(Error::IOError(error.to_string())),
    };
    let mut images = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| Error::IOError(error.to_string()))?;
        let path = entry.path();
        if !entry.file_type().map_err(|error| Error::IOError(error.to_string()))?.is_file() {
            continue;
        }
        let extension = path.extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase();
        if matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp") {
            images.push(file_to_data_uri(&path)?);
        }
    }
    images.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(images)
}

#[tauri::command]
pub fn download_missing_skeleton(app: AppHandle, folder_path: String) -> Result<(), DownloadError> {
    let (mod_type, char_id_option) = detect_folder_type(folder_path.clone());
    let char_id = char_id_option.ok_or(DownloadError::CharacterIdNotFound)?;

    let (base_url, remote_path, local_filename) = get_download_info(mod_type, &char_id)?;

    let dir_path = Path::new(&folder_path);
    let skel_file_path = dir_path.join(&local_filename);

    if !skel_file_path.exists() {
        download_file(
            app.clone(),
            &format!("{}{}", base_url, remote_path),
            &skel_file_path,
        )?;

        app.emit(
            "download-finished",
            DownloadFinished {
                destination_path: folder_path,
            },
        )
        .map_err(|e| {
            DownloadError::NetworkError(format!("Failed to emit download-finished event: {}", e))
        })?;
    }

    Ok(())
}

#[cfg(windows)]
fn read_machine_guid() -> Result<String, Error> {
    use winreg::enums::HKEY_LOCAL_MACHINE;
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);

    let key = hklm
        .open_subkey(r"SOFTWARE\Microsoft\Cryptography")
        .map_err(|err| {
            error!("Failed to open registry key: {}", err);
            Error::MachineIdNotFound
        })?;

    let machine_guid: String = key
        .get_value("MachineGuid")
        .map_err(|err| {
            error!("Failed to get MachineGuid value: {}", err);
            Error::MachineIdNotFound
        })?;

    Ok(machine_guid)
}

#[cfg(not(windows))]
fn read_machine_guid() -> Result<String, Error> {
    ["/etc/machine-id", "/var/lib/dbus/machine-id"]
        .iter()
        .find_map(|path| std::fs::read_to_string(path).ok())
        .filter(|id| !id.trim().is_empty())
        .ok_or_else(|| {
            error!("Failed to read machine id");
            Error::MachineIdNotFound
        })
}

#[tauri::command]
pub fn get_machine_id() -> Result<String, Error> {
    let machine_guid = read_machine_guid()?;

    let mut hasher = Sha256::new();

    hasher.update(b"BD2ModPreview");
    hasher.update(machine_guid.trim().to_lowercase().as_bytes());

    let hash = hasher.finalize();

    Ok(hex::encode(hash))
}