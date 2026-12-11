<p align="center"><img src="build/icon.png" width="96" alt="" /></p>

<h1 align="center">Roblox Dev Panel</h1>

<p align="center">Le poste de pilotage pour créer des jeux Roblox avec <b>Claude Code</b>, <b>Roblox Studio</b>, <b>Blender</b> et <b>Nano Banana 3</b>.</p>

<p align="center"><a href="../../releases/latest"><b>⬇ Télécharger pour Windows</b></a></p>

---

## Fonctionnalités

- **Conversations Claude** en onglets, et **mode Équipe** : plusieurs Claude avec un rôle chacun (UI, Scripts, Map, Tests).
- **Créer** : UI, VFX, Animation, Modèle 3D, Système, Map, Sons, Miniature, Traduction. Chaque bouton envoie à Claude une demande complète avec les bons outils.
- **Assistant** : créer un jeu complet, rendre le jeu viral, tester comme un joueur, vérif avant publication, corriger les erreurs.
- **Roadmap et notes** du jeu, mises à jour par Claude.
- **Assets**, **éditeur de code**, **versions** (sauvegardes Git), **historique et favoris**, **statistiques** du jeu.
- Import des jeux avec leurs **identifiants Roblox**, ouverture directe dans Studio.
- Thème sombre ou clair, mode mini, notifications, **mises à jour automatiques**.

## Installation

1. Télécharge `Roblox-Dev-Panel-Setup-x.y.z.exe` dans [Releases](../../releases/latest).
2. Lance-le. Windows peut afficher « Windows a protégé votre PC », car l'app n'est pas signée : clique sur **Informations complémentaires**, puis **Exécuter quand même**.
3. Ensuite, l'app se met à jour toute seule.

### Outils à installer à côté

| Outil | Pour quoi | Lien |
|---|---|---|
| Claude Code | La console Claude | `irm https://claude.ai/install.ps1 \| iex` dans PowerShell |
| Rokit | Installe Rojo, StyLua, Selene | https://github.com/rojo-rbx/rokit |
| Git | Les sauvegardes (page Versions) | https://git-scm.com |
| Blender + Blender MCP | Modèles 3D et animations | https://github.com/ahujasid/blender-mcp |
| Clé Gemini (facultatif, payant) | Images avec Nano Banana 3 | https://aistudio.google.com/apikey |

Le MCP de Roblox Studio s'ajoute avec le bouton **Connecter le MCP** de l'app. Active-le aussi dans Studio : *Assistant › Settings › MCP Servers*.

## Développement

```bash
npm install
npm start
```

| Dossier | Contenu |
|---|---|
| `src/main.js` | Processus principal : projets, terminaux, Studio, Blender, MCP, Rojo, mises à jour |
| `src/features.js` | Fichiers du projet, Git, stats, historique, mode mini |
| `src/renderer/` | Interface (HTML, CSS, JS) ; `prompts.js` contient les demandes envoyées à Claude |
| `tools/nanobanana.mjs` | Génération d'images Nano Banana 3 |
| `template/` | Modèle copié pour chaque nouveau projet |
| `build/` | Icône de l'app |

## Publier une nouvelle version

1. Change `"version"` dans `package.json` (par exemple `1.0.0` → `1.1.0`).
2. Dans GitHub Desktop : **Commit**, puis **Push origin**.
3. Sur GitHub : onglet **Actions** › **Release** › **Run workflow**.
4. Environ 5 minutes plus tard, la version est dans **Releases**, et les apps installées se mettent à jour toutes seules.

## Licence

MIT
