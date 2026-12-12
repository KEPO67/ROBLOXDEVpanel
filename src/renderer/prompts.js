// Boutons "Créer" : chaque bouton ouvre un formulaire, puis envoie à Claude Code
// une demande qui dit précisément QUEL OUTIL utiliser et dans quel ordre.
// Tu peux modifier librement ces textes pour changer la façon dont Claude travaille.

const CHECK_END =
  "Quand c'est terminé, vérifie le résultat dans Studio (capture d'écran ou playtest via le MCP Roblox Studio), corrige si besoin, puis résume en 3 lignes ce que tu as fait.";

const NANO =
  'Pour générer les images, utilise la commande `nanobanana --prompt "<prompt en anglais>" --out <fichier.png> --transparent` (options : --ratio 1:1|16:9|4:3, --size 1K|2K, --ref <image> pour garder le même style). Puis uploade chaque PNG dans Roblox avec l\'outil upload_image du MCP Roblox Studio et utilise les asset ids obtenus.';

window.CREATORS = [
  {
    id: "ui",
    icon: "layout",
    label: "UI",
    color: "#5b8cff",
    tool: "Figma ou Nano Banana → Studio",
    usesNano: (v) => (v.gfx || "").startsWith("Nano"),
    fields: [
      { id: "name", label: "Nom de l'interface", type: "text", placeholder: "ShopFrame, MainHUD, PetInventory…" },
      { id: "desc", label: "Qu'est-ce qu'elle doit contenir ?", type: "textarea", placeholder: "Une boutique avec 6 cases d'œufs, un prix en Eau sous chaque case, un bouton Close…" },
      { id: "gfx", label: "Images faites avec", type: "select", options: ["Figma (gratuit)", "Nano Banana 3 (payant)", "Roblox seulement (sans images)"] },
      { id: "style", label: "Style", type: "select", options: ["Cartoon Roblox (contours épais, couleurs vives)", "Simulateur coloré", "Minimaliste propre", "Néon / futuriste", "Pixel art"] },
      { id: "lang", label: "Langue des textes", type: "select", options: ["Anglais", "Français"] },
    ],
    build: (v, game) => {
      const name = v.name || "NewUI";
      const gfx = v.gfx || "Figma (gratuit)";
      let images;
      if (gfx.startsWith("Figma")) {
        images = `2) Dessine les éléments avec le MCP Figma (voir CLAUDE.md) : dans le fichier Figma du jeu, crée un frame « ${name} » avec la maquette complète, puis un frame séparé au fond transparent pour chaque élément (fond, boutons, icônes, cadres), en 2x. Soigne le rendu : contours, ombres, dégradés, reflets. Exporte chaque élément en PNG transparent dans assets/ui/${name}/, puis uploade-les avec upload_image du MCP Roblox Studio et utilise les asset ids obtenus. Donne-moi le lien du fichier Figma.`;
      } else if (gfx.startsWith("Nano")) {
        images = `2) ${NANO} Range les fichiers dans assets/ui/${name}/.`;
      } else {
        images = "2) N'utilise aucune image : construis tout avec les objets Roblox (Frame, UICorner, UIStroke, UIGradient, ombres en Frame décalées, polices FredokaOne ou GothamBold), avec un rendu aussi soigné que possible.";
      }
      return [
        `Crée l'interface « ${name} » dans Roblox Studio pour le jeu ${game.name}.`,
        `Contenu : ${v.desc || "(à proposer)"}.`,
        `Style visuel : ${v.style}. Textes du jeu en ${v.lang.toLowerCase()}.`,
        `Étapes : 1) Lis NOTES.md et liste les éléments graphiques nécessaires. ${images} 3) Construis la ScreenGui dans StarterGui (tailles en Scale, UIAspectRatioConstraint, compatible PC et mobile, ScaleType Slice si un cadre doit s'étirer). 4) Ajoute un LocalScript pour ouvrir/fermer et animer (TweenService) les boutons.`,
        CHECK_END,
      ].join("\n");
    },
  },
  {
    id: "fromfigma",
    icon: "pen",
    label: "Depuis Figma",
    color: "#e5534b",
    tool: "Figma → Studio",
    fields: [
      { id: "link", label: "Lien du design Figma", type: "text", placeholder: "https://www.figma.com/design/…?node-id=…" },
      { id: "name", label: "Nom de l'interface dans Roblox", type: "text", placeholder: "MainMenu" },
      { id: "notes", label: "Précisions (facultatif)", type: "textarea", placeholder: "Le bouton Play doit lancer la partie, la boutique s'ouvre avec le bouton Shop…" },
    ],
    build: (v, game) =>
      [
        `Reproduis ce design Figma dans Roblox Studio pour le jeu ${game.name} : ${v.link || "(colle le lien)"}.`,
        `Nom de la ScreenGui : ${v.name || "FigmaUI"}. ${v.notes ? "Précisions : " + v.notes : ""}`,
        `Étapes : 1) Lis le design avec le MCP Figma (structure, tailles, couleurs, textes) et fais une capture pour le voir. 2) Exporte en PNG transparents les éléments qui ne peuvent pas être refaits proprement avec des objets Roblox (illustrations, icônes, fonds travaillés) dans assets/ui/${v.name || "FigmaUI"}/, puis uploade-les avec upload_image du MCP Roblox Studio. 3) Construis la ScreenGui avec les mêmes proportions (tailles en Scale, UIAspectRatioConstraint, PC et mobile). 4) Branche les boutons avec un LocalScript (animations TweenService).`,
        "Compare ensuite une capture de Studio avec le design Figma, corrige les différences, puis résume en 3 lignes.",
      ].join("\n"),
  },
  {
    id: "vfx",
    icon: "sparkles",
    label: "VFX",
    color: "#f0883e",
    tool: "Figma, Nano Banana ou Roblox → Studio",
    usesNano: (v) => (v.gfx || "").startsWith("Nano"),
    fields: [
      { id: "desc", label: "Quel effet ?", type: "textarea", placeholder: "Explosion d'eau quand un œuf éclot, aura dorée autour des pets légendaires…" },
      { id: "gfx", label: "Textures faites avec", type: "select", options: ["Textures Roblox (gratuit)", "Figma (gratuit)", "Nano Banana 3 (payant)"] },
      { id: "kind", label: "Type", type: "select", options: ["Particules (ParticleEmitter)", "Traînée (Trail)", "Rayon (Beam)", "Impact / explosion", "Aura en boucle"] },
      { id: "colors", label: "Couleurs", type: "text", placeholder: "bleu clair et blanc" },
      { id: "trigger", label: "Quand l'effet se joue", type: "select", options: ["Appelé par un script (fonction Play)", "En boucle", "Au toucher d'une pièce"] },
    ],
    build: (v, game) => {
      const gfx = v.gfx || "Textures Roblox (gratuit)";
      const shape = "formes blanches ou en niveaux de gris sur fond transparent, centrées, bords doux, pour pouvoir les teinter avec Color";
      let tex;
      if (gfx.startsWith("Figma")) tex = `Crée les textures de particules (${shape}) : dessine-les avec le MCP Figma (voir CLAUDE.md) dans le fichier Figma du jeu, un frame carré par texture au fond transparent, puis exporte chacune en PNG transparent dans assets/vfx/ et uploade-les avec upload_image du MCP Roblox Studio.`;
      else if (gfx.startsWith("Nano")) tex = `Génère les textures de particules (${shape}) : ${NANO} Range-les dans assets/vfx/.`;
      else tex = "N'utilise pas d'images générées : prends des textures de particules gratuites déjà disponibles sur Roblox (Creator Store / Toolbox, via le MCP Roblox Studio) ou les textures par défaut des ParticleEmitter, et joue sur Color, Size, Transparency, LightEmission et Rotation pour le rendu.";
      return [
        `Crée un effet visuel pour le jeu ${game.name} : ${v.desc || "(à proposer)"}.`,
        `Type : ${v.kind}. Couleurs : ${v.colors || "au choix, cohérentes avec le jeu"}. Déclenchement : ${v.trigger}.`,
        `Étapes : 1) ${tex} 2) Construis l'effet dans ReplicatedStorage.VFX (ParticleEmitter/Trail/Beam, Attachments, LightEmission, ZOffset, courbes de Size et Transparency soignées). 3) Crée un ModuleScript ReplicatedStorage.Shared.VFX avec une fonction play(nom, cframeOuPart) qui clone, Emit et nettoie l'effet. 4) Montre un exemple d'appel.`,
        CHECK_END,
      ].join("\n");
    },
  },
  {
    id: "animation",
    icon: "film",
    label: "Animation",
    color: "#a371f7",
    tool: "Blender → Studio",
    fields: [
      { id: "target", label: "Qui est animé ?", type: "text", placeholder: "Le pet BabyDragon dans ReplicatedStorage.Pets, l'avatar R15…" },
      { id: "desc", label: "Quelle animation ?", type: "textarea", placeholder: "Marche mignonne qui rebondit, idle avec respiration…" },
      { id: "loop", label: "En boucle ?", type: "select", options: ["Oui", "Non"] },
      { id: "fps", label: "Durée", type: "select", options: ["Courte (~1 s)", "Moyenne (~2 s)", "Longue (~4 s)"] },
    ],
    build: (v, game) =>
      [
        `Crée une animation pour le jeu ${game.name}. Cible : ${v.target || "(à préciser)"}. Animation : ${v.desc || "(à proposer)"}. En boucle : ${v.loop}. Durée : ${v.fps}.`,
        `Étapes avec le MCP Blender : 1) Si le modèle n'a pas de squelette, exporte-le depuis Studio ou demande-moi le fichier, importe-le dans Blender et crée une armature compatible Roblox (os nommés clairement, échelle correcte, un seul root). 2) Anime en keyframes à 30 fps, mouvements lisibles et exagérés façon cartoon. 3) Exporte en FBX dans assets/models/ (armature + mesh, Apply Transform). 4) Dans Studio (MCP Roblox Studio) : installe le rig, puis explique-moi précisément comment importer l'animation avec l'Animation Editor et la publier si tu ne peux pas le faire toi-même. 5) Écris le script qui joue l'animation (Animator:LoadAnimation) avec l'id une fois publié.`,
        CHECK_END,
      ].join("\n"),
  },
  {
    id: "model3d",
    icon: "box",
    label: "Modèle 3D",
    color: "#3fb950",
    tool: "Blender → Studio",
    usesNano: (v) => (v.gfx || "").startsWith("Nano"),
    fields: [
      { id: "desc", label: "Quel modèle ?", type: "textarea", placeholder: "Un bébé dragon kawaii, une station de muscu, un œuf tacheté…" },
      { id: "style", label: "Style", type: "select", options: ["Low-poly cartoon (style Roblox)", "Kawaii arrondi", "Stylisé détaillé", "Briques / blocs"] },
      { id: "gfx", label: "Couleurs et textures", type: "select", options: ["Couleurs simples dans Blender (gratuit)", "Texture dessinée avec Figma (gratuit)", "Texture Nano Banana 3 (payant)"] },
      { id: "size", label: "Taille dans le jeu", type: "select", options: ["Petit objet (~2 studs)", "Personnage / pet (~4 studs)", "Gros objet (~10 studs)", "Bâtiment (~30 studs)"] },
      { id: "rig", label: "Préparer pour l'animation ?", type: "select", options: ["Non", "Oui (ajoute une armature)"] },
    ],
    build: (v, game) => {
      const gfx = v.gfx || "";
      let tex;
      if (gfx.includes("Figma")) tex = "Pour les détails peints (yeux, taches, motifs), dessine une texture plate avec le MCP Figma (voir CLAUDE.md), exporte-la en PNG dans assets/models/ et applique-la sur le modèle dans Blender (UV simples).";
      else if (gfx.includes("Nano")) tex = "Génère la texture avec `nanobanana` (voir CLAUDE.md), enregistre-la dans assets/models/ et applique-la sur le modèle dans Blender (UV simples).";
      else tex = "Utilise uniquement des matériaux de couleurs unies dans Blender (pas d'image), bien choisis et contrastés.";
      return [
        `Crée un modèle 3D pour le jeu ${game.name} : ${v.desc || "(à proposer)"}. Style : ${v.style}. Taille : ${v.size}. Armature : ${v.rig}.`,
        `Étapes avec le MCP Blender : 1) Modélise dans Blender (formes propres, moins de 10 000 triangles, origine à la base, faces orientées correctement). 2) ${tex} 3) Fais un rendu ou une capture de la vue Blender pour vérifier l'apparence. 4) Exporte en FBX dans assets/models/. 5) Importe-le dans Studio via le MCP Roblox Studio si c'est possible ; sinon dis-moi exactement comment l'importer avec l'outil Import 3D, puis place-le, mets PrimaryPart, Anchored et CollisionFidelity adaptés.`,
        CHECK_END,
      ].join("\n");
    },
  },
  {
    id: "system",
    icon: "code",
    label: "Système",
    color: "#d29922",
    tool: "Studio (scripts)",
    wide: true,
    fields: [
      { id: "kind", label: "Type de système", type: "select", options: ["Monnaie + leaderstats", "Sauvegarde (DataStore)", "Boutique", "Œufs / pets", "Combat", "Quêtes", "Autre"] },
      { id: "desc", label: "Ce que le système doit faire", type: "textarea", placeholder: "Les pets produisent de l'Eau chaque seconde, bonus x2 avec un game pass…" },
      { id: "where", label: "Où écrire le code", type: "select", options: ["Fichiers du projet (Rojo, dossier src)", "Directement dans Studio (MCP)"] },
    ],
    build: (v, game) =>
      [
        `Crée le système « ${v.kind} » pour le jeu ${game.name} : ${v.desc || "(à proposer)"}.`,
        v.where.startsWith("Fichiers")
          ? "Écris le code dans les fichiers du projet (src/server, src/client, src/shared), synchronisés par Rojo."
          : "Écris le code directement dans Studio avec le MCP Roblox Studio.",
        "Règles : logique côté serveur, validation de tout ce qui vient des Remotes, modules réutilisables, pas de code dupliqué. Lis d'abord ce qui existe déjà dans le jeu pour t'y intégrer. Lance ensuite `stylua src` et `selene src` et corrige les avertissements.",
        "Teste avec un playtest via le MCP Roblox Studio et lis la console pour vérifier qu'il n'y a pas d'erreur, puis résume en 3 lignes ce que tu as fait.",
      ].join("\n"),
  },
  {
    id: "map",
    icon: "map",
    label: "Map",
    color: "#22b8a7",
    tool: "Studio (terrain + modèles)",
    fields: [
      { id: "desc", label: "Quelle map ?", type: "textarea", placeholder: "Une île tropicale avec une plage, une jungle au centre et un volcan…" },
      { id: "size", label: "Taille", type: "select", options: ["Petite (~200 studs)", "Moyenne (~500 studs)", "Grande (~1 500 studs)"] },
      { id: "style", label: "Style", type: "select", options: ["Roblox classique (briques)", "Low-poly coloré", "Réaliste", "Cartoon"] },
    ],
    build: (v, game) =>
      [
        `Construis une map pour le jeu ${game.name} : ${v.desc || "(à proposer)"}. Taille : ${v.size}. Style : ${v.style}.`,
        "Étapes avec le MCP Roblox Studio : 1) Lis NOTES.md et regarde ce qui existe déjà dans Workspace. 2) Fais un plan des zones (spawn, chemins, points d'intérêt). 3) Génère le terrain (Terrain:FillBlock/FillBall/FillRegion ou les outils de génération du MCP) et place les décors avec des modèles de la Toolbox ou générés, rangés dans des dossiers Workspace.Map.<Zone>. 4) Éclairage et atmosphère (Lighting, Atmosphere, Sky) cohérents avec le style. 5) Tout ce qui ne bouge pas doit être Anchored ; garde un nombre de pièces raisonnable pour les performances.",
        "Fais des captures sous plusieurs angles pour vérifier, corrige, puis résume en 3 lignes.",
      ].join("\n"),
  },
  {
    id: "sound",
    icon: "music",
    label: "Sons",
    color: "#e5534b",
    tool: "Studio (bibliothèque Roblox)",
    fields: [
      { id: "desc", label: "Quels sons ?", type: "textarea", placeholder: "Musique d'ambiance calme, son de clic sur les boutons, son d'éclosion d'œuf…" },
      { id: "volume", label: "Volume général", type: "select", options: ["Doux", "Normal", "Fort"] },
    ],
    build: (v, game) =>
      [
        `Ajoute des sons au jeu ${game.name} : ${v.desc || "(musique d'ambiance + sons d'interface)"}. Volume général : ${v.volume}.`,
        "Étapes : 1) Cherche des sons libres d'utilisation dans la bibliothèque Roblox (Creator Store / Toolbox) avec le MCP Roblox Studio. 2) Range-les dans SoundService (SoundGroups Music et SFX avec des volumes séparés). 3) Crée un ModuleScript ReplicatedStorage.Shared.Sounds avec play(nom) et un script de musique d'ambiance en boucle. 4) Branche les sons d'interface sur les boutons existants si c'est demandé.",
        "Vérifie avec un playtest qu'il n'y a pas d'erreur de chargement des sons, puis résume en 3 lignes avec la liste des sons et leurs ids.",
      ].join("\n"),
  },
  {
    id: "thumb",
    icon: "image",
    label: "Miniature",
    color: "#d6a12a",
    tool: "Figma ou Nano Banana",
    usesNano: (v) => (v.gfx || "").startsWith("Nano"),
    fields: [
      { id: "what", label: "Quoi ?", type: "select", options: ["Miniature du jeu (16:9)", "Icône du jeu (1:1)", "Les deux"] },
      { id: "gfx", label: "Faite avec", type: "select", options: ["Figma + captures du jeu (gratuit)", "Nano Banana 3 (payant)"] },
      { id: "desc", label: "Ce qu'on doit voir", type: "textarea", placeholder: "Un bébé dragon qui sort d'un œuf doré, des pièces qui volent, le titre en gros…" },
    ],
    build: (v, game) => {
      const figma = (v.gfx || "").startsWith("Figma");
      const how = figma
        ? "Prends 2 ou 3 belles captures du jeu dans Studio avec le MCP Roblox Studio (caméra bien placée, joli angle, interface masquée) et enregistre-les dans assets/marketing/. Puis, avec le MCP Figma (voir CLAUDE.md), compose la miniature en 1920×1080 et l'icône en 512×512 : capture en fond, sujet principal mis en avant, titre très lisible avec contour épais, couleurs vives, effets (lueur, flèches, chiffres) façon jeux Roblox populaires. Exporte en PNG dans assets/marketing/ et donne-moi le lien du fichier Figma."
        : 'Utilise `nanobanana` (voir CLAUDE.md) : miniature en `--ratio 16:9 --size 2K`, icône en `--ratio 1:1 --size 1K`, style Roblox très lisible en petit, couleurs vives, sujet principal centré, peu de texte. Enregistre dans assets/marketing/.';
      return [
        `Crée ${v.what.toLowerCase()} pour le jeu ${game.name} : ${v.desc || "(à proposer d'après NOTES.md)"}.`,
        how,
        "Propose 2 variantes de chacune. Ne publie rien sur Roblox : dis-moi juste où sont les fichiers pour que je les mette sur la page du jeu.",
      ].join("\n");
    },
  },
  {
    id: "translate",
    icon: "globe",
    label: "Traduction",
    color: "#8b7cf6",
    tool: "Studio (LocalizationTable)",
    fields: [
      { id: "langs", label: "Langues", type: "text", placeholder: "français, espagnol, portugais, allemand" },
    ],
    build: (v, game) =>
      [
        `Traduis tous les textes du jeu ${game.name} en : ${v.langs || "français, espagnol, portugais, allemand"}.`,
        "Utilise le système officiel de Roblox : 1) Repère tous les textes affichés (UI, messages, noms d'objets). 2) Crée ou complète une LocalizationTable (LocalizationService) avec une clé par texte et les traductions. 3) Pour les textes créés par script, utilise Translator:FormatByKey. Garde des traductions courtes pour qu'elles tiennent dans les boutons.",
        "Vérifie dans Studio en changeant la langue de test (Test › Language), puis résume en 3 lignes.",
      ].join("\n"),
  },
];

