//! File access. The webview never supplies a path: paths only come from native
//! dialogs and are remembered here, so page content cannot reach other files.

use std::{
    collections::{HashMap, VecDeque},
    fs,
    hash::{DefaultHasher, Hash, Hasher},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};

use serde::{Deserialize, Serialize};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::{
    DialogExt, FileDialogBuilder, FilePath, MessageDialogButtons, MessageDialogKind,
};

use crate::{office, recent::RecentFiles};

const MAX_BYTES: u64 = 10 * 1024 * 1024;
const BOM: &str = "\u{feff}";

/// The types the app offers itself for. Any other UTF-8 text opens too. The
/// installers list the same ones, which a test checks.
const TEXT_TYPES: &[&str] = &[
    "txt", "text", "md", "markdown", "log", "csv", "tsv", "json", "xml", "yaml", "yml", "toml",
    "ini", "cfg", "conf",
];
const DOCUMENT_TYPES: &[&str] = &["odt", "docx"];

/// What a file's bytes were, to notice that another program changed it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub(crate) struct Fingerprint(usize, u64);

impl Fingerprint {
    fn of(bytes: &[u8]) -> Self {
        let mut hasher = DefaultHasher::new();
        bytes.hash(&mut hasher);
        Self(bytes.len(), hasher.finish())
    }
}

#[derive(Debug, Clone, PartialEq)]
pub(crate) struct TabFile {
    pub(crate) path: PathBuf,
    /// The file as last read or saved by its tab. `None` if the tab's text is not
    /// based on what is there, so that overwriting it always needs a yes.
    pub(crate) known: Option<Fingerprint>,
}

/// The file behind each tab, keyed by the tab id the frontend chose. Tabs that
/// have never been opened from or saved to disk have no entry.
#[derive(Default)]
pub struct OpenFiles {
    open: Mutex<HashMap<u32, TabFile>>,
    /// Files of recently closed tabs, so that "reopen closed tab" can reattach them.
    closed: Mutex<VecDeque<(u32, TabFile)>>,
}

/// How many closed tabs' files are remembered.
const CLOSED_LIMIT: usize = 50;

impl OpenFiles {
    pub(crate) fn get(&self, id: u32) -> Option<PathBuf> {
        self.open.lock().unwrap().get(&id).map(|f| f.path.clone())
    }

    fn set(&self, id: u32, path: PathBuf, known: Option<Fingerprint>) {
        self.open.lock().unwrap().insert(id, TabFile { path, known });
    }

    /// True if saving `bytes` in this tab would destroy something its text is not
    /// based on. A missing file has nothing to lose.
    fn would_overwrite(&self, id: u32, bytes: &[u8]) -> bool {
        let Some(TabFile { path, known }) = self.open.lock().unwrap().get(&id).cloned() else {
            return false;
        };
        match read_bytes(&path) {
            Ok(there) => {
                let there = Fingerprint::of(&there);
                known != Some(there) && there != Fingerprint::of(bytes)
            }
            Err(e) => e.kind() != std::io::ErrorKind::NotFound,
        }
    }

    pub(crate) fn replace(&self, files: HashMap<u32, TabFile>) {
        *self.open.lock().unwrap() = files;
        self.closed.lock().unwrap().clear();
    }

    /// Forgets a tab's file, keeping it for `reopen`.
    fn close(&self, id: u32) {
        let Some(file) = self.open.lock().unwrap().remove(&id) else {
            return;
        };
        let mut closed = self.closed.lock().unwrap();
        closed.push_back((id, file));
        if closed.len() > CLOSED_LIMIT {
            closed.pop_front();
        }
    }

    /// Gives the file of the closed tab `old` to the tab `new`. False if it is
    /// not remembered or its file is open in another tab by now.
    fn reopen(&self, old: u32, new: u32) -> bool {
        let file = {
            let mut closed = self.closed.lock().unwrap();
            let Some(index) = closed.iter().position(|(id, _)| *id == old) else {
                return false;
            };
            closed.remove(index).unwrap().1
        };
        if self.tab_for(&file.path).is_some() {
            return false;
        }
        self.open.lock().unwrap().insert(new, file);
        true
    }

    /// The tab that already holds this file, however the path is spelled.
    fn tab_for(&self, path: &Path) -> Option<u32> {
        let resolve = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_owned());
        let target = resolve(path);
        let files = self.open.lock().unwrap();
        files
            .iter()
            .find(|(_, open)| resolve(&open.path) == target)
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

/// Reads no more than it takes to see that a file is too large.
fn read_bytes(path: &Path) -> std::io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    fs::File::open(path)?.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    Ok(bytes)
}

