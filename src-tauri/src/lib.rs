#[cfg(target_os = "linux")]
mod desktop_entry;
mod document;
mod links;
mod office;
mod recent;
mod session;

use std::path::{Path, PathBuf};

use tauri::{AppHandle, DragDropEvent, Emitter, Manager, WindowEvent};

/// Queues files that the system asks the running app to open, and brings it forward.
fn open_files(app: &AppHandle, paths: impl IntoIterator<Item = PathBuf>) {
    app.state::<document::PendingFiles>().add(paths);
    // The page then asks for them; it is not told the paths. At startup it asks anyway.
    let _ = app.emit("files-pending", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    desktop_entry::use_installed_app_id();

    // "Open with" and the command line pass files as arguments.
    let pending = document::PendingFiles::default();
    pending.add(std::env::args_os().skip(1).map(Into::into));

    tauri::Builder::default()
        // First, so that a second copy stops here. "Open with" starts one for each
        // file, which belongs in a tab of the window that is already there.
        .plugin(tauri_plugin_single_instance::init(|app, args, folder| {
            // Relative to where the other copy was started. Absolute ones stay as they are.
            open_files(app, args.into_iter().skip(1).map(|file| Path::new(&folder).join(file)));
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        // Only for restarting after an update.
        .plugin(tauri_plugin_process::init())
        .manage(document::OpenFiles::default())
        .manage(pending)
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) = event {
                window
                    .state::<document::PendingFiles>()
                    .add(paths.iter().cloned());
                // The page then asks for them; it is not told the paths.
                let _ = window.emit("files-pending", ());
            }
        })
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            app.manage(recent::RecentFiles::new(dir.clone()));
            app.manage(session::SessionStore::new(dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            document::open_document,
            document::open_pending_document,
            document::save_document,
            document::close_document,
            document::reopen_document,
            links::open_link,
            recent::list_recent_files,
            recent::open_recent_document,
            recent::clear_recent_files,
            session::restore_session,
            session::save_session,
        ])
        .build(tauri::generate_context!())
        .expect("error while running CozyNotepad")
        .run(|_app, _event| {
            // macOS passes files as an event rather than as arguments.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                open_files(_app, urls.iter().filter_map(|url| url.to_file_path().ok()));
            }
        });
}
