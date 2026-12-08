//! File access. The webview never supplies a path: paths only come from native
//! dialogs and are remembered here, so page content cannot reach other files.

use std::{
    collections::{HashMap, VecDeque},
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder, FilePath};

const MAX_BYTES: u64 = 10 * 1024 * 1024;
const BOM: &str = "\u{feff}";

/// The file behind each tab, keyed by the tab id the frontend chose. Tabs that
/// have never been opened from or saved to disk have no entry.
#[derive(Default)]
pub struct OpenFiles(Mutex<HashMap<u32, PathBuf>>);

impl OpenFiles {
    pub(crate) fn get(&self, id: u32) -> Option<PathBuf> {
        self.0.lock().unwrap().get(&id).cloned()
    }

    fn set(&self, id: u32, path: PathBuf) {
        self.0.lock().unwrap().insert(id, path);
    }

    pub(crate) fn replace(&self, files: HashMap<u32, PathBuf>) {
        *self.0.lock().unwrap() = files;
    }

    /// The tab that already holds this file, however the path is spelled.
    fn tab_for(&self, path: &Path) -> Option<u32> {
        let resolve = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_owned());
        let target = resolve(path);
        let files = self.0.lock().unwrap();
        files
            .iter()
            .find(|(_, open)| resolve(open) == target)
            .map(|(id, _)| *id)
    }
}

/// Files dropped on the window or named on the command line, waiting to be opened.
#[derive(Default)]
pub struct PendingFiles(Mutex<VecDeque<PathBuf>>);

impl PendingFiles {
    pub(crate) fn add(&self, paths: impl IntoIterator<Item = PathBuf>) {
        // Absolute, so the session still finds them when started from another folder.
        let absolute = paths
            .into_iter()
            .map(|p| std::path::absolute(&p).unwrap_or(p));
        self.0.lock().unwrap().extend(absolute);
    }

    fn next(&self) -> Option<PathBuf> {
        self.0.lock().unwrap().pop_front()
    }
}

/// How the text is stored on disk. In memory it always uses `\n` and no BOM.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Format {
    bom: bool,
    crlf: bool,
}

#[derive(Serialize)]
pub struct OpenedFile {
    /// The tab holding the file: the one asked for, unless it was already open.
    id: u32,
    name: String,
    contents: String,
    format: Format,
}

fn decode(bytes: Vec<u8>) -> Result<(String, Format), String> {
    let text = String::from_utf8(bytes).map_err(|_| "the file is not UTF-8 text")?;
    if text.contains('\0') {
        return Err("the file looks binary".into());
    }
    let bom = text.starts_with(BOM);
    let text = text.strip_prefix(BOM).unwrap_or(&text);
    let crlf = text.contains("\r\n");
    // A textarea treats a lone `\r` as a line break too, so match it here.
    let contents = text.replace("\r\n", "\n").replace('\r', "\n");
    Ok((contents, Format { bom, crlf }))
}

fn encode(contents: &str, format: Format) -> Vec<u8> {
    let body = if format.crlf {
        contents.replace('\n', "\r\n")
    } else {
        contents.to_owned()
    };
    let bom = if format.bom { BOM } else { "" };
    [bom, &body].concat().into_bytes()
}

pub(crate) fn read(path: &Path) -> Result<(String, Format), String> {
    let mut bytes = Vec::new();
    fs::File::open(path)
        .and_then(|file| file.take(MAX_BYTES + 1).read_to_end(&mut bytes))
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("the file is larger than 10 MB".into());
    }
    decode(bytes)
}

/// Writes to a temporary file first, so a failed save leaves the original intact.
pub(crate) fn write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    // Resolve links so the target is updated rather than the link replaced.
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());
    let dir = path.parent().unwrap_or(Path::new("."));
    let existing = fs::metadata(&path).ok();
    if existing
        .as_ref()
        .is_some_and(|m| m.permissions().readonly())
    {
        return Err(std::io::Error::other("the file is read-only"));
    }

    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(bytes)?;
    if let Some(metadata) = existing {
        temp.as_file().set_permissions(metadata.permissions())?;
    }
    temp.as_file().sync_all()?;
    temp.persist(&path)?;
    Ok(())
}

pub(crate) fn file_name(path: &Path) -> String {
    path.file_name()
        .unwrap_or(path.as_os_str())
        .to_string_lossy()
        .into_owned()
}

fn dialog(window: &WebviewWindow) -> FileDialogBuilder<tauri::Wry> {
    window
        .dialog()
        .file()
        .set_parent(window)
        .add_filter("Text files", &["txt", "md", "log"])
        .add_filter("All files", &["*"])
}