pub(crate) fn read(path: &Path) -> Result<(String, Format, Fingerprint), String> {
    let bytes = read_bytes(path).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("the file is larger than 10 MB".into());
    }
    let known = Fingerprint::of(&bytes);
    let (contents, format) = match office::kind(path) {
        Some(kind) => {
            let contents = office::read(&bytes, kind)?;
            if contents.len() as u64 > MAX_BYTES {
                return Err("the text is larger than 10 MB".into());
            }
            // Only matters if it is saved as plain text later: as for a new document.
            (contents, Format { bom: false, crlf: true })
        }
        None => decode(bytes)?,
    };
    Ok((contents, format, known))
}

/// Writes one of the app's own files. A new one is readable only by the user, as
/// the session holds unsaved text.
pub(crate) fn write(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    write_with(&tempfile::Builder::new(), path, bytes)
}

/// Writes a user's document. A new one gets the permissions any program would give it.
fn write_document(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut builder = tempfile::Builder::new();
    // Temporary files are private unless told otherwise. The umask still applies.
    #[cfg(unix)]
    builder.permissions(std::os::unix::fs::PermissionsExt::from_mode(0o666));
    write_with(&builder, path, bytes)
}

/// Writes to a temporary file first, so a failed save leaves the original intact.
fn write_with(builder: &tempfile::Builder, path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    // Resolve links so the target is updated rather than the link replaced.
    let path = fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());
    let dir = path.parent().unwrap_or(Path::new("."));
    let existing = fs::metadata(&path).ok();
    if existing.as_ref().is_some_and(|m| m.permissions().readonly()) {
        return Err(std::io::Error::other("the file is read-only"));
    }

    let mut temp = builder.tempfile_in(dir)?;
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
    window.dialog().file().set_parent(window)
}

/// The bytes to store in `path`, whose extension decides what kind of file it is.
fn encode_for(path: &Path, contents: &str, format: Format) -> Result<Vec<u8>, String> {
    match office::kind(path) {
        Some(kind) => office::write(contents, kind),
        None => Ok(encode(contents, format)),
    }
}

/// True if the file there now has formatting that saving plain paragraphs would remove.
fn would_lose_formatting(path: &Path) -> bool {
    office::kind(path).is_some_and(|kind| {
        read_bytes(path).is_ok_and(|bytes| office::has_formatting(&bytes, kind))
    })
}

fn local_path(picked: FilePath) -> Result<PathBuf, String> {
    picked.into_path().map_err(|e| e.to_string())
}

// These commands are async so the blocking dialogs stay off the main thread.

#[tauri::command]
pub async fn open_document(
    window: WebviewWindow,
    files: State<'_, OpenFiles>,
    recent: State<'_, RecentFiles>,
    id: u32,
    discard: Option<u32>,
) -> Result<Option<OpenedFile>, String> {
    let supported = [TEXT_TYPES, DOCUMENT_TYPES].concat();
    let Some(picked) = dialog(&window)
        .add_filter("Supported files", &supported)
        .add_filter("All files", &["*"])
        .blocking_pick_file() else {
        return Ok(None);
    };
    load_into(&files, &recent, id, local_path(picked)?, discard).map(Some)
}

/// Reads a file into the tab `id`, or reports the tab that already holds it. The
/// user gave up the changes in the tab `discard`, so that one hands its file over.
pub(crate) fn load_into(
    files: &OpenFiles,
    recent: &RecentFiles,
    id: u32,
    path: PathBuf,
    discard: Option<u32>,
) -> Result<OpenedFile, String> {
    let name = file_name(&path);
    let (contents, format, known) = read(&path).map_err(|e| format!("Could not open {name}: {e}"))?;
    recent.add(&path);
    let holder = files.tab_for(&path);
    let id = match holder {
        Some(other) if holder != discard => other,
        _ => {
            if let Some(old) = holder {
                files.open.lock().unwrap().remove(&old);
            }
            files.set(id, path, Some(known));
            id
        }
    };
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
    recent: State<'_, RecentFiles>,
    pending: State<'_, PendingFiles>,
    id: u32,
) -> Result<Option<OpenedFile>, String> {
    pending
        .next()
        .map(|path| load_into(&files, &recent, id, path, None))
        .transpose()
}

/// How a save ended, if it did not fail.
#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum SaveOutcome {
    Saved { name: String },
    /// The dialog was cancelled.
    Cancelled,
    /// Another program changed the file, and it was left as it is.
    Changed { name: String },
    /// The file has formatting that saving would remove, and it was left as it is.
    Formatted { name: String },
}

