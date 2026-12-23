//! Opens web links in the default browser. The webview passes a URL, never a
//! program or a path, and only plain web addresses are accepted.

use std::process::Command;

/// True for an `http://` or `https://` address with a host and nothing a shell or
/// the OS could take for something else.
fn is_web_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    let rest = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"));
    match rest {
        Some(rest) => {
            url.len() <= 8192
                && rest.chars().next().is_some_and(|c| c.is_alphanumeric())
                && !url.chars().any(|c| c.is_whitespace() || c.is_control())
        }
        None => false,
    }
}

#[tauri::command]
pub fn open_link(url: String) -> Result<(), String> {
    if !is_web_url(&url) {
        return Err("Only http and https links can be opened.".into());
    }
    #[cfg(windows)]
    let mut command = {
        use std::os::windows::process::CommandExt;
        let mut command = Command::new("rundll32");
        // CREATE_NO_WINDOW
        command.args(["url.dll,FileProtocolHandler", &url]).creation_flags(0x0800_0000);
        command
    };
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = Command::new("open");
        command.arg(&url);
        command
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = {
        let mut command = Command::new("xdg-open");
        command.arg(&url);
        command
    };
    command
        .spawn()
        // Waited for in the background, or each link would leave a dead process behind.
        .map(|mut child| {
            std::thread::spawn(move || child.wait());
        })
        .map_err(|e| format!("Could not open the link: {e}"))
}

#[cfg(test)]
mod tests {
    use super::is_web_url;

    #[test]
    fn accepts_web_addresses() {
        assert!(is_web_url("https://example.com/a?b=1&c=2#d"));
        assert!(is_web_url("HTTP://localhost:1420"));
    }

    #[test]
    fn rejects_everything_else() {
        for url in [
            "file:///C:/Windows/notepad.exe",
            "javascript:alert(1)",
            "ms-msdt:/id",
            "C:\\Windows\\notepad.exe",
            "https://",
            "https://a.com/ b",
            "https://a.com/\n",
            "",
        ] {
            assert!(!is_web_url(url), "{url}");
        }
    }
}
