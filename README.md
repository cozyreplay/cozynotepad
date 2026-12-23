<p align="center">
  <img src="icon/CozyNotepadLogo.png" alt="CozyNotepad logo" width="320" />
</p>

<h1 align="center">CozyNotepad</h1>

A small, warm notepad built with Tauri v2, React 19, TypeScript and Tailwind v4.

It has tabs that come back after a restart, find and replace, light and dark
themes, and an optional Super Cozy Mode.

## Screenshots

![Editor in the dark theme with a document open in a tab](screenshots/Screenshot%202026-12-08%20123400.png)

| Super Cozy Mode, dark | Super Cozy Mode, light |
| :---: | :---: |
| ![Super Cozy Mode in the dark theme with embers, a candle and a sleeping cat](screenshots/Screenshot%202026-12-08%20124343.png) | ![Super Cozy Mode in the light theme](screenshots/Screenshot%202026-12-08%20124354.png) |
| **Find and replace, dark** | **Find and replace, light** |
| ![Find and replace bar in the dark theme](screenshots/Screenshot%202026-12-08%20123432.png) | ![Find and replace bar in the light theme](screenshots/Screenshot%202026-12-08%20124300.png) |
| **Settings** | **Light theme** |
| ![Settings page](screenshots/Screenshot%202026-12-08%20123156.png) | ![Empty document in the light theme](screenshots/Screenshot%202026-12-08%20124321.png) |

## Download

