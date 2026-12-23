//! Linux only: gives the windows the name of the app's installed `.desktop` file.
//!
//! Wayland has no window icons of its own here: the desktop looks for a file called
//! `<app id>.desktop`. Packages and AppImage tools each name that file their own way
//! (`CozyNotepad.desktop`, `cozynotepad.desktop`, ...), so the app looks for its entry
//! by `StartupWMClass`, which they all keep, and uses that file's name as its id.

use std::path::{Path, PathBuf};

/// The `StartupWMClass` that Tauri writes: the name of the binary.
const WM_CLASS: &str = env!("CARGO_PKG_NAME");

/// Must run before GTK starts, which reads the name once per window.
pub fn use_installed_app_id() {
    // X11 matches `StartupWMClass` against the default name, so leave that alone.
    if std::env::var_os("WAYLAND_DISPLAY").is_none() {
        return;
    }
    if let Some(id) = find_app_id(&application_dirs()) {
        glib::set_prgname(Some(id));
    }
}

/// The folders the desktop reads entries from, most important first.
fn application_dirs() -> Vec<PathBuf> {
    // An AppImage puts its own contents in XDG_DATA_DIRS, which the desktop cannot see.
    let app_dir = std::env::var_os("APPDIR").filter(|dir| !dir.is_empty());
    let system = std::env::var_os("XDG_DATA_DIRS")
        .filter(|dirs| !dirs.is_empty())
        .unwrap_or_else(|| "/usr/local/share:/usr/share".into());
    std::iter::once(glib::user_data_dir())
        .chain(std::env::split_paths(&system))
        .filter(|dir| dir.is_absolute())
        .filter(|dir| !app_dir.as_ref().is_some_and(|app| dir.starts_with(app)))
        .map(|dir| dir.join("applications"))
        .collect()
}

fn find_app_id(dirs: &[PathBuf]) -> Option<String> {
    dirs.iter().find_map(|dir| {
        let mut ids: Vec<String> = std::fs::read_dir(dir)
            .ok()?
            .flatten()
            .map(|entry| entry.path())
            .filter(|path| path.extension().is_some_and(|ext| ext == "desktop") && is_ours(path))
            .filter_map(|path| Some(path.file_stem()?.to_str()?.to_owned()))
            .collect();
        // The order of a folder is arbitrary; keep the choice the same between runs.
        ids.sort();
        ids.into_iter().next()
    })
}

fn is_ours(path: &Path) -> bool {
    std::fs::read_to_string(path).is_ok_and(|text| {
        text.lines()
            .filter_map(|line| line.split_once('='))
            .any(|(key, value)| key.trim() == "StartupWMClass" && value.trim() == WM_CLASS)
    })
}

#[cfg(test)]
mod tests {
    use super::find_app_id;
    use std::fs;

    const OURS: &str = "[Desktop Entry]\nName=CozyNotepad\nStartupWMClass=cozy-notepad\n";

    #[test]
    fn finds_the_entry_whatever_its_name() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("a.desktop"), "[Desktop Entry]\nStartupWMClass=other\n").unwrap();
        fs::write(dir.path().join("b.txt"), OURS).unwrap();
        fs::write(dir.path().join("my.Cozy.desktop"), OURS).unwrap();
        let dirs = [dir.path().join("missing"), dir.path().to_path_buf()];
        assert_eq!(find_app_id(&dirs).as_deref(), Some("my.Cozy"));
    }

    #[test]
    fn earlier_folders_win() {
        let (user, system) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        fs::write(user.path().join("cozynotepad.desktop"), OURS).unwrap();
        fs::write(system.path().join("CozyNotepad.desktop"), OURS).unwrap();
        let dirs = [user.path().to_path_buf(), system.path().to_path_buf()];
        assert_eq!(find_app_id(&dirs).as_deref(), Some("cozynotepad"));
    }

    #[test]
    fn no_entry_keeps_the_default() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(find_app_id(&[dir.path().to_path_buf()]), None);
    }
}
