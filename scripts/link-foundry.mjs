#!/usr/bin/env node
// Symlink packages/foundry into Foundry's Data/systems/friend-computer for development.
// Usage: npm run link:foundry [-- <FoundryUserDataPath>]
// Default data path: $FOUNDRY_DATA or ~/.local/share/FoundryVTT. Never overwrites a real folder.
import { existsSync, lstatSync, mkdirSync, readlinkSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const dataPath = process.argv[2] ?? process.env.FOUNDRY_DATA ?? join(homedir(), ".local/share/FoundryVTT");
const target = resolve(dirname(fileURLToPath(import.meta.url)), "../packages/foundry");
const systems = join(dataPath, "Data", "systems");
const link = join(systems, "friend-computer");

if (!existsSync(join(dataPath, "Data"))) {
  console.error(`No Foundry Data folder at ${dataPath}. Pass the user data path as an argument.`);
  process.exit(1);
}
mkdirSync(systems, { recursive: true });

if (existsSync(link) || isSymlink(link)) {
  if (isSymlink(link) && resolve(systems, readlinkSync(link)) === target) {
    console.log(`Already linked: ${link} -> ${target}`);
    process.exit(0);
  }
  console.error(`${link} already exists and is not our link. Remove it yourself if you want to replace it.`);
  process.exit(1);
}
symlinkSync(target, link, "dir");
console.log(`Linked ${link} -> ${target}`);

function isSymlink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}
