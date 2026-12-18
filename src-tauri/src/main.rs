// Pas de console noire au lancement sous Windows en release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Linux : WebKitGTK (le moteur d'affichage) et certains pilotes graphiques (NVIDIA surtout, parfois
    // Mesa / Wayland) s'entendent mal — fenêtre figée de temps en temps, écran blanc, artefacts. Contournement
    // recommandé par la documentation de Tauri : désactiver le rendu « DMABUF » (un peu moins rapide, stable).
    // Fixé avant la création de la fenêtre ; une valeur déjà définie par l'utilisateur est respectée, et
    // ORBIT_GPU=1 garde le rendu accéléré pour qui n'a pas de souci.
    #[cfg(target_os = "linux")]
    {
        let keep_gpu = std::env::var("ORBIT_GPU").map(|v| v == "1").unwrap_or(false);
        if !keep_gpu && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            #[allow(unused_unsafe)]
            unsafe {
                std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
            }
        }
    }
    portfoliox_lib::run()
}
