const COMMANDS: &[&str] = &["start", "stop", "finish", "copy_to_uri"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).android_path("android").build();
}
