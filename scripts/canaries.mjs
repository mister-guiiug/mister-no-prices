#!/usr/bin/env node
/**
 * Garde-fous des canaries : sites dans `PAGES`, couverts par une règle, et
 * écriture de `canaries/statut.json` pour le popup.
 *
 *   node scripts/canaries.mjs              # vérifie + met à jour statut (sans date de run)
 *   node scripts/canaries.mjs --marquer    # pose verifieLe = maintenant (après un relevé OK)
 *   node scripts/canaries.mjs --verifier   # échoue si statut hors sync avec CANARIES
 *   node scripts/canaries.mjs --live       # relevé Firefox sur les canaries (npm run verifier:canaries)
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { CANARIES, PAGES } from "./pages.mjs";

const racine = path.resolve(import.meta.dirname, "..");
// Embarqué dans l'extension : le popup le lit pour afficher la dernière vérif.
const statutPath = path.join(racine, "extension", "canaries", "statut.json");

function chargerRegles() {
  const contexte = vm.createContext({ browser: {} });
  vm.runInContext(
    readFileSync(path.join(racine, "extension", "regles.js"), "utf8"),
    contexte,
    { filename: "regles.js" },
  );
  return {
    revision: contexte.SansPrixReglesVersion.revision,
    regles: contexte.SansPrixRegles,
  };
}

function siteCouvert(site, regles) {
  const hote = site.toLowerCase();
  return regles.some(
    (r) =>
      r.hotes.includes(hote) ||
      r.hotes.includes(`www.${hote}`) ||
      r.domaines.some((d) => hote === d || hote.endsWith(`.${d}`)),
  );
}

export function controlerCanaries() {
  const { revision, regles } = chargerRegles();
  const manquesPages = CANARIES.filter((s) => !PAGES[s]);
  const manquesRegles = CANARIES.filter((s) => !siteCouvert(s, regles));
  if (manquesPages.length) {
    throw new Error(`Canaries absents de pages.mjs : ${manquesPages.join(", ")}`);
  }
  if (manquesRegles.length) {
    throw new Error(`Canaries sans règle d'extension : ${manquesRegles.join(", ")}`);
  }
  return { revision, canaries: [...CANARIES] };
}

function lireStatut() {
  try {
    return JSON.parse(readFileSync(statutPath, "utf8"));
  } catch {
    return null;
  }
}

function ecrireStatut(base, { marquer }) {
  const precedent = lireStatut();
  const statut = {
    revision: base.revision,
    canaries: base.canaries,
    verifieLe: marquer ? new Date().toISOString() : (precedent?.verifieLe ?? null),
    doc: "docs/SITES.md#canaries",
  };
  mkdirSync(path.dirname(statutPath), { recursive: true });
  writeFileSync(statutPath, `${JSON.stringify(statut, null, 2)}\n`);
  return statut;
}

function principal() {
  const args = process.argv.slice(2);
  const base = controlerCanaries();

  if (args[0] === "--live") {
    ecrireStatut(base, { marquer: false });
    const r = spawnSync(process.execPath, [path.join(racine, "scripts", "verifier.mjs")], {
      cwd: racine,
      env: { ...process.env, SITES: CANARIES.join(",") },
      stdio: "inherit",
    });
    process.exit(r.status ?? 1);
  }

  if (args[0] === "--verifier") {
    const statut = lireStatut();
    if (!statut) {
      console.error("canaries/statut.json manquant : node scripts/canaries.mjs");
      process.exit(1);
    }
    if (JSON.stringify(statut.canaries) !== JSON.stringify(base.canaries)) {
      console.error("canaries/statut.json désaligné (liste) : node scripts/canaries.mjs");
      process.exit(1);
    }
    if (statut.revision !== base.revision) {
      console.error(
        `canaries/statut.json révision ${statut.revision} ≠ catalogue ${base.revision} : node scripts/canaries.mjs`,
      );
      process.exit(1);
    }
    console.log(`Canaries OK (${base.canaries.length}), révision ${base.revision}.`);
    return;
  }

  const statut = ecrireStatut(base, { marquer: args[0] === "--marquer" });
  console.log(
    `canaries/statut.json : ${statut.canaries.join(", ")} · rév. ${statut.revision}` +
      (statut.verifieLe ? ` · vérifié ${statut.verifieLe}` : " · pas encore relevé en live"),
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  principal();
}