// Actions rapides Studio (boutons Playtest / Capture / Console)
window.QUICK = {
  playtest: "Lance un playtest du jeu dans Roblox Studio avec le MCP, attends quelques secondes, lis la console de sortie, arrête le playtest et dis-moi s'il y a des erreurs.",
  capture: "Fais une capture d'écran de Roblox Studio avec le MCP et décris ce que tu vois (interface, problèmes visibles).",
  console: "Lis la console de sortie de Roblox Studio avec le MCP et résume les erreurs et avertissements, avec la cause probable de chacun.",
  fix: "Lis la console de sortie de Roblox Studio avec le MCP. Pour chaque erreur : trouve la cause dans le code, corrige-la, puis relance un playtest pour vérifier qu'elle a disparu. Termine par la liste des erreurs corrigées.",
  setup: "Vérifie que tout est prêt pour travailler sur ce jeu : liste les MCP disponibles (Roblox Studio, Blender), teste la commande `nanobanana --help`, vérifie rojo, stylua et selene. Dis-moi ce qui manque et comment le corriger.",
};

// Assistant : actions de haut niveau
window.ASSIST = [
  {
    id: "fullgame",
    icon: "rocket",
    label: "Créer un jeu complet",
    desc: "De l'idée au jeu jouable, étape par étape",
    fields: [{ id: "idea", label: "Ton idée de jeu", type: "textarea", placeholder: "Un simulateur où on lance des œufs de bébés animaux, plus on va loin plus ils sont rares…" }],
    build: (v, game) =>
      `Je veux créer ce jeu Roblox (${game.name}) : ${v.idea || "(à définir avec moi)"}.\n` +
      "1) Pose-moi au maximum 3 questions importantes si quelque chose n'est pas clair. 2) Écris le concept dans NOTES.md (boucle de jeu, progression, monétisation, style). 3) Découpe tout le jeu en tâches concrètes dans ROADMAP.md (section À faire), dans un ordre logique : base jouable d'abord, puis contenu, puis polish. 4) Commence la première tâche, et continue tâche par tâche en mettant ROADMAP.md à jour. Après chaque grosse étape, fais un playtest via le MCP Roblox Studio et dis-moi où on en est.",
  },
  {
    id: "viral",
    icon: "flame",
    label: "Rendre le jeu viral",
    desc: "Idées de rétention, progression et monétisation",
    build: (v, game) =>
      `Analyse le jeu ${game.name} (code, Studio via le MCP, NOTES.md) comme un expert des jeux Roblox à succès.\n` +
      "Donne-moi les 10 améliorations qui auront le plus d'impact sur la rétention et la viralité (récompenses quotidiennes, progression, raretés, événements, social, game passes et produits de développeur éthiques, première minute de jeu…), classées par impact / effort. Ne code rien pour l'instant : ajoute-les dans ROADMAP.md (À faire) et attends que je choisisse.",
  },
  {
    id: "playtester",
    icon: "gamepad",
    label: "Tester comme un joueur",
    desc: "Playtest, captures et rapport de bugs",
    build: (v, game) =>
      `Fais un vrai test du jeu ${game.name} comme un joueur avec le MCP Roblox Studio : lance un playtest, déplace le personnage, clique sur l'interface, essaie la boucle de jeu principale, prends des captures aux moments clés et lis la console.\n` +
      "Fais-moi un rapport : ce qui marche, les bugs (avec étapes pour les reproduire), ce qui est confus ou pas fun, les problèmes d'interface sur petit écran. Ajoute chaque bug dans ROADMAP.md (À faire). Ne corrige rien sans mon accord.",
  },
  {
    id: "prepublish",
    icon: "shield",
    label: "Vérif avant publication",
    desc: "Erreurs, sécurité, sauvegarde, performances",
    build: (v, game) =>
      `Fais la checklist avant publication du jeu ${game.name} :\n` +
      "1) Erreurs et avertissements de la console pendant un playtest. 2) Sécurité : chaque RemoteEvent/RemoteFunction valide les données côté serveur, rien d'important n'est décidé par le client. 3) Sauvegarde : DataStore avec pcall, sauvegarde à la déconnexion et BindToClose, pas de perte de données. 4) Performances : nombre de pièces, scripts en boucle, fuites de connexions. 5) Interface lisible sur mobile. 6) Paramètres du jeu (Allow HTTP, API Services pour les DataStores). Donne un résultat ✅ / ⚠️ / ❌ pour chaque point, puis propose les corrections.",
  },
  {
    id: "fix",
    icon: "wrench",
    label: "Corriger les erreurs",
    desc: "Lit la console de Studio et corrige",
    build: () => window.QUICK.fix,
  },
];