fn local_path(picked: FilePath) -> Result<PathBuf, String> {
    picked.into_path().map_err(|e| e.to_string())
}

// These commands are async so the blocking dialogs stay off the main thread.

#[tauri::command]
pub async fn open_document(
    window: WebviewWindow,
    files: State<'_, OpenFiles>,
    id: u32,
) -> Result<Option<OpenedFile>, String> {
    let Some(picked) = dialog(&window).blocking_pick_file() else {
        return Ok(None);
    };
    load_into(&files, id, local_path(picked)?).map(Some)
}

/// Reads a file into the tab `id`, or reports the tab that already holds it.
fn load_into(files: &OpenFiles, id: u32, path: PathBuf) -> Result<OpenedFile, String> {
    let name = file_name(&path);
    let (contents, format) = read(&path).map_err(|e| format!("Could not open {name}: {e}"))?;
    let id = files.tab_for(&path).unwrap_or_else(|| {
        files.set(id, path);
        id
    });
    Ok(OpenedFile {
        id,
        name,
        contents,
        format,
    })
}

/// Opens the next waiting file. `None` once there are none left.
#[tauri::command]
pub async fn open_pending_document(
    files: State<'_, OpenFiles>,
    pending: State<'_, PendingFiles>,
    id: u32,
) -> Result<Option<OpenedFile>, String> {
    pending
        .next()
        .map(|path| load_into(&files, id, path))
        .transpose()
}

#[tauri::command]
pub async fn save_document(
    window: WebviewWindow,
    files: State<'_, OpenFiles>,
    id: u32,
    contents: String,
    format: Format,
    save_as: bool,
) -> Result<Option<String>, String> {
    let path = match files.get(id) {
        Some(path) if !save_as => path,
        existing => {
            let suggested = existing.as_deref().map(file_name);
            let picked = dialog(&window)
                .set_file_name(suggested.as_deref().unwrap_or("Untitled.txt"))
                .blocking_save_file();
            match picked {
                Some(picked) => local_path(picked)?,
                None => return Ok(None),
            }
        }
    };
    let name = file_name(&path);
    // Two tabs on one file would silently overwrite each other's changes.
    if files.tab_for(&path).is_some_and(|other| other != id) {
        return Err(format!("Could not save {name}: it is open in another tab"));
    }
    write(&path, &encode(&contents, format)).map_err(|e| format!("Could not save {name}: {e}"))?;
    files.set(id, path);
    Ok(Some(name))
}

#[tauri::command]
pub fn close_document(files: State<'_, OpenFiles>, id: u32) {
    files.0.lock().unwrap().remove(&id);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_bom_and_crlf() {
        let bytes = b"\xef\xbb\xbfone\r\ntwo\r\n".to_vec();
        let (contents, format) = decode(bytes.clone()).unwrap();
        assert_eq!(contents, "one\ntwo\n");
        assert_eq!(
            format,
            Format {
                bom: true,
                crlf: true
            }
        );
        assert_eq!(encode(&contents, format), bytes);
    }

    #[test]
    fn round_trips_plain_lf() {
        let bytes = b"one\ntwo".to_vec();
        let (contents, format) = decode(bytes.clone()).unwrap();
        assert_eq!(
            format,
            Format {
                bom: false,
                crlf: false
            }
        );
        assert_eq!(encode(&contents, format), bytes);
    }

    #[test]
    fn finds_the_tab_holding_a_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "x").unwrap();
        let files = OpenFiles::default();
        files.set(3, path);
        assert_eq!(
            files.tab_for(&dir.path().join(".").join("note.txt")),
            Some(3)
        );
        assert_eq!(files.tab_for(&dir.path().join("other.txt")), None);
    }

    #[test]
    fn hands_out_pending_files_in_order_as_absolute_paths() {
        let pending = PendingFiles::default();
        pending.add([PathBuf::from("a.txt"), PathBuf::from("b.txt")]);
        let first = pending.next().unwrap();
        assert!(first.is_absolute() && first.ends_with("a.txt"));
        assert!(pending.next().unwrap().ends_with("b.txt"));
        assert_eq!(pending.next(), None);
    }

    #[test]
    fn rejects_non_text() {
        assert!(decode(vec![0xff, 0xfe, 0x41]).is_err());
        assert!(decode(b"a\0b".to_vec()).is_err());
    }

    #[test]
    fn writes_new_files_and_replaces_existing_ones() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        write(&path, b"first").unwrap();
        write(&path, b"second").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"second");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn refuses_oversized_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("big.txt");
        fs::write(&path, vec![b'a'; MAX_BYTES as usize + 1]).unwrap();
        assert!(read(&path).is_err());
    }
}
