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
| Ctrl+S       | Save               |
| Ctrl+Shift+S | Save as            |
| Ctrl+W       | Close tab          |
| Ctrl+P       | Print              |
| F5           | Insert time and date |
| Tab / Shift+Tab | Indent / outdent selected lines |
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
word wrap, spell check, status bar, tabs and Super Cozy Mode. Changes apply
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

Unsaved text is kept unencrypted in `session.json` in the app's data folder
(`%APPDATA%\io.github.cozyreplay.cozynotepad` on Windows). Only the first running copy of
the app restores and remembers tabs; further copies ask about unsaved changes
when closed.

## Editing

Tab types a tab, or indents every line of a selection that spans lines. Shift+Tab
removes one level (a tab or up to four spaces); on a line with no indentation it
moves focus out of the editor. Enter keeps the indentation of the current line.
The status bar counts the selected characters.

## Printing

Print (Ctrl+P) prints the whole current document in the chosen font, black on
white, with long lines wrapped.

## Search

Find and replace match plain text, not regular expressions.

## Files

Only UTF-8 text up to 10 MB is opened. A byte order mark and CRLF line endings
are preserved on save; a file with mixed line endings is saved as CRLF if it
contains any CRLF.

Files can also be dropped on the window, or passed on the command line (which is
what "Open with" does). Each opens in a tab. Unsaved text is never replaced this
way, so with tabs turned off a file dropped onto unsaved text gets its own tab.

## Releasing

Set the new version in `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and
`package.json`, run `cargo check --manifest-path src-tauri/Cargo.toml` to update
the lock file, commit, then push a matching tag:

    git tag v0.1.0
    git push origin v0.1.0

GitHub Actions builds the installers for all three systems and attaches them to a
draft release, which you review and publish.

## Layout

- `src/` - React UI
- `src-tauri/src/document.rs` - file reading, writing and the file commands
- `src-tauri/src/session.rs` - remembering tabs between runs
- `app-icon.svg` - source of the icons in `src-tauri/icons/`

## License

[MIT](LICENSE)
