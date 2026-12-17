// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs::{self, File};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;
use tauri::Manager;

static DATA_DIR_CACHE: OnceLock<PathBuf> = OnceLock::new();

fn is_dir_writable(dir: &Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    let probe = dir.join(".suxin_write_probe");
    match File::create(&probe) {
        Ok(mut f) => {
            let ok = f.write_all(b"ok").is_ok();
            drop(f);
            let _ = fs::remove_file(&probe);
            ok
        }
        Err(_) => false,
    }
}

fn resolve_data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Some(cached) = DATA_DIR_CACHE.get() {
        return Ok(cached.clone());
    }

    let mut chosen: Option<PathBuf> = None;

    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let portable_dir = exe_dir.join("data");
            if is_dir_writable(&portable_dir) {
                chosen = Some(portable_dir);
            }
        }
    }

    let final_dir = match chosen {
        Some(dir) => dir,
        None => {
            let app_dir = app
                .path()
                .app_local_data_dir()
                .map_err(|e| format!("无法获取本地数据目录: {e}"))?;
            let fallback = app_dir.join("data");
            fs::create_dir_all(&fallback)
                .map_err(|e| format!("创建数据目录失败: {e}"))?;
            fallback
        }
    };

    let _ = fs::create_dir_all(final_dir.join("books"));
    let _ = DATA_DIR_CACHE.set(final_dir.clone());
    Ok(final_dir)
}

fn safe_join(base: &Path, rel: &str) -> Result<PathBuf, String> {
    let mut out = base.to_path_buf();
    let mut count = 0usize;
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => {
                out.push(part);
                count += 1;
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("非法相对路径".to_string());
            }
        }
    }
    if count == 0 {
        return Err("路径不能为空".to_string());
    }
    Ok(out)
}

fn sanitize_id(id: &str) -> Result<String, String> {
    if id.is_empty()
        || id.len() > 120
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("非法的书籍标识".to_string());
    }
    Ok(id.to_string())
}

fn atomic_write(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    let tmp = PathBuf::from(format!("{}.tmp", target.to_string_lossy()));
    {
        let mut f = File::create(&tmp).map_err(|e| format!("创建临时文件失败: {e}"))?;
        f.write_all(bytes)
            .map_err(|e| format!("写入数据失败: {e}"))?;
        let _ = f.sync_all();
    }
    if let Err(e) = fs::rename(&tmp, target) {
        let _ = fs::remove_file(target);
        fs::rename(&tmp, target).map_err(|_| format!("保存文件失败: {e}"))?;
    }
    Ok(())
}

const B64_CHARS: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i] as u32;
        let b1 = if i + 1 < input.len() {
            input[i + 1] as u32
        } else {
            0
        };
        let b2 = if i + 2 < input.len() {
            input[i + 2] as u32
        } else {
            0
        };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(B64_CHARS[((triple >> 18) & 0x3F) as usize] as char);
        out.push(B64_CHARS[((triple >> 12) & 0x3F) as usize] as char);
        if i + 1 < input.len() {
            out.push(B64_CHARS[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < input.len() {
            out.push(B64_CHARS[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

fn b64_val(c: u8) -> Option<u8> {
    match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return Err("无效的 Base64 数据长度".to_string());
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks(4) {
        let a = b64_val(chunk[0]).ok_or_else(|| "无效 Base64 字符".to_string())? as u32;
        let b = b64_val(chunk[1]).ok_or_else(|| "无效 Base64 字符".to_string())? as u32;
        let pad_c = chunk[2] == b'=';
        let pad_d = chunk[3] == b'=';
        let c = if pad_c {
            0
        } else {
            b64_val(chunk[2]).ok_or_else(|| "无效 Base64 字符".to_string())? as u32
        };
        let d = if pad_d {
            0
        } else {
            b64_val(chunk[3]).ok_or_else(|| "无效 Base64 字符".to_string())? as u32
        };
        let triple = (a << 18) | (b << 12) | (c << 6) | d;
        out.push(((triple >> 16) & 0xFF) as u8);
        if !pad_c {
            out.push(((triple >> 8) & 0xFF) as u8);
        }
        if !pad_d {
            out.push((triple & 0xFF) as u8);
        }
    }
    Ok(out)
}

#[tauri::command]
fn get_data_dir(app: tauri::AppHandle) -> Result<String, String> {
    let dir = resolve_data_dir(&app)?;
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
fn read_json_file(app: tauri::AppHandle, rel_path: String) -> Result<Option<String>, String> {
    let base = resolve_data_dir(&app)?;
    let path = safe_join(&base, &rel_path)?;
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path).map_err(|e| format!("读取文件失败: {e}"))?;
    Ok(Some(content))
}

#[tauri::command]
fn write_json_file(
    app: tauri::AppHandle,
    rel_path: String,
    content: String,
) -> Result<(), String> {
    let base = resolve_data_dir(&app)?;
    let path = safe_join(&base, &rel_path)?;
    atomic_write(&path, content.as_bytes())
}

#[tauri::command]
fn list_book_ids(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let base = resolve_data_dir(&app)?;
    let books_dir = base.join("books");
    if !books_dir.exists() {
        return Ok(Vec::new());
    }
    let mut ids = Vec::new();
    let entries = fs::read_dir(&books_dir).map_err(|e| format!("读取书籍目录失败: {e}"))?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() && p.join("meta.json").exists() {
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                ids.push(name.to_string());
            }
        }
    }
    ids.sort();
    Ok(ids)
}

#[tauri::command]
fn list_dir_files(app: tauri::AppHandle, rel_dir: String) -> Result<Vec<String>, String> {
    let base = resolve_data_dir(&app)?;
    let dir = safe_join(&base, &rel_dir)?;
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    let entries = fs::read_dir(&dir).map_err(|e| format!("读取子目录失败: {e}"))?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if !name.ends_with(".tmp") {
                    files.push(name.to_string());
                }
            }
        }
    }
    files.sort();
    Ok(files)
}

#[tauri::command]
fn delete_book_dir(app: tauri::AppHandle, book_id: String) -> Result<(), String> {
    let safe_id = sanitize_id(&book_id)?;
    let base = resolve_data_dir(&app)?;
    let dir = base.join("books").join(safe_id);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("删除书籍目录失败: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn write_binary_base64(
    app: tauri::AppHandle,
    rel_path: String,
    b64: String,
) -> Result<(), String> {
    let base = resolve_data_dir(&app)?;
    let path = safe_join(&base, &rel_path)?;
    let bytes = base64_decode(&b64)?;
    atomic_write(&path, &bytes)
}

#[tauri::command]
fn read_binary_base64(app: tauri::AppHandle, rel_path: String) -> Result<Option<String>, String> {
    let base = resolve_data_dir(&app)?;
    let path = safe_join(&base, &rel_path)?;
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| format!("读取图片资源失败: {e}"))?;
    Ok(Some(base64_encode(&bytes)))
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_data_dir,
            read_json_file,
            write_json_file,
            list_book_ids,
            list_dir_files,
            delete_book_dir,
            write_binary_base64,
            read_binary_base64
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
