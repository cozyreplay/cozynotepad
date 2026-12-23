//! Remembers the open tabs between runs, including unsaved text. Paths are added
//! and read back here, so they never pass through the webview.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::{
    document::{file_name, read, write, Format, OpenFiles, TabFile},
    office,
};

const SESSION: &str = "session.json";
const BACKUP: &str = "session.bak";

/// Where the session is kept. Only one running copy of the app may use it, or
/// the copies would overwrite each other's unsaved text.
pub struct SessionStore {
    dir: PathBuf,
    /// Held for as long as the app runs. `None` if another copy has it.
    lock: Option<fs::File>,
}

impl SessionStore {
    pub fn new(dir: PathBuf) -> Self {
        let lock = fs::create_dir_all(&dir)
            .and_then(|()| fs::File::create(dir.join("session.lock")))
            .ok()
            .filter(|file| file.try_lock().is_ok());
        Self { dir, lock }
    }
}

/// Unsaved text, and the file contents it was typed over.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Draft {
    contents: String,
    saved: String,
}

/// A tab as the frontend describes it.
#[derive(Deserialize)]
pub struct SessionTab {
    id: u32,
    format: Format,
    draft: Option<Draft>,
    conflict: bool,
}

/// A tab as stored on disk.
#[derive(Serialize, Deserialize)]
struct StoredTab {
    path: Option<PathBuf>,
    format: Format,
    draft: Option<Draft>,
    /// Still unresolved from before, though `saved` may match the file by now.
    #[serde(default)]
    conflict: bool,
}

#[derive(Default, Serialize, Deserialize)]
struct Stored {
    /// Index of the tab that was showing.
    active: usize,
    tabs: Vec<StoredTab>,
}

#[derive(Debug, Serialize)]
pub struct RestoredTab {
    id: u32,
    name: Option<String>,
    contents: String,
    saved: String,
    format: Format,
    /// The file is stored in another format, so the tab has something to save even
    /// if the text is the same.
    #[serde(rename = "formatChanged")]
    format_changed: bool,
    /// The file changed or went missing under the unsaved text, so saving would
    /// overwrite something. Nothing should save it unasked.
    conflict: bool,
}

#[derive(Debug, Default, Serialize)]
pub struct Restored {
    tabs: Vec<RestoredTab>,
    active: u32,
    warnings: Vec<String>,
}

/// Rebuilds the tabs, reading saved files afresh. Also returns the file behind each tab.
fn rebuild(stored: Stored) -> (Restored, HashMap<u32, TabFile>) {
    let mut restored = Restored::default();
    let mut paths = HashMap::new();
    for (index, tab) in stored.tabs.into_iter().enumerate() {
        let id = restored.tabs.len() as u32;
        let name = tab.path.as_deref().map(file_name);
        let on_disk = tab.path.as_deref().map(read);
        let known = match &on_disk {
            Some(Ok((_, _, known))) => Some(*known),
            _ => None,
        };
        let (contents, saved, format, format_changed, conflict) = match (tab.draft, on_disk) {
            (None, None) => (String::new(), String::new(), tab.format, false, false),
            (None, Some(Ok((contents, format, _)))) => (contents.clone(), contents, format, false, false),
            (None, Some(Err(e))) => {
                let name = name.unwrap_or_default();
                restored.warnings.push(format!("Could not reopen {name}: {e}"));
                continue;
            }
            (Some(draft), on_disk) => {
                let changed = match &on_disk {
                    Some(Ok((contents, ..))) => tab.conflict || *contents != draft.saved,
                    Some(Err(_)) => true,
                    None => false,
                };
                if let (true, Some(name)) = (changed, &name) {
                    restored.warnings.push(format!(
                        "{name} changed or went missing on disk. Your unsaved text is kept; \
                         you will be asked before saving overwrites the file."
                    ));
                }
                // Line endings mean nothing in a word processor document.
                let is_text = tab.path.as_deref().is_none_or(|p| office::kind(p).is_none());
                let format_changed = match &on_disk {
                    Some(Ok((_, format, _))) => is_text && *format != tab.format,
                    // Nothing to compare with, but a draft means there was something to save.
                    Some(Err(_)) => true,
                    None => false,
                };
                // Compare with what is on disk now, so the tab shows as unsaved only if it is.
                let saved = match on_disk {
                    Some(Ok((contents, ..))) => contents,
                    _ => draft.saved,
                };
                (
                    draft.contents,
                    saved,
                    tab.format,
                    format_changed,
                    changed && name.is_some(),
                )
            }
        };
        if index == stored.active {
            restored.active = id;
        }
        if let Some(path) = tab.path {
            // Not based on what is there now, so saving has to ask.
            let known = known.filter(|_| !conflict);
            paths.insert(id, TabFile { path, known });
        }
        restored.tabs.push(RestoredTab {
            id,
            name,
            contents,
            saved,
            format,
            format_changed,
            conflict,
        });
    }
    (restored, paths)
}

