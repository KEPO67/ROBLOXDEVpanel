#!/usr/bin/env node
// Nano Banana 3 — génère une image (UI, icône, texture VFX) via l'API Gemini.
// Utilisé par Claude Code depuis le Roblox Dev Panel :
//   nanobanana --prompt "Golden play button, cartoon Roblox style" --out assets/ui/play.png --transparent
// Options :
//   --prompt  <texte>      (obligatoire) description de l'image
//   --out     <fichier>    (obligatoire) chemin du PNG à écrire (dossiers créés si besoin)
//   --transparent          fond transparent (PNG)
//   --ratio   <1:1|16:9…>  format, défaut 1:1
//   --size    <1K|2K|4K>   résolution, défaut 1K
//   --ref     <image.png>  image de référence (style à suivre), répétable
// La clé est lue dans la variable d'environnement GEMINI_API_KEY.

import fs from "node:fs";
import path from "node:path";

const MODEL = process.env.NANOBANANA_MODEL || "gemini-nano-banana-3";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";

function parseArgs(argv) {
  const args = { ratio: "1:1", size: "1K", transparent: false, refs: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Valeur manquante après ${a}`);
      return argv[++i];
    };
    if (a === "--prompt") args.prompt = next();
    else if (a === "--out") args.out = next();
    else if (a === "--ratio") args.ratio = next();
    else if (a === "--size") args.size = next();
    else if (a === "--ref") args.refs.push(next());
    else if (a === "--transparent") args.transparent = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else throw new Error(`Option inconnue : ${a}`);
  }
  return args;
}

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function findImage(json) {
  if (json?.output_image?.data) return json.output_image.data;
  for (const step of json?.steps || []) {
    if (step.type !== "model_output") continue;
    for (const block of step.content || []) {
      if (block.type === "image" && block.data) return block.data;
    }
  }
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.prompt || !args.out) {
    console.log('Usage : nanobanana --prompt "..." --out fichier.png [--transparent] [--ratio 1:1] [--size 1K] [--ref image.png]');
    process.exit(args.help ? 0 : 1);
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.error("GEMINI_API_KEY manquante : ajoute ta clé dans Réglages du Roblox Dev Panel.");
    process.exit(2);
  }

  let input = args.prompt;
  if (args.refs.length) {
    input = [
      ...args.refs.map((f) => ({
        type: "image",
        mime_type: mimeFor(f),
        data: fs.readFileSync(f).toString("base64"),
      })),
      { type: "text", text: args.prompt },
    ];
  }

  const body = {
    model: MODEL,
    input,
    response_format: {
      type: "image",
      mime_type: "image/png",
      aspect_ratio: args.ratio,
      image_size: args.size,
      background: args.transparent ? "transparent" : "auto",
    },
  };

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "x-goog-api-key": key,
      "Content-Type": "application/json",
      "Api-Revision": "2026-05-20",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Erreur API Gemini (${res.status}) : ${text.slice(0, 800)}`);
    process.exit(3);
  }
  const data = findImage(JSON.parse(text));
  if (!data) {
    console.error("Aucune image dans la réponse : " + text.slice(0, 800));
    process.exit(4);
  }
  const out = path.resolve(args.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(data, "base64"));
  console.log(`OK ${out}`);
}

main().catch((err) => {
  console.error("Erreur :", err.message);
  process.exit(1);
});
