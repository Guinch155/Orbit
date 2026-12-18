/// Point d'entrée commun Windows et Android.
///
/// Toute la logique vit côté TypeScript (src/core) ; les données sont gardées dans le
/// stockage de la WebView (IndexedDB), comme la version navigateur. Rust fournit :
///  - un client HTTP natif (pas de blocage CORS des nœuds) ;
///  - l'ouverture de liens, et la fenêtre « Enregistrer sous » pour la sauvegarde ;
///  - sur Android, la synchro qui continue en arrière-plan (plugin local keepalive) et le
///    verrouillage d'Orbit par le code, le schéma ou l'empreinte du téléphone (plugin biometric).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // après fs : remet les dossiers choisis par l'utilisateur dans le périmètre autorisé
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_keepalive::init())
        // téléphone : verrouillage d'Orbit par le code, le schéma ou l'empreinte du téléphone
        .setup(|_app| {
            #[cfg(mobile)]
            _app.handle().plugin(tauri_plugin_biometric::init())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erreur au lancement d'Orbit");
}