/// An unreadable session is set aside rather than overwritten, as it may hold unsaved text.
fn load(dir: &Path) -> (Stored, Option<String>) {
    let path = dir.join(SESSION);
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (Stored::default(), None),
        Err(e) => return set_aside(dir, e.to_string()),
    };
    match serde_json::from_slice(&bytes) {
        Ok(stored) => (stored, None),
        Err(e) => set_aside(dir, e.to_string()),
    }
}

fn set_aside(dir: &Path, reason: String) -> (Stored, Option<String>) {
    let backup = dir.join(BACKUP);
    let kept = match fs::rename(dir.join(SESSION), &backup) {
        Ok(()) => format!(" It was kept as {}.", backup.display()),
        Err(_) => String::new(),
    };
    let warning = format!("Could not restore your tabs: {reason}.{kept}");
    (Stored::default(), Some(warning))
}

/// Called once at startup, and again if the webview reloads.
#[tauri::command]
pub fn restore_session(files: State<'_, OpenFiles>, store: State<'_, SessionStore>) -> Restored {
    if store.lock.is_none() {
        files.replace(HashMap::new());
        return Restored::default();
    }
    let (stored, warning) = load(&store.dir);
    let (mut restored, paths) = rebuild(stored);
    restored.warnings.extend(warning);
    files.replace(paths);
    restored
}

