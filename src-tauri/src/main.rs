#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::Path;
use std::process::Command;

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_file(path: String, text: String) -> Result<(), String> {
    let p = Path::new(&path);
    let name = p.file_name().ok_or("not a file path")?.to_string_lossy();
    let tmp = p.with_file_name(format!(".{name}.mdpad-tmp"));
    std::fs::write(&tmp, text)
        .and_then(|_| std::fs::rename(&tmp, p))
        .map_err(|e| {
            let _ = std::fs::remove_file(&tmp);
            e.to_string()
        })
}

#[tauri::command]
fn write_image(path: String, data: Vec<u8>) -> Result<(), String> {
    use std::io::Write;
    let p = Path::new(&path);
    std::fs::create_dir_all(p.parent().ok_or("not a file path")?).map_err(|e| e.to_string())?;
    // create_new: a pasted image never replaces an existing file.
    std::fs::File::create_new(p)
        .and_then(|mut f| f.write_all(&data))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn initial_file() -> Option<String> {
    let arg = std::env::args_os().nth(1)?;
    Some(
        std::path::absolute(arg)
            .ok()?
            .to_string_lossy()
            .into_owned(),
    )
}

#[tauri::command]
fn print(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

fn open_external(url: &str) {
    #[cfg(windows)]
    let r = Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn();
    #[cfg(not(windows))]
    let r = Command::new("xdg-open").arg(url).spawn();
    if let Err(e) = r {
        eprintln!("open {url}: {e}");
    }
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let u = tauri::Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https" | "mailto") {
        return Err("not a web link".into());
    }
    open_external(u.as_str());
    Ok(())
}

// A link in an untrusted document must not start a program.
const RUNNABLE: &[&str] = &[
    "exe",
    "com",
    "bat",
    "cmd",
    "ps1",
    "vbs",
    "vbe",
    "js",
    "jse",
    "wsf",
    "wsh",
    "msi",
    "msc",
    "scr",
    "pif",
    "lnk",
    "cpl",
    "hta",
    "reg",
    "url",
    "appref-ms",
    "desktop",
    "sh",
];

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase());
    if !p.is_file() || ext.is_some_and(|e| RUNNABLE.contains(&e.as_str())) {
        return Err(format!("cannot open {path}"));
    }
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        #[link(name = "shell32")]
        unsafe extern "system" {
            fn ShellExecuteW(
                hwnd: isize,
                op: *const u16,
                file: *const u16,
                params: *const u16,
                dir: *const u16,
                show: i32,
            ) -> isize;
        }
        let wide: Vec<u16> = p.as_os_str().encode_wide().chain([0]).collect();
        let open: Vec<u16> = "open\0".encode_utf16().collect();
        // SAFETY: both strings are NUL-terminated and outlive the call.
        let r = unsafe {
            ShellExecuteW(
                0,
                open.as_ptr(),
                wide.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                1,
            )
        };
        if r <= 32 {
            return Err(format!("cannot open {path} ({r})"));
        }
        Ok(())
    }
    #[cfg(not(windows))]
    Command::new("xdg-open")
        .arg(p)
        .spawn()
        .map(drop)
        .map_err(|e| e.to_string())
}

// Only the app's own entry document may load in the window; everything else is blocked.
fn is_app(url: &tauri::Url) -> bool {
    let own = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
    own && matches!(url.path(), "" | "/" | "/index.html")
}

fn main() {
    // Web links leave for the system browser; nothing navigates the app window away.
    let nav = tauri::plugin::Builder::<tauri::Wry>::new("nav")
        .on_navigation(|_, url| {
            if is_app(url) {
                return true;
            }
            let own = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
            if !own && matches!(url.scheme(), "http" | "https" | "mailto") {
                open_external(url.as_str());
            }
            false
        })
        .build();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(nav)
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            write_image,
            initial_file,
            print,
            open_url,
            open_path
        ])
        .run(tauri::generate_context!())
        .expect("failed to run mdpad");
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_the_entry_document_is_app() {
        for (u, want) in [
            ("http://tauri.localhost/", true),
            ("http://tauri.localhost/index.html", true),
            ("tauri://localhost", true),
            ("tauri://localhost/", true),
            ("http://tauri.localhost/other.md", false),
            ("http://tauri.localhost/x.txt?a", false),
            ("tauri://localhost/docs/x.pdf", false),
            ("https://example.com/", false),
            ("http://asset.localhost/C:/x.png", false),
        ] {
            assert_eq!(super::is_app(&tauri::Url::parse(u).unwrap()), want, "{u}");
        }
    }

    #[test]
    fn open_path_refuses_missing_files_and_programs() {
        let dir = std::env::temp_dir().join(format!("mdpad-open-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let exe = dir.join("a.EXE");
        std::fs::write(&exe, "x").unwrap();
        assert!(super::open_path(exe.to_string_lossy().into()).is_err());
        assert!(super::open_path(dir.join("missing.pdf").to_string_lossy().into()).is_err());
        assert!(super::open_path(dir.to_string_lossy().into()).is_err());
        assert!(super::open_url("javascript:alert(1)".into()).is_err());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn write_image_creates_dir_and_never_overwrites() {
        let dir = std::env::temp_dir().join(format!("mdpad-img-{}", std::process::id()));
        let p = dir
            .join("images")
            .join("a.png")
            .to_string_lossy()
            .into_owned();
        super::write_image(p.clone(), vec![1, 2, 3]).unwrap();
        assert_eq!(std::fs::read(&p).unwrap(), [1, 2, 3]);
        assert!(super::write_image(p.clone(), vec![9]).is_err());
        assert_eq!(std::fs::read(&p).unwrap(), [1, 2, 3]);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn write_file_replaces_without_leftovers() {
        let dir = std::env::temp_dir().join(format!("mdpad-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = dir.join("a.md");
        std::fs::write(&p, "old").unwrap();
        super::write_file(p.to_string_lossy().into(), "new".into()).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "new");
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
