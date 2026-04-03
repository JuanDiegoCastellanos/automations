#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const SKILL_NAME = "gitlab-api-operations";
const ROOT = process.cwd();

const FILES_TO_COPY = [
  "SKILL.md",
  "README.md",
  "QUICK_REFERENCE.md",
  "GITLAB_API_COMPREHENSIVE_GUIDE.md",
  "PRACTICAL_SCRIPTS.md"
];

const DIRS_TO_COPY = [
  "skill-features"
];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--agent") out.agent = argv[i + 1];
    if (a === "--scope") out.scope = argv[i + 1];
    if (a === "--target-dir") out.targetDir = argv[i + 1];
  }
  return out;
}

function resolveTarget({ agent, scope, targetDir }) {
  if (targetDir) return path.resolve(ROOT, targetDir);

  const home = os.homedir();
  const sc = scope || "user";

  if (agent === "cursor") {
    if (sc === "project") return path.join(ROOT, ".cursor", "skills", SKILL_NAME);
    return path.join(home, ".cursor", "skills", SKILL_NAME);
  }

  if (agent === "claude") {
    return path.join(home, ".claude", "skills", SKILL_NAME);
  }

  if (agent === "openclaw") {
    return path.join(home, ".openclaw", "skills", SKILL_NAME);
  }

  throw new Error("Agente no soportado. Usa --agent cursor|claude|openclaw o --target-dir.");
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFile(srcRel, destRoot) {
  const src = path.join(ROOT, srcRel);
  const dest = path.join(destRoot, srcRel);

  if (!fs.existsSync(src)) {
    throw new Error(`No existe archivo requerido: ${srcRel}`);
  }
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDir(srcRel, destRoot) {
  const src = path.join(ROOT, srcRel);
  const dest = path.join(destRoot, srcRel);

  if (!fs.existsSync(src)) {
    throw new Error(`No existe directorio requerido: ${srcRel}`);
  }
  fs.cpSync(src, dest, { recursive: true });
}

function writeManifest(destRoot, meta) {
  const manifest = {
    name: SKILL_NAME,
    installedAt: new Date().toISOString(),
    sourceRoot: ROOT,
    ...meta,
    files: FILES_TO_COPY,
    dirs: DIRS_TO_COPY
  };
  fs.writeFileSync(
    path.join(destRoot, "skill-install-manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const target = resolveTarget(args);

  ensureDir(target);

  for (const f of FILES_TO_COPY) {
    copyFile(f, target);
  }
  for (const d of DIRS_TO_COPY) {
    copyDir(d, target);
  }

  writeManifest(target, {
    agent: args.agent || "custom",
    scope: args.scope || "n/a",
    target
  });

  console.log(`[ok] Skill instalada en: ${target}`);
  console.log("[ok] Archivos copiados: SKILL + features + referencias extendidas");
}

main();
