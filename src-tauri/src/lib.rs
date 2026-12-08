mod document;
mod session;

use tauri::{DragDropEvent, Emitter, Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // "Open with" and the command line pass files as arguments.
    let pending = document::PendingFiles::default();
    pending.add(std::env::args_os().skip(1).map(Into::into));

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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
            app.manage(session::SessionStore::new(dir));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            document::open_document,
            document::open_pending_document,
            document::save_document,
            document::close_document,
            session::restore_session,
            session::save_session,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CozyNotepad");
}
