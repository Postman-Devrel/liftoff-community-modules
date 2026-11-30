#!/usr/bin/env node

/**
 * Starts a new community module in modules/<id>/, ready to write.
 *
 *   npm run new                       (asks for everything)
 *   npm run new -- my-module-id       (asks for the rest)
 *   npm run new -- my-module-id --title "My Title" --name "Jane Doe" --github janedoe
 *
 * It checks the id is free (in this repo and in live LiftOff), copies the
 * template content.md with your title and credit line filled in, and runs the
 * generator so module.json and validator stubs exist from the start.
 *
 * Without a terminal (AI agents, CI) it never prompts: pass every flag, or it
 * exits with a message naming the one that's missing.
 */

const fs = require("fs");
const path = require("path");
const readline = require("readline");
const { execSync, spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const MODULES_DIR = path.join(ROOT, "modules");
const TEMPLATE = path.join(ROOT, "module-template", "content.md");
const LIVE = path.join(ROOT, "kit", "live-modules.json");
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const GH_RE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

function flag(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function git(cmd) {
  try {
    return execSync(`git ${cmd}`, { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

/** Best guess at the contributor's GitHub handle: git config, then the fork's remote. */
function guessGithub() {
  const configured = git("config github.user");
  if (configured) return configured;
  const remote = git("remote get-url origin");
  const m = remote.match(/github\.com[:/]([^/]+)\/liftoff-community-modules/i);
  if (m && m[1].toLowerCase() !== "postman-devrel") return m[1];
  return "";
}

function idProblem(id) {
  if (!id) return "Pick an id, e.g. graphql-basics.";
  if (!ID_RE.test(id)) return "Use lowercase letters, numbers and single dashes, e.g. graphql-basics.";
  if (id.length > 60) return "Keep the id under 60 characters.";
  if (fs.existsSync(path.join(MODULES_DIR, id))) return `modules/${id} already exists in this repo.`;
  const live = fs.existsSync(LIVE) ? JSON.parse(fs.readFileSync(LIVE, "utf-8")).modules : [];
  if (live.some((m) => m.id === id)) return `"${id}" is already a live LiftOff module. Pick another id.`;
  return null;
}

const USAGE = 'npm run new -- <id> --title "<Title>" --name "<Your name>" --github <your-handle>';

function fail(msg) {
  console.error(`✗ ${msg}\n  Usage: ${USAGE}`);
  process.exit(1);
}

async function main() {
  const interactive = Boolean(process.stdin.isTTY);
  const rl = interactive ? readline.createInterface({ input: process.stdin, output: process.stdout }) : null;
  // Non-interactive: take the default if there is one, otherwise stop with a clear message.
  const ask = (q, def, flagName) =>
    interactive
      ? new Promise((res) => rl.question(def ? `${q} (${def}): ` : `${q}: `, (a) => res(a.trim() || def || "")))
      : def
        ? Promise.resolve(def)
        : fail(`No terminal to ask "${q}". Pass --${flagName}.`);

  console.log("\n🚀 New LiftOff community module\n");

  let id = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "";
  while (idProblem(id)) {
    if (!interactive) fail(id ? idProblem(id) : "Give the module id as the first argument.");
    if (id) console.log(`  ✗ ${idProblem(id)}`);
    id = await ask("Module id (kebab-case, e.g. graphql-basics)");
  }

  const defaultTitle = id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  const title = flag("title") || (await ask("Module title", defaultTitle, "title"));
  // Credit goes to the human contributor, so agents must pass these explicitly.
  const name = flag("name") || (await ask("Your name, as it should appear in LiftOff", interactive ? git("config user.name") : "", "name"));
  let github = (flag("github") || (await ask("Your GitHub handle", interactive ? guessGithub() : "", "github"))).replace(/^@/, "");
  while (!GH_RE.test(github)) {
    if (!interactive) fail(`"${github}" doesn't look like a GitHub handle.`);
    console.log("  ✗ That doesn't look like a GitHub handle.");
    github = (await ask("Your GitHub handle")).replace(/^@/, "");
  }
  rl?.close();

  const dir = path.join(MODULES_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  const content = fs
    .readFileSync(TEMPLATE, "utf-8")
    .replace(/^\*\*AUTHOR:\*\*.*$/m, `**AUTHOR:** ${name} (@${github})`)
    .replace(/^# .*$/m, `# ${title}`)
    .replaceAll("My Module", title);
  fs.writeFileSync(path.join(dir, "content.md"), content);

  const gen = spawnSync(process.execPath, [path.join(__dirname, "generate.js"), dir], { stdio: "pipe" });
  if (gen.status !== 0) {
    process.stdout.write(gen.stdout);
    process.stderr.write(gen.stderr);
    process.exit(gen.status || 1);
  }

  const rel = path.relative(process.cwd(), dir) || dir;
  console.log(`
✓ Created ${rel}/ with content.md, module.json and validator stubs.
  You'll be credited as ${name} (@${github}). To change that, edit the AUTHOR line in content.md.

What to do next:
  1. Write your module in ${rel}/content.md (it's the only file you have to edit)
  2. Rebuild module.json after each edit:  npm run generate ${rel}
  3. See it the way learners will:        npm run preview ${rel}
  4. Check what a reviewer would:         npm test
  5. Open a pull request. A bot reviews it and tells you exactly what to change.

Guide: CONTRIBUTING.md · Help: open an issue with the "I'm stuck" template
`);
}

main().catch((e) => {
  console.error(`✗ ${e.message}`);
  process.exit(1);
});
