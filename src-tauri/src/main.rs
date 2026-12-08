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

fn main() {
    // Every link leaves the app window for the system browser; only the app itself loads here.
    let nav = tauri::plugin::Builder::<tauri::Wry>::new("nav")
        .on_navigation(|_, url| {
            let own = url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost");
            if !own && matches!(url.scheme(), "http" | "https" | "mailto") {
                open_external(url.as_str());
            }
            own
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
            print
        ])
        .run(tauri::generate_context!())
        .expect("failed to run mdpad");
}

#[cfg(test)]
mod tests {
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
