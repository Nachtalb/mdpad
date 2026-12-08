fn main() {
    // Declaring the commands makes them ACL-checked: only capabilities/ grants them.
    let manifest = tauri_build::AppManifest::new().commands(&[
        "read_file",
        "write_file",
        "write_image",
        "initial_file",
        "print",
        "open_url",
        "open_path",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest)).unwrap();
}
