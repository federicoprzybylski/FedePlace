mod storage;

use tauri::Manager;

fn data_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map_err(|e| e.to_string())
}

/// Respaldo en archivo de lo que la app guarda en la ventana (ver src/data/persistence.ts).
#[tauri::command]
async fn read_snapshot(app: tauri::AppHandle) -> Result<Option<String>, String> {
    storage::read_snapshot(&data_dir(&app)?)
}

#[tauri::command]
async fn write_snapshot(app: tauri::AppHandle, json: String) -> Result<(), String> {
    storage::write_snapshot(&data_dir(&app)?, &json)
}

#[tauri::command]
async fn write_backup(app: tauri::AppHandle, label: String, json: String) -> Result<String, String> {
    storage::write_backup(&data_dir(&app)?, &label, &json)
}

#[tauri::command]
async fn storage_dir(app: tauri::AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().into_owned())
}

// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![greet, read_snapshot, write_snapshot, write_backup, storage_dir])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
