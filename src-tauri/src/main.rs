#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose::STANDARD, Engine};
use lofty::{file::TaggedFileExt, tag::Accessor};
use std::{fs, path::Path};
use tauri::Manager;

#[derive(serde::Serialize)]
struct Song {
    path: String,
    title: String,
    artist: String,
    genre: Option<String>,
    album: Option<String>,
}

fn walk(dir: &Path, out: &mut Vec<Song>, depth: u8) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for path in entries.flatten().map(|e| e.path()) {
        if path.is_dir() {
            if depth < 5 {
                walk(&path, out, depth + 1);
            }
            continue;
        }
        let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
        if !["mp3", "flac", "m4a", "aac", "ogg", "wav"].contains(&ext.as_str()) {
            continue;
        }
        let file = lofty::read_from_path(&path).ok();
        let tag = file.as_ref().and_then(|f| f.primary_tag().or_else(|| f.first_tag()));
        let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        out.push(Song {
            album: tag.and_then(|t| t.album()).map(|s| s.into_owned()),
            genre: tag.and_then(|t| t.genre()).map(|s| s.into_owned()),
            title: tag.and_then(|t| t.title()).map(|s| s.into_owned()).unwrap_or(name),
            artist: tag.and_then(|t| t.artist()).map(|s| s.into_owned())
                .unwrap_or_else(|| "Tidak diketahui".into()),
            path: path.to_string_lossy().into_owned(),
        });
    }
}

#[tauri::command(async)]
fn scan(app: tauri::AppHandle, folder: String) -> Result<Vec<Song>, String> {
    // Hanya folder pilihan user yang boleh dibaca pemutar.
    app.asset_protocol_scope().allow_directory(&folder, true).map_err(|e| e.to_string())?;
    let mut songs = Vec::new();
    walk(Path::new(&folder), &mut songs, 0);
    songs.sort_by_key(|s| s.title.to_lowercase());
    Ok(songs)
}

#[tauri::command(async)]
fn lyrics(path: String) -> Option<String> {
    fs::read_to_string(Path::new(&path).with_extension("lrc")).ok()
}

#[tauri::command(async)]
fn cover(path: String) -> Option<String> {
    let file = lofty::read_from_path(path).ok()?;
    let picture = file.primary_tag().or_else(|| file.first_tag())?.pictures().first()?;
    let mime = picture.mime_type().map(|m| m.as_str()).unwrap_or("image/jpeg");
    Some(format!("data:{mime};base64,{}", STANDARD.encode(picture.data())))
}

fn check_json(path: &str) -> Result<(), String> {
    if path.to_lowercase().ends_with(".json") { Ok(()) } else { Err("harus file .json".into()) }
}

#[tauri::command]
fn write_backup(path: String, data: String) -> Result<(), String> {
    check_json(&path)?;
    fs::write(path, data).map_err(|e| e.to_string())
}

#[tauri::command]
fn read_backup(path: String) -> Result<String, String> {
    check_json(&path)?;
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    std::process::Command::new("explorer")
        .arg("/select,")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        // Tutup jendela utama = tutup juga pop-up lirik.
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, tauri::WindowEvent::Destroyed) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![scan, lyrics, cover, write_backup, read_backup, reveal])
        .run(tauri::generate_context!())
        .expect("gagal menjalankan Verso");
}
