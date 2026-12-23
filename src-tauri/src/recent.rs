//! The files opened or saved most recently, for the Recent menu. Like every other
//! path, they stay in Rust: the page only gets names, and asks for an entry by key.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::Serialize;
use tauri::State;

use crate::document::{file_name, load_into, write, OpenFiles, OpenedFile};

const FILE: &str = "recent.json";

/// How many files are remembered.
const LIMIT: usize = 10;

struct Entry {
    /// Names the entry for as long as the app runs, so a menu that went stale
    /// cannot open a different file than the one it showed.
    key: u32,
    path: PathBuf,
}

#[derive(Default)]
struct List {
    entries: Vec<Entry>,
    next_key: u32,
}

pub struct RecentFiles {
    /// Where the list is kept.
    file: PathBuf,
    list: Mutex<List>,
}

/// What the menu shows. The folder only tells apart files of the same name.
#[derive(Debug, Serialize)]
pub struct RecentItem {
    key: u32,
    name: String,
    folder: String,
}

fn same_file(a: &Path, b: &Path) -> bool {
    let resolve = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_owned());
    a == b || resolve(a) == resolve(b)
}

impl RecentFiles {
    pub fn new(dir: PathBuf) -> Self {
        let file = dir.join(FILE);
        let paths: Vec<PathBuf> = fs::read(&file)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        let mut list = List::default();
        for path in paths.into_iter().take(LIMIT) {
            list.push_back(path);
        }
        Self {
            file,
            list: Mutex::new(list),
        }
    }

    /// Puts a file first, adding it if it is new.
    pub(crate) fn add(&self, path: &Path) {
        let mut list = self.list.lock().unwrap();
        if list.entries.first().is_some_and(|e| same_file(&e.path, path)) {
            return;
        }
        list.entries.retain(|e| !same_file(&e.path, path));
        let key = list.take_key();
        list.entries.insert(0, Entry { key, path: path.to_owned() });
        list.entries.truncate(LIMIT);
        self.persist(&list);
    }

    fn get(&self, key: u32) -> Option<PathBuf> {
        let list = self.list.lock().unwrap();
        list.entries.iter().find(|e| e.key == key).map(|e| e.path.clone())
    }

    fn remove(&self, key: u32) {
        let mut list = self.list.lock().unwrap();
        list.entries.retain(|e| e.key != key);
        self.persist(&list);
    }

    fn clear(&self) {
        let mut list = self.list.lock().unwrap();
        list.entries.clear();
        self.persist(&list);
    }

    fn items(&self) -> Vec<RecentItem> {
        let list = self.list.lock().unwrap();
        list.entries
            .iter()
            .map(|e| RecentItem {
                key: e.key,
                name: file_name(&e.path),
                folder: e
                    .path
                    .parent()
                    .and_then(Path::file_name)
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
            })
            .collect()
    }

    /// Best effort: a list that cannot be written is only forgotten at the next run.
    fn persist(&self, list: &List) {
        let paths: Vec<&PathBuf> = list.entries.iter().map(|e| &e.path).collect();
        if let Ok(bytes) = serde_json::to_vec(&paths) {
            let _ = write(&self.file, &bytes);
        }
    }
}

impl List {
    fn take_key(&mut self) -> u32 {
        self.next_key += 1;
        self.next_key
    }

    fn push_back(&mut self, path: PathBuf) {
        let key = self.take_key();
        self.entries.push(Entry { key, path });
    }
}

#[tauri::command]
pub fn list_recent_files(recent: State<'_, RecentFiles>) -> Vec<RecentItem> {
    recent.items()
}

/// Opens an entry of the list into the tab `id`. A file that is gone leaves the list.
#[tauri::command]
pub async fn open_recent_document(
    files: State<'_, OpenFiles>,
    recent: State<'_, RecentFiles>,
    id: u32,
    key: u32,
    discard: Option<u32>,
) -> Result<OpenedFile, String> {
    let path = recent
        .get(key)
        .ok_or("That file is no longer in the recent list")?;
    let opened = load_into(&files, &recent, id, path.clone(), discard);
    if opened.is_err() && !path.exists() {
        recent.remove(key);
    }
    opened
}

#[tauri::command]
pub fn clear_recent_files(recent: State<'_, RecentFiles>) {
    recent.clear();
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(recent: &RecentFiles) -> Vec<String> {
        recent.items().into_iter().map(|i| i.name).collect()
    }

    #[test]
    fn lists_the_latest_first_without_repeats() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        for name in ["a.txt", "b.txt", "c.txt", "a.txt"] {
            recent.add(&dir.path().join(name));
        }
        assert_eq!(names(&recent), ["a.txt", "c.txt", "b.txt"]);
    }

    #[test]
    fn treats_two_spellings_of_a_path_as_one_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "x").unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        recent.add(&path);
        recent.add(&dir.path().join(".").join("note.txt"));
        assert_eq!(recent.items().len(), 1);
    }

    #[test]
    fn keeps_only_the_latest_few() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        for i in 0..LIMIT + 5 {
            recent.add(&dir.path().join(format!("{i}.txt")));
        }
        let names = names(&recent);
        assert_eq!(names.len(), LIMIT);
        assert_eq!(names[0], format!("{}.txt", LIMIT + 4));
    }

    #[test]
    fn remembers_the_list_between_runs() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        recent.add(&dir.path().join("a.txt"));
        recent.add(&dir.path().join("b.txt"));
        let again = RecentFiles::new(dir.path().to_owned());
        assert_eq!(names(&again), ["b.txt", "a.txt"]);
    }

    #[test]
    fn keys_still_name_the_same_file_after_the_list_changes() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        recent.add(&dir.path().join("a.txt"));
        let key = recent.items()[0].key;
        recent.add(&dir.path().join("b.txt"));
        assert_eq!(recent.get(key), Some(dir.path().join("a.txt")));
        recent.remove(key);
        assert_eq!(recent.get(key), None);
    }

    #[test]
    fn clears_the_list_for_good() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        recent.add(&dir.path().join("a.txt"));
        recent.clear();
        assert!(recent.items().is_empty());
        assert!(RecentFiles::new(dir.path().to_owned()).items().is_empty());
    }

    #[test]
    fn names_the_folder_for_files_of_the_same_name() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        recent.add(&dir.path().join("work").join("todo.txt"));
        let item = &recent.items()[0];
        assert_eq!((item.name.as_str(), item.folder.as_str()), ("todo.txt", "work"));
    }
}
