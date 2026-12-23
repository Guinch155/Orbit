const COMMANDS: &[&str] = &["start", "stop", "finish", "copy_to_uri", "install_update", "update_progress", "copied_key"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