// Mode Équipe : un rôle par conversation
window.TEAM_ROLES = [
  { id: "ui", name: "UI", text: "Tu t'occupes UNIQUEMENT de l'interface (ScreenGui, LocalScripts d'UI)." },
  { id: "scripts", name: "Scripts", text: "Tu t'occupes UNIQUEMENT de la logique serveur et des systèmes (src/server, src/shared, Remotes, DataStore)." },
  { id: "map", name: "Map", text: "Tu t'occupes UNIQUEMENT de la map, du terrain, des décors et de l'éclairage dans Workspace et Lighting." },
  { id: "qa", name: "Tests", text: "Tu t'occupes UNIQUEMENT de tester : playtests réguliers, lecture de la console, rapport des bugs dans ROADMAP.md. Tu ne modifies pas le code." },
];
window.teamPrompt = (role, goal, game, others) =>
  `Tu fais partie d'une équipe de ${others.length + 1} Claude qui travaillent en même temps sur le jeu ${game.name}. Ton rôle : ${role.name}. ${role.text}\n` +
  `Les autres rôles : ${others.map((o) => o.name).join(", ")}. Ne modifie jamais ce qui appartient à un autre rôle.\n` +
  `Objectif commun : ${goal || "(voir ROADMAP.md)"}.\n` +
  "Coordination : lis NOTES.md et ROADMAP.md. Dans ROADMAP.md, préfixe tes tâches par [" + role.name + "], déplace-les dans « En cours » quand tu commences et dans « Fini » quand tu as terminé. Relis ROADMAP.md régulièrement pour voir l'avancement des autres. Commence maintenant.";
