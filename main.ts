// DOCKLIGHT — Harbour Crane Arcade
// Entrypoint (Node 22). Builds the entry's deliverables into the output
// directory: a copy of the playable game, the screenshots, and a dossier
// describing the entry for the judge. Run with: node main.ts
//
// Output rules (make.fun): clear only the CONTENTS of the output directory,
// never the directory itself — in the grader it is a mount point.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));

function resolveOutputDir(): string {
  const fromEnv = process.env.OUTPUT_DIR;
  if (fromEnv) return resolve(fromEnv);
  // The grader mounts /output. Locally it may not exist; fall back to ./output.
  try {
    mkdirSync("/output", { recursive: true });
    return "/output";
  } catch {
    const local = join(ROOT, "output");
    mkdirSync(local, { recursive: true });
    return local;
  }
}

function clearContentsOnly(dir: string): void {
  // NEVER remove the directory itself — only its contents.
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function copyTree(src: string, dest: string): void {
  cpSync(src, dest, { recursive: true });
}

function countFiles(dir: string): number {
  let n = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    n += entry.isDirectory() ? countFiles(p) : 1;
  }
  return n;
}

function listPng(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".png")).sort();
}

// The brief requires 3-4 screenshots that are real renders of the game's own
// code. Refuse to build a dossier from an entry with no screenshots, and
// refuse screenshots that are empty files.
function validateScreenshots(dir: string): { files: string[]; bytes: number } {
  const files = listPng(dir);
  if (files.length < 3) {
    throw new Error(
      `need at least 3 screenshots under screenshots/, found ${files.length} — take real renders of the game first`
    );
  }
  let bytes = 0;
  for (const f of files) {
    const size = statSync(join(dir, f)).size;
    if (size < 1024) throw new Error(`screenshot ${f} is suspiciously small (${size} bytes)`);
    bytes += size;
  }
  return { files, bytes };
}

// index.html must load exactly the files that ship under game/.
function validateGameFiles(dir: string): void {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  for (const needed of ["game.js", "style.css"]) {
    if (!html.includes(needed)) throw new Error(`index.html does not load ${needed}`);
    if (!existsSync(join(dir, needed))) throw new Error(`game/${needed} missing`);
  }
  if (/https?:\/\//.test(html)) throw new Error("index.html references a network URL — the game must be fully offline");
}

function main(): void {
  const out = resolveOutputDir();
  mkdirSync(out, { recursive: true });
  clearContentsOnly(out);

  const gameDir = join(ROOT, "game");
  const shotsDir = join(ROOT, "screenshots");
  if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
    throw new Error("game/ directory missing — nothing to build");
  }
  if (!existsSync(join(gameDir, "index.html"))) {
    throw new Error("game/index.html missing — the game is not playable");
  }
  validateGameFiles(gameDir);
  const shots = validateScreenshots(shotsDir);

  copyTree(gameDir, join(out, "game"));
  if (existsSync(shotsDir)) copyTree(shotsDir, join(out, "screenshots"));

  const readme = existsSync(join(ROOT, "README.md"))
    ? readFileSync(join(ROOT, "README.md"), "utf8")
    : "";

  const dossier = {
    title: "DOCKLIGHT — Harbour Crane Arcade",
    competition: "best-arcade-game-20261201-2000",
    one_line:
      "Night-shift harbour crane arcade: grab containers off the conveyor, swing the crane, and drop them into a ship that never stops rocking.",
    controls: {
      move: "Left/Right arrows or A/D, or mouse",
      grab_drop: "Space or mouse click",
      slow_time: "S or Shift (if bought)",
      pause: "P",
      mute: "M",
      restart: "R on the game over screen",
    },
    systems: [
      "7-wide hold grid with row clears and same-type combos",
      "6 container types: timber, steel, glass, fruit, firework, ice",
      "Wind gusts that push falling containers; ship rolls on sine waves",
      "5 docks with escalating wind, waves and conveyor speed",
      "Typhoon boss ship every 5th ship: lightning, rain, drifting barge",
      "Between-ship chandlery shop with 6 permanent upgrades",
      "Hull hearts (lives), coins, high score, pause, mute",
      "WebAudio-generated sounds, canvas particles, screen shake",
    ],
    files: {
      game: countFiles(join(out, "game")),
      screenshots: existsSync(join(out, "screenshots"))
        ? countFiles(join(out, "screenshots"))
        : 0,
    },
    checks: {
      game_files_valid: true,
      screenshots: shots.files,
      screenshot_bytes: shots.bytes,
      offline: true,
    },
    readme_preview: readme.slice(0, 400),
    built_at: new Date().toISOString(),
  };

  writeFileSync(join(out, "dossier.json"), JSON.stringify(dossier, null, 2));
  console.log(`DOCKLIGHT built -> ${out}`);
  console.log(`game files: ${dossier.files.game}, screenshots: ${dossier.files.screenshots}`);
}

main();
