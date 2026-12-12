# {{GAME_NAME}} — jeu Roblox

Ce projet est piloté depuis le **Roblox Dev Panel**. Lis ce fichier avant chaque tâche.

## Structure
- `src/server` → ServerScriptService.Server (scripts serveur)
- `src/client` → StarterPlayer.StarterPlayerScripts.Client (scripts client)
- `src/shared` → ReplicatedStorage.Shared (modules partagés)
- `assets/ui` → images d'interface générées
- `assets/models` → modèles 3D et animations exportés de Blender
- Synchronisation avec Studio via Rojo (`rojo serve`) quand elle est lancée depuis le panel.

## Outils disponibles
- **Roblox Studio (MCP)** : lire et modifier le jeu ouvert, exécuter du Luau, lancer un playtest, faire des captures, uploader des images (`upload_image`).
- **Blender (MCP)** : modéliser, rigger, animer, exporter en FBX.
- **Nano Banana 3** (génération d'images) : commande `nanobanana`
  ```
  nanobanana --prompt "description en anglais" --out assets/ui/nom.png --transparent [--ratio 1:1] [--size 1K] [--ref image.png]
  ```
  Écris les prompts d'image en anglais, précis (style, couleurs, contour, angle). Utilise `--transparent` pour les boutons, icônes et textures de particules. Utilise `--ref` avec une image déjà générée pour garder un style cohérent.
- **Figma (MCP Figma)** : dessiner les éléments d'interface avec un beau rendu, puis les exporter en PNG transparents (voir la section Figma plus bas).
- **StyLua** (`stylua src`) et **Selene** (`selene src`) : à lancer après chaque modification de code.

## Règles
- Logique importante côté serveur ; valider tout ce qui arrive par les RemoteEvents/RemoteFunctions.
- UI responsive (PC et mobile) : tailles en Scale, `UIAspectRatioConstraint`, `UIScale` si besoin.
- Après une création dans Studio, vérifie le résultat (capture ou playtest) avant de dire que c'est fini.
- Si un outil n'est pas connecté, dis-le clairement au lieu de faire semblant.

## Roadmap et notes
- `NOTES.md` : concept, style, langue des textes, monnaie… Lis-le avant de créer quoi que ce soit.
- `ROADMAP.md` : liste des tâches en 3 sections (`## À faire`, `## En cours`, `## Fini`) au format `- [ ] tâche`.
  Quand tu commences une tâche, déplace-la dans « En cours » ; quand tu la termines, déplace-la dans « Fini » et coche-la (`- [x]`). Ajoute les nouvelles tâches que tu identifies dans « À faire ».

## Figma (MCP Figma)
- Sert à dessiner les éléments d'interface (boutons, cadres, icônes, barres) avec un rendu soigné, puis à les exporter en PNG.
- Crée un fichier Figma par jeu (nom : `<Jeu> UI`) et un frame par écran ; chaque élément réutilisable est un frame séparé au fond transparent, dessiné en 2x.
- Exporte chaque élément en PNG transparent dans `assets/ui/<écran>/`, uploade-les avec `upload_image` du MCP Roblox Studio, puis construis l'UI avec ImageLabel/ImageButton (ScaleType Slice pour les cadres étirables).
- Si on te donne un lien Figma, lis ce design avec le MCP Figma et reproduis-le fidèlement dans Roblox.
- Donne-moi toujours le lien du fichier Figma créé.
