# Obtenir Orbit pour Windows et Android

GitHub fabrique les installateurs pour toi, gratuitement : rien à installer sur ton PC.

## 1. Mettre le code sur GitHub (une seule fois)
1. Crée un compte sur https://github.com (gratuit).
2. Clique sur **New repository**, nomme-le `orbit`, choisis **Private**, puis **Create repository**.
3. Sur la page du dépôt : **uploading an existing file**, puis glisse-dépose **tout le contenu** du dossier `portfoliox`
   (décompresse d'abord `orbit-source.zip`). Valide avec **Commit changes**.

## 2. Windows (.exe)
- La fabrication démarre toute seule après chaque envoi de fichiers.
- Onglet **Actions** → **Installeur Windows** → le dernier passage (pastille verte, ~10 à 15 min).
- En bas de la page, **Artifacts** → **Orbit-Windows** : tu y trouves `Orbit_x.y.z_x64-setup.exe`.
- Lance-le. Windows peut afficher « Windows a protégé votre ordinateur » (l'app n'est pas signée par un éditeur) :
  **Informations complémentaires** → **Exécuter quand même**.

## 3. Android (.apk)
- Onglet **Actions** → **Application Android** → **Run workflow** (~20 min).
- **Artifacts** → **Orbit-Android** → télécharge l'`.apk` sur ton téléphone.
- Ouvre-le et autorise l'installation depuis cette source (« sources inconnues »).

## Tes données
- **App Windows / Android** : dans un fichier sur l'appareil. Sauvegarde : Réglages → Tes données.
- **Version navigateur (`Orbit.html`)** : dans le navigateur. Télécharge une sauvegarde régulièrement
   : Réglages → Tes données → « Télécharger une sauvegarde ».
- Pour passer d'une version à l'autre : sauvegarde dans l'une, puis importe tes relevés dans l'autre.