/// With `ask`, the user may choose to overwrite a file that another program changed or
/// that has formatting. Without, such a file is left alone.
#[tauri::command]
pub async fn save_document(
    window: WebviewWindow,
    files: State<'_, OpenFiles>,
    recent: State<'_, RecentFiles>,
    id: u32,
    contents: String,
    format: Format,
    save_as: bool,
    ask: bool,
) -> Result<SaveOutcome, String> {
    let path = match files.get(id) {
        Some(path) if !save_as => {
            let name = file_name(&path);
            let bytes = encode_for(&path, &contents, format)
                .map_err(|e| format!("Could not save {name}: {e}"))?;
            if files.would_overwrite(id, &bytes) {
                if !ask || !confirm_overwrite(&window, &name) {
                    return Ok(SaveOutcome::Changed { name });
                }
            }
            if would_lose_formatting(&path) && (!ask || !confirm_plain(&window, &name)) {
                return Ok(SaveOutcome::Formatted { name });
            }
            path
        }
        existing => {
            let suggested = existing.as_deref().map(file_name);
            let picked = dialog(&window)
                .add_filter("Text files", TEXT_TYPES)
                .add_filter("OpenDocument text", &["odt"])
                .add_filter("Word document", &["docx"])
                .add_filter("All files", &["*"])
                .set_file_name(suggested.as_deref().unwrap_or("Untitled.txt"))
                .blocking_save_file();
            match picked {
                Some(picked) => local_path(picked)?,
                None => return Ok(SaveOutcome::Cancelled),
            }
        }
    };
    let name = file_name(&path);
    // Two tabs on one file would silently overwrite each other's changes.
    if files.tab_for(&path).is_some_and(|other| other != id) {
        return Err(format!("Could not save {name}: it is open in another tab"));
    }
    let bytes = encode_for(&path, &contents, format)
        .map_err(|e| format!("Could not save {name}: {e}"))?;
    write_document(&path, &bytes).map_err(|e| format!("Could not save {name}: {e}"))?;
    recent.add(&path);
    files.set(id, path, Some(Fingerprint::of(&bytes)));
    Ok(SaveOutcome::Saved { name })
}

fn confirm_plain(window: &WebviewWindow, name: &str) -> bool {
    window
        .dialog()
        .message(format!(
            "{name} may have formatting, pictures or other content that CozyNotepad cannot keep.\n\n\
             Saving here replaces it with plain text. To keep the original, cancel and use Save as."
        ))
        .title("Formatting will be lost")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Save as plain text".into(), "Cancel".into()))
        .parent(window)
        .blocking_show()
}

fn confirm_overwrite(window: &WebviewWindow, name: &str) -> bool {
    window
        .dialog()
        .message(format!(
            "{name} was changed by another program since you opened or saved it here.\n\n\
             Overwriting it loses those changes. To keep both, cancel and use Save as."
        ))
        .title("File changed on disk")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom("Overwrite".into(), "Cancel".into()))
        .parent(window)
        .blocking_show()
}

#[tauri::command]
pub fn close_document(files: State<'_, OpenFiles>, id: u32) {
    files.close(id);
}

