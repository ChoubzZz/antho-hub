# Antho Hub

Interface d'accueil sur mesure pour TV Samsung (Tizen), sous forme de module [TizenBrew](https://github.com/reisxd/TizenBrew).
Elle regroupe en un seul écran, navigable à la télécommande, YouTube sans pub (via TizenTube), Twitch et Orange TV.

> Version actuelle : **0.2.0 (V0, diagnostic)**. Elle vérifie ce que la TV autorise (touches, accès aux applis, lancement de TizenTube) avant la construction de l'interface complète.

## Fonctionnement

| Élément | Rôle |
|---|---|
| `package.json` | Déclare le module à TizenBrew (type `app`, page d'entrée, service, touches) |
| `app/` | Interface (HTML/CSS/JS), affichée en 1920×1080 |
| `service/service.js` | Service Node.js en arrière-plan : API locale sur `127.0.0.1:8099` pour lister et lancer les applis de la TV |

- **YouTube** : le hub demande à TizenBrew (WebSocket `127.0.0.1:8081`) de lancer le module TizenTube.
- **Twitch / Orange TV** : le hub cherche l'appli officielle par son nom et la lance via l'API `tizen`, depuis la page ou, à défaut, depuis le service.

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
