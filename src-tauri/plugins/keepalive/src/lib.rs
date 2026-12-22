//! Synchro en arrière-plan sur Android : tant qu'elle tourne, un « service de premier plan »
//! (notification « Orbit synchronise… ») empêche Android de geler ou fermer l'appli.
//! Sur PC : commandes sans effet.

use tauri::{
    plugin::{Builder, TauriPlugin},
    AppHandle, Runtime,
};

#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg(target_os = "android")]
struct Native<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[derive(serde::Serialize)]
struct Note {
    lang: Option<String>,
    title: Option<String>,
    text: String,
    done: u32,
    total: u32,
}

/// Démarre le service (ou met à jour sa notification : titre — synchro, sauvegarde, restauration —, texte et barre de progression done/total).
#[tauri::command]
async fn start<R: Runtime>(app: AppHandle<R>, title: Option<String>, text: String, done: u32, total: u32, lang: Option<String>) -> Result<(), String> {
    let note = Note { title, text, done, total, lang };
    #[cfg(target_os = "android")]
    app.state::<Native<R>>()
        .0
        .run_mobile_plugin::<serde_json::Value>("start", note)
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "android"))]
    let _ = (app, note);
    Ok(())
}

/// Arrête le service (fin de la synchro).
#[tauri::command]
async fn stop<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    app.state::<Native<R>>()
        .0
        .run_mobile_plugin::<serde_json::Value>("stop", ())
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "android"))]
    let _ = app;
    Ok(())
}

#[derive(serde::Serialize)]
struct Finish {
    lang: Option<String>,
    title: String,
    text: String,
    ok: bool,
    keep: bool,
}

/// Fin d'une tâche : notification « terminé » qui reste affichée, puis arrêt du service (sauf `keep`).
#[tauri::command]
async fn finish<R: Runtime>(app: AppHandle<R>, title: String, text: String, ok: bool, keep: bool, lang: Option<String>) -> Result<(), String> {
    let args = Finish { title, text, ok, keep, lang };
    #[cfg(target_os = "android")]
    app.state::<Native<R>>()
        .0
        .run_mobile_plugin::<serde_json::Value>("finish", args)
        .map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "android"))]
    let _ = (app, args);
    Ok(())
}

#[derive(serde::Serialize)]
struct Copy {
    src: String,
    uri: String,
}

/// Android : copie native d'un fichier local vers l'emplacement choisi dans le sélecteur
/// (Google Drive…). Renvoie { written, size }. Ailleurs : indisponible.
#[tauri::command]
async fn copy_to_uri<R: Runtime>(app: AppHandle<R>, src: String, uri: String) -> Result<serde_json::Value, String> {
    let args = Copy { src, uri };
    #[cfg(target_os = "android")]
    return app
        .state::<Native<R>>()
        .0
        .run_mobile_plugin::<serde_json::Value>("copyToUri", args)
        .map_err(|e| e.to_string());
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, args);
        Err("copie native : Android seulement".into())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("keepalive")
        .invoke_handler(tauri::generate_handler![start, stop, finish, copy_to_uri])
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                let handle = _api.register_android_plugin("app.orbit.keepalive", "KeepAlivePlugin")?;
                _app.manage(Native(handle));
            }
            Ok(())
        })
        .build()
}
