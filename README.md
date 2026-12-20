# Antho Hub

Interface d'accueil sur mesure pour TV Samsung (Tizen), sous forme de module [TizenBrew](https://github.com/reisxd/TizenBrew).
Elle regroupe en un seul écran, navigable à la télécommande, YouTube sans pub (via TizenTube), Twitch et Orange TV.

> Version actuelle : **0.3.1 (V1)** : accueil, YouTube sans pub, directs Twitch des chaînes suivies, Orange TV.

## Fonctionnement

| Élément | Rôle |
|---|---|
| `package.json` | Déclare le module à TizenBrew (type `app`, page d'entrée, service, touches) |
| `app/` | Interface (HTML/CSS/JS), affichée en 1920×1080 |
| `service/service.js` | Service Node.js en arrière-plan : API locale sur `127.0.0.1:8099` (applis de la TV, connexion et API Twitch) |

- **YouTube** : le hub demande à TizenBrew (WebSocket `127.0.0.1:8081`) de lancer le module TizenTube.
- **Twitch / Orange TV** : le service cherche l'appli officielle par son nom et la lance via l'API `tizen` (la page n'y a pas accès).
- **Directs Twitch** : connexion par code (Device Code Grant Flow, client public, scope `user:read:follows`), puis `GET /helix/streams/followed`, actualisé toutes les 60 s. Les jetons sont stockés sur la TV dans `/home/owner/share/anthohub.json`.

## Mise à jour
Le service reste en mémoire tant que TizenBrew tourne : après une mise à jour, purger le cache jsDelivr puis redémarrer la TV (Power maintenu jusqu'au logo). Le hub signale un service obsolète.

## Installation

1. Le dépôt doit être **public** (TizenBrew charge les fichiers via jsDelivr).
2. Sur la TV : TizenBrew > 📦 > **Ajouter un Module GitHub** > saisir `pseudo-github/antho-hub`.
3. Lancer **Antho Hub** depuis l'accueil de TizenBrew.

## Télécommande

| Touche | Action |
|---|---|
| Flèches | Naviguer |
| OK | Ouvrir |
| Bouton bleu | Afficher / masquer le diagnostic |
| Retour | Fermer un panneau |

## Testé sur

Samsung TU43CU7105KXXC, Tizen 9.0, TizenBrew 2.0.5, TizenTube 1.15.2.

## Notes techniques
- Pas de paramètre de requête (`?v=…`) sur les fichiers : le proxy de TizenBrew déduit le type MIME de l'extension et envoie sinon `application/octet-stream`, que le navigateur refuse pour une feuille de style.
- Installer le module épinglé sur un commit (`pseudo/antho-hub@<commit>`) : sans version, jsDelivr peut servir des fichiers de commits différents.