/// Reattaches the file of a closed tab to the new tab `new`. Resolves to false if
/// the tab has to come back without a file.
#[tauri::command]
pub fn reopen_document(files: State<'_, OpenFiles>, old: u32, new: u32) -> bool {
    files.reopen(old, new)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_bom_and_crlf() {
        let bytes = b"\xef\xbb\xbfone\r\ntwo\r\n".to_vec();
        let (contents, format) = decode(bytes.clone()).unwrap();
        assert_eq!(contents, "one\ntwo\n");
        assert_eq!(format, Format { bom: true, crlf: true });
        assert_eq!(encode(&contents, format), bytes);
    }

    #[test]
    fn round_trips_plain_lf() {
        let bytes = b"one\ntwo".to_vec();
        let (contents, format) = decode(bytes.clone()).unwrap();
        assert_eq!(format, Format { bom: false, crlf: false });
        assert_eq!(encode(&contents, format), bytes);
    }

    #[test]
    fn finds_the_tab_holding_a_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("note.txt");
        fs::write(&path, "x").unwrap();
        let files = OpenFiles::default();
        files.set(3, path, None);
        assert_eq!(files.tab_for(&dir.path().join(".").join("note.txt")), Some(3));
        assert_eq!(files.tab_for(&dir.path().join("other.txt")), None);
    }

    #[test]
    fn reopens_a_closed_tabs_file_once() {
        let files = OpenFiles::default();
        files.set(1, PathBuf::from("a.txt"), None);
        files.close(1);
        assert_eq!(files.get(1), None);
        assert!(files.reopen(1, 5));
        assert_eq!(files.get(5), Some(PathBuf::from("a.txt")));
        assert!(!files.reopen(1, 6));
    }

    #[test]
    fn does_not_reopen_a_file_that_is_open_again() {
        let files = OpenFiles::default();
        files.set(1, PathBuf::from("a.txt"), None);
        files.close(1);
        files.set(2, PathBuf::from("a.txt"), None);
        assert!(!files.reopen(1, 3));
        assert_eq!(files.get(3), None);
    }

    #[test]
    fn notices_that_another_program_changed_a_file() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        let path = dir.path().join("note.txt");
        fs::write(&path, "original").unwrap();
        let files = OpenFiles::default();
        load_into(&files, &recent, 1, path.clone(), None).unwrap();
        assert!(!files.would_overwrite(1, b"mine"));

        fs::write(&path, "theirs").unwrap();
        assert!(files.would_overwrite(1, b"mine"));
        // Nothing is lost if both made the same change.
        assert!(!files.would_overwrite(1, b"theirs"));
        // Closing and reopening the tab does not forget it.
        files.close(1);
        assert!(files.reopen(1, 2));
        assert!(files.would_overwrite(2, b"mine"));

        fs::remove_file(&path).unwrap();
        assert!(!files.would_overwrite(2, b"mine"));
    }

    #[test]
    fn reads_a_file_again_only_for_a_tab_whose_changes_were_discarded() {
        let dir = tempfile::tempdir().unwrap();
        let recent = RecentFiles::new(dir.path().to_owned());
        let path = dir.path().join("note.txt");
        fs::write(&path, "x").unwrap();
        let files = OpenFiles::default();
        let open = |id, discard| load_into(&files, &recent, id, path.clone(), discard).unwrap().id;
        assert_eq!(open(1, None), 1);
        assert_eq!(open(2, None), 1);
        assert_eq!(open(3, Some(9)), 1);
        assert_eq!(open(4, Some(1)), 4);
        assert_eq!((files.get(1), files.get(4)), (None, Some(path.clone())));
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

    #[cfg(unix)]
    #[test]
    fn gives_new_documents_normal_permissions_and_keeps_existing_ones() {
        use std::os::unix::fs::PermissionsExt;
        let dir = tempfile::tempdir().unwrap();
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        // What the umask of this run gives any new file.
        let plain = dir.path().join("plain.txt");
        fs::write(&plain, "x").unwrap();
        let path = dir.path().join("note.txt");
        write_document(&path, b"first").unwrap();
        assert_eq!(mode(&path), mode(&plain));
        fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();
        write_document(&path, b"second").unwrap();
        assert_eq!(mode(&path), 0o640);
        let private = dir.path().join("session.json");
        write(&private, b"x").unwrap();
        assert_eq!(mode(&private), 0o600);
    }

    #[test]
    fn stores_a_file_as_its_extension_says() {
        let dir = tempfile::tempdir().unwrap();
        let format = Format { bom: false, crlf: true };
        for name in ["note.odt", "note.docx", "note.txt"] {
            let path = dir.path().join(name);
            let bytes = encode_for(&path, "one\ntwo", format).unwrap();
            assert_eq!(bytes.starts_with(b"PK"), name != "note.txt");
            fs::write(&path, bytes).unwrap();
            assert_eq!(read(&path).unwrap().0, "one\ntwo");
            assert!(!would_lose_formatting(&path));
        }
    }

    /// Each system is told about the supported types in its own way.
    #[test]
    fn installers_register_every_supported_type() {
        for ext in [TEXT_TYPES, DOCUMENT_TYPES].concat() {
            let count = |text: &str, line: &str| text.matches(line).count();
            for config in [include_str!("../tauri.linux.conf.json"), include_str!("../tauri.macos.conf.json")] {
                assert_eq!(count(config, &format!("\"{ext}\"")), 1, "{ext}");
            }
            let nsis = include_str!("../windows/hooks.nsh");
            assert_eq!(count(nsis, &format!("${{ACTION}} \"{ext}\"")), 1, "{ext}");
            let wix = include_str!("../windows/file-types.wxs");
            assert_eq!(count(wix, &format!("\\.{ext}\\OpenWithProgids\"")), 1, "{ext}");
        }
    }

    #[test]
    fn refuses_oversized_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("big.txt");
        fs::write(&path, vec![b'a'; MAX_BYTES as usize + 1]).unwrap();
        assert!(read(&path).is_err());
    }
}