/// Fails if this copy of the app does not own the session, so closing asks to save instead.
#[tauri::command]
pub async fn save_session(
    files: State<'_, OpenFiles>,
    store: State<'_, SessionStore>,
    tabs: Vec<SessionTab>,
    active: u32,
) -> Result<(), String> {
    if store.lock.is_none() {
        return Err("another copy of CozyNotepad is keeping the tabs".into());
    }
    let stored = Stored {
        active: tabs.iter().position(|t| t.id == active).unwrap_or(0),
        tabs: tabs
            .into_iter()
            .map(|t| StoredTab {
                path: files.get(t.id),
                format: t.format,
                draft: t.draft,
                conflict: t.conflict,
            })
            .collect(),
    };
    let bytes = serde_json::to_vec(&stored).map_err(|e| e.to_string())?;
    write(&store.dir.join(SESSION), &bytes).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    const PLAIN: &str = r#"{"bom":false,"crlf":false}"#;

    fn tab(path: Option<&Path>, draft: Option<(&str, &str)>) -> StoredTab {
        StoredTab {
            path: path.map(Path::to_owned),
            format: serde_json::from_str(PLAIN).unwrap(),
            draft: draft.map(|(contents, saved)| Draft {
                contents: contents.into(),
                saved: saved.into(),
            }),
            conflict: false,
        }
    }

    #[test]
    fn restores_files_and_unsaved_text() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "on disk").unwrap();
        let (restored, paths) = rebuild(Stored {
            active: 1,
            tabs: vec![tab(Some(&path), None), tab(None, Some(("scratch", "")))],
        });
        assert_eq!(restored.active, 1);
        assert_eq!(restored.tabs[0].contents, "on disk");
        assert_eq!(restored.tabs[0].name.as_deref(), Some("note.txt"));
        assert_eq!(restored.tabs[1].contents, "scratch");
        assert_eq!(restored.tabs[1].saved, "");
        assert_eq!(paths.len(), 1);
        assert!(paths[&0].path == path && paths[&0].known.is_some());
        assert!(restored.warnings.is_empty());
        assert!(!restored.tabs[0].conflict && !restored.tabs[1].conflict);
    }

    #[test]
    fn keeps_unsaved_text_and_warns_when_the_file_changed() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "changed elsewhere").unwrap();
        let (restored, paths) = rebuild(Stored {
            active: 0,
            tabs: vec![tab(Some(&path), Some(("mine", "original")))],
        });
        assert_eq!(paths[&0].known, None);
        assert_eq!(restored.tabs[0].contents, "mine");
        assert_eq!(restored.tabs[0].saved, "changed elsewhere");
        assert_eq!(restored.warnings.len(), 1);
        assert!(restored.tabs[0].conflict);
    }

    #[test]
    fn keeps_a_conflict_over_a_second_restart() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "changed elsewhere").unwrap();
        // The first restart made `saved` what is on disk, so only the flag tells.
        let mut stored = tab(Some(&path), Some(("mine", "changed elsewhere")));
        stored.conflict = true;
        let (restored, paths) = rebuild(Stored { active: 0, tabs: vec![stored] });
        assert!(restored.tabs[0].conflict);
        assert_eq!(paths[&0].known, None);
    }

    #[test]
    fn reads_sessions_from_before_conflicts_were_kept() {
        let old = format!(r#"{{"active":0,"tabs":[{{"path":null,"format":{PLAIN},"draft":null}}]}}"#);
        let stored: Stored = serde_json::from_str(&old).unwrap();
        assert!(!stored.tabs[0].conflict);
    }

    #[test]
    fn keeps_an_unsaved_line_ending_change() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "one\r\ntwo").unwrap();
        // Only the line ending was changed (to LF), so the text equals the file's.
        let (restored, _) = rebuild(Stored {
            active: 0,
            tabs: vec![
                tab(Some(&path), Some(("one\ntwo", "one\ntwo"))),
                tab(Some(&path), None),
            ],
        });
        assert!(restored.tabs[0].format_changed);
        assert!(!restored.tabs[0].conflict && restored.warnings.is_empty());
        assert!(!restored.tabs[1].format_changed);
    }

    #[test]
    fn drops_missing_files_unless_they_have_unsaved_text() {
        let dir = tempfile::tempdir().unwrap();
        let gone = dir.path().join("gone.txt");
        let (restored, paths) = rebuild(Stored {
            active: 1,
            tabs: vec![tab(Some(&gone), None), tab(Some(&gone), Some(("mine", "old")))],
        });
        assert_eq!(restored.tabs.len(), 1);
        assert_eq!((restored.active, restored.tabs[0].id), (0, 0));
        assert_eq!(restored.tabs[0].contents, "mine");
        assert!(paths.contains_key(&0));
        assert_eq!(restored.warnings.len(), 2);
    }

    #[test]
    fn sets_a_damaged_session_aside() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(SESSION), "not json").unwrap();
        let (stored, warning) = load(dir.path());
        assert!(stored.tabs.is_empty() && warning.is_some());
        assert_eq!(fs::read(dir.path().join(BACKUP)).unwrap(), b"not json");
    }

    #[test]
    fn lets_only_one_copy_own_the_session() {
        let dir = tempfile::tempdir().unwrap();
        let first = SessionStore::new(dir.path().to_owned());
        let second = SessionStore::new(dir.path().to_owned());
        assert!(first.lock.is_some() && second.lock.is_none());
    }
}