Installers are attached to the
[releases](https://github.com/cozyreplay/cozynotepad/releases): `.exe` or `.msi`
for Windows, `.dmg` for macOS, and `.AppImage`, `.deb` or `.rpm` for Linux.

The installers are not signed by a registered developer, so your system may warn
you. On Windows, choose "More info" and then "Run anyway". On macOS, try to open
the app once, then allow it under System Settings, Privacy & Security.

## Requirements

- [Node.js](https://nodejs.org/) 22.12 or newer (not 23)
- [pnpm](https://pnpm.io/)
- [Rust](https://rustup.rs/) 1.94 or newer
- The [Tauri system dependencies](https://tauri.app/start/prerequisites/) for
  your operating system

CozyNotepad is developed on Windows. Tauri also targets macOS and Linux, but
treat those builds as untested.

## Run

    pnpm install
    pnpm tauri dev      # desktop app with hot reload
    pnpm tauri build    # release build and installer

The installers are written to `src-tauri/target/release/bundle/`.

## Test

    pnpm test           # frontend unit tests
    pnpm build          # type-check and bundle
    cargo test --manifest-path src-tauri/Cargo.toml

## Shortcuts

| Keys         | Action             |
| ------------ | ------------------ |
| Ctrl+N       | New tab            |
| Ctrl+O       | Open in a tab      |
| Ctrl+Shift+O | Recent files menu  |
| Ctrl+S       | Save               |
| Ctrl+Shift+S | Save as            |
| Ctrl+W       | Close tab          |
| Ctrl+T       | Pin window above others |
| Ctrl+Shift+T | Reopen closed tab  |
| Ctrl+P       | Print              |
| F5           | Insert time and date |
| Tab / Shift+Tab | Indent / outdent selected lines |
| Alt+Up / Alt+Down | Move selected lines up / down |
| Ctrl+D / Ctrl+Shift+D | Duplicate the line (or selected lines) |
| Ctrl+Click on a link | Open an http(s) link in the default browser |
| Ctrl+Tab / Ctrl+Shift+Tab | Next / previous tab |
| Ctrl+Z       | Undo               |
| Ctrl+Y / Ctrl+Shift+Z | Redo      |
| Ctrl+= / -   | Larger / smaller   |
| Ctrl+0       | Reset text size    |
| Ctrl+scroll wheel | Larger / smaller |
| Ctrl+,       | Open / close settings |
| Alt+Z        | Toggle word wrap   |
| Ctrl+F       | Find               |
| Ctrl+H       | Replace            |
| F3 / Shift+F3 | Next / previous match |
| Ctrl+G       | Go to line         |
| Esc          | Close search bar   |

## Settings

The Settings button opens a page with the theme, font, text size (10 to 40 px),
word wrap, spell check, status bar, tabs, Super Cozy Mode, Ambient sound, Typewriter scrolling and Auto-save. Changes apply
immediately and are remembered. Esc or Done returns to the text.

Super Cozy Mode (off by default) adds candlelit colors in either theme, a paper
card on a desk, a flickering glow with drifting embers, and a windowsill with a
candle, a warm mug and a sleeping cat. The document font is unchanged. Animation
stops if the system asks for reduced motion.

## Tabs

Each new or opened file gets its own tab, which stays until you close it with its
x button, a middle click or Ctrl+W. Opening a file that is already open switches
to its tab, and an untouched "Untitled" tab is replaced by the file you open.
Every tab keeps its own undo history, caret and scroll position. Closing a tab
asks about unsaved changes.

Ctrl+Shift+T reopens the tab you closed last, repeatedly for the ones before it
(up to 20), with its text, undo history and file, in the place it was. A closed
tab whose file is open in another tab by now comes back as unsaved text. Closed
tabs are forgotten when the app quits.

Drag a tab to reorder it. When there are more tabs than fit, the tab bar scrolls
(with the mouse wheel too) and a menu button at its right lists them all. Right-click
a tab for Close, Close Others, Close to the Right and Reopen Closed Tab; the
last two ask about each unsaved tab, and Cancel stops there.

With tabs turned off in Settings, New and Open replace the current document,
asking about unsaved changes first. Tabs that were already open are not closed:
the tab bar stays until only one is left.

A tab that has not been saved to a file is named after the first line of text in
it, as you type, up to 30 characters; while it is empty it is "Untitled". Once
saved or opened from a file, it shows the file name.

Tabs come back the next time you start the app, including unsaved text, so closing
the window does not ask you to save. Undo history, caret and scroll position are
not restored. Saved files are read again from disk; you are told if one has gone,
or has changed underneath unsaved text.

Starting the app while it is already open brings that window forward, and files
opened from the file manager get a tab in it.

Unsaved text is kept unencrypted in `session.json` in the app's data folder
(`%APPDATA%\io.github.cozyreplay.cozynotepad` on Windows). Should a second copy
run all the same, it does not restore or remember tabs, and asks about unsaved
changes when closed.

## Recent files

The Recent button (or Ctrl+Shift+O) lists the last 10 files you opened or saved,
newest first, with the folder each is in. The arrow keys move through the menu and Esc closes it. Picking one opens it as Open would:
in its own tab, or in place of the current document when tabs are turned off.
A file that has gone is dropped from the list when you try it. "Clear Recent
Files" empties the list. The list is kept in `recent.json` in the app's data
folder.

## Auto-save

Off by default. When on, tabs that have a file are saved as soon as the window
loses focus, and every 10 seconds while there are changes and you have paused
typing. Untitled tabs are never saved this way, as that would need a file dialog.
A tab whose file was changed by another program is skipped, with a message, until
you save it yourself. If a save fails, the
error shows and auto-save tries again later.

## Always on top

The Pin button (or Ctrl+T) keeps the window above other windows, handy for taking
notes next to a browser or video. It is remembered between runs; the button
looks pressed while it is on.

## Ambient sound

Settings has an Ambient sound choice of Off, Rain, Fireplace or Fireplace during a Thunderstorm, with a volume
slider. All are generated as you listen (filtered noise with random drops or
crackles, using the Web Audio API), so the app carries no audio files. It plays
for as long as the app is open, also in the background, and works with or without
Super Cozy Mode. Windows may hold the sound back after startup until you first
click or press a key in the window.

On Linux the sound needs GStreamer's base and good plugins. The AppImage carries
them, so building one needs `patchelf` installed. On Arch-based systems, build it
with `NO_STRIP=true pnpm tauri build --bundles appimage`.

## Updates

CozyNotepad looks for a new version on GitHub shortly after it starts and every six
hours, and shows a popup when there is one. "Update now" downloads it, installs it and
restarts the app with your tabs and unsaved text; "Later" asks again the next time
the app starts. Settings has a "Check for updates" button. Updates are only
installed if they are signed with the project's key.

Clicking the logo at the bottom of Settings five times turns developer mode on or
off, which adds a button that shows an example of the update popup.

## Typewriter scrolling

Off by default. When on, the line with the caret stays in the vertical middle of
the window as you type or move with the keys, and the text gets extra room above
and below so even the first and last lines can reach the middle. Clicking with
the mouse does not move the text. It is switched off for documents over 300,000
characters, where measuring on every keystroke would be too slow.

## Editing

Tab types a tab, or indents every line of a selection that spans lines. Shift+Tab
removes one level (a tab or up to four spaces); on a line with no indentation it
moves focus out of the editor. Enter keeps the indentation of the current line.
The status bar counts the selected characters, and its Trim trailing spaces button
removes the spaces and tabs at the end of every line (one undo step).

## Printing

Print (Ctrl+P) prints the whole current document in the chosen font, black on
white, with long lines wrapped.

## Search

Find and replace match plain text, not regular expressions.

## Open with

The installers offer CozyNotepad for text files (`.txt`, `.text`, `.md`,
`.markdown`, `.log`, `.csv`, `.tsv`, `.json`, `.xml`, `.yaml`, `.yml`, `.toml`,
`.ini`, `.cfg`, `.conf`) and documents (`.odt`, `.docx`). They do not make it the
default for any of them; that is yours to choose:

- **Windows**: right-click a file for "Open with CozyNotepad" (on Windows 11 under
  "Show more options") or "Open with". To make it the default, use "Choose another
  app" there, or Settings, Apps, Default apps.
- **macOS**: right-click a file, Open With. To make it the default, choose Get Info,
  pick CozyNotepad under "Open with" and click Change All.
- **Linux**: "Open with" in your file manager, which also sets the default. The
  `.deb` and `.rpm` packages register it; an AppImage needs a tool such as
  AppImageLauncher to do so.

## Word processor documents

`.odt` and `.docx` files open as plain text, one line per paragraph. Formatting,
pictures, comments and footnotes are not shown, and saving would remove them, so
the app asks first; cancel and use Save as to keep the original. Auto-save leaves
such a file alone until you have saved it once yourself. To make a new document,
use Save as with a name ending in `.odt` or `.docx`. Password-protected documents
and the older `.doc` cannot be opened.

## Files

Besides those documents, only UTF-8 text up to 10 MB is opened. A byte order mark and CRLF line endings
are preserved on save; a file with mixed line endings is saved as CRLF if it
contains any CRLF. Click LF or CRLF in the status bar to save the file with the
other ending; the tab then counts as having unsaved changes.

Files can also be dropped on the window, or passed on the command line (which is
what "Open with" does). Each opens in a tab. Unsaved text is never replaced this
way, so with tabs turned off a file dropped onto unsaved text gets its own tab.

If another program changed a file since you opened or saved it here, saving asks
before overwriting it. Cancel and use Save as to keep both versions.

With tabs turned off, choosing "Don't save" and then opening the same file again
brings back what is on disk.

## Releasing

Set the new version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and
`package.json`, run `cargo check --manifest-path src-tauri/Cargo.toml` to update
the lock file, commit, then push a matching tag:

    git tag v0.1.1
    git push origin v0.1.1

GitHub Actions builds the installers for all three systems and attaches them to a
draft release, which you review and publish. The app's updater finds the version once
it is published, through the `latest.json` attached to it.

The update files are signed with the key in the repository secret
`TAURI_SIGNING_PRIVATE_KEY`, which must match `pubkey` in `src-tauri/tauri.conf.json`.

## Layout

- `src/` - React UI (`components/`, `hooks/` for tabs, search and settings, `lib/` for
  the pure logic, most of it unit tested, plus the generated ambient sound)
- `src-tauri/src/document.rs` - file reading, writing and the file commands
- `src-tauri/src/office.rs` - reading and writing `.odt` and `.docx`
- `src-tauri/src/recent.rs` - the Recent files list
- `src-tauri/src/session.rs` - remembering tabs between runs
- `src-tauri/src/links.rs` - opening http(s) links in the default browser
- `src-tauri/tauri.*.conf.json`, `src-tauri/windows/` - the "Open with" entries for each system
- `app-icon.svg` - source of the icons in `src-tauri/icons/`

## License

[MIT](LICENSE)
