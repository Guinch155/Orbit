# Installer Orbit

Toutes les versions se téléchargent ici : **https://github.com/Guinch155/Orbit/releases/latest**
(rubrique **Assets** en bas de la page de la version).

## Windows
1. Télécharge `Orbit_x.y.z_x64-setup.exe`.
2. Lance-le. Si Windows affiche « Windows a protégé votre ordinateur » (l'application n'est pas signée par un éditeur payant) : **Informations complémentaires** → **Exécuter quand même**.
3. Orbit s'ouvre ; un message de bienvenue explique les premiers pas.

**Mise à jour** : lance le nouvel installeur, il remplace l'ancienne version. Tes données sont conservées.

## Android
1. Sur le téléphone, télécharge `Orbit_…_android.apk`.
2. Ouvre-le. Android demande d'autoriser l'installation depuis ton navigateur (« sources inconnues ») : accepte pour cette fois.
3. Installe, puis ouvre Orbit.

**Mise à jour** : installe le nouvel APK **par-dessus** l'ancien. **Ne désinstalle pas** Orbit avant : ça efface tes données. Par précaution, fais une sauvegarde juste avant.

> **Passage à la V1.21.12 (une seule fois)** — l'application est maintenant signée avec une nouvelle clé de sécurité. Si tu viens d'une version plus ancienne, Android refuse l'installation par-dessus (« Application non installée ») :
> 1. dans Orbit : **Réglages → Tes données → Sauvegarder** ;
> 2. désinstalle Orbit ;
> 3. installe la V1.21.12 ;
> 4. **Réglages → Tes données → Restaurer** avec ta sauvegarde.
>
> Les mises à jour suivantes s'installeront de nouveau par-dessus.

## Linux
Deux formats, au choix :
- **AppImage** (`Orbit_…_amd64.AppImage`) — un seul fichier, sans installation, pour presque toutes les distributions :
  1. télécharge-le, puis clic droit → **Propriétés** → **Permissions** → coche **Autoriser l'exécution** (ou `chmod +x Orbit_*.AppImage`) ;
  2. double-clic pour lancer Orbit.
  Si rien ne se passe sur une distribution récente, installe FUSE 2 : `sudo apt install libfuse2` (Ubuntu 22.04) ou `sudo apt install libfuse2t64` (Ubuntu 24.04 et plus).
- **.deb** (`Orbit_…_amd64.deb`) — pour Ubuntu, Debian, Linux Mint, Pop!_OS… : double-clic pour l'installer, ou `sudo apt install ./Orbit_*.deb`. Orbit apparaît ensuite dans le menu des applications.

**Mise à jour** : AppImage → remplace simplement l'ancien fichier par le nouveau ; .deb → installe le nouveau paquet par-dessus. Tes données sont conservées (dans `~/.local/share/app.portfoliox.desktop`).

## Mac
Un seul fichier pour tous les Mac (Intel et Apple Silicon M1, M2, M3…), macOS 11 Big Sur ou plus récent : `Orbit_…_universal.dmg`.
1. ouvre le `.dmg` et glisse **Orbit** dans le dossier **Applications** ;
2. premier lancement : Orbit n'est pas signé par un compte développeur Apple, macOS affiche « développeur non identifié ». Fais **clic droit sur Orbit → Ouvrir → Ouvrir**, ou va dans **Réglages Système → Confidentialité et sécurité** → **Ouvrir quand même**. Une seule fois : ensuite il s'ouvre normalement.
   Si macOS dit que l'application « est endommagée », ouvre le Terminal et tape `xattr -cr /Applications/Orbit.app`, puis relance.

**Mise à jour** : glisse la nouvelle version dans Applications en remplaçant l'ancienne. Tes données sont conservées (dans `~/Library/Application Support/app.portfoliox.desktop`).

## Version HTML (abandonnée)
La version à ouvrir dans un navigateur n'est plus publiée depuis la V1.35.0. Pour passer à l'application sans rien perdre : dans ton ancienne version, **Réglages → Tes données → Sauvegarder**, puis dans l'application, **Restaurer ma sauvegarde**.

## Tes données
- Elles restent **sur ton appareil** : pas de compte, pas de serveur Orbit.
- La **sauvegarde** est un fichier (chiffrable par mot de passe) que tu gardes où tu veux ; elle se restaure sur PC comme sur téléphone.

## Fabriquer Orbit toi-même (développeurs)
Les installateurs sont construits par GitHub Actions (`.github/workflows`). Pour Android, le build lit la clé de signature dans le secret `ANDROID_DEBUG_KEYSTORE_B64` : avec ta propre copie du code, génère ta propre clé (`keytool`) et ajoute-la dans tes secrets.
