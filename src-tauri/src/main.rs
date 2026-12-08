// Prevents a console window from opening in Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    cozy_notepad_lib::run()
}
