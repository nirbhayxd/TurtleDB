mod commands;
mod db;
mod model;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(commands::AppState(Default::default()))
        .invoke_handler(tauri::generate_handler![
            commands::connect,
            commands::execute_sql,
            commands::search_table,
            commands::query_rows // <--- THE MISSING COMMAND IS HERE
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
