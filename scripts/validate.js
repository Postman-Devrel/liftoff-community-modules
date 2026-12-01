#!/usr/bin/env node

/**
 * Checks community modules the same way the PR bot and LiftOff reviewers do.
 *
 *   npm test                                  every module in modules/
 *   npm test -- modules/my-module             one module
 *   node scripts/validate.js --json out.json  also write a machine-readable report (CI)
 *   --pr-author <login>                       check the AUTHOR line matches the PR opener (CI)
 *   --changed-files <file>                    newline list of paths the PR touches (CI)
 *
 * Every finding says what's wrong, how to fix it, and links to the guide.
 * Errors block the merge; warnings are advice.
 */

const fs = require("fs");
const path = require("path");
const Ajv = require("ajv");

const ROOT = path.resolve(__dirname, "..");
const MODULES_DIR = process.env.LIFTOFF_MODULES_DIR ? path.resolve(process.env.LIFTOFF_MODULES_DIR) : path.join(ROOT, "modules");
const SCHEMA_PATH = path.join(ROOT, "schema", "module-schema.json");
const LIVE_PATH = path.join(ROOT, "kit", "live-modules.json");
const { lintContent } = require(path.join(ROOT, "kit", "content-lint.js"));

const DOCS = "https://github.com/Postman-Devrel/liftoff-community-modules/blob/main/CONTRIBUTING.md";

/** Group shown in the PR comment, and the guide anchor for each finding code. */
const CODES = {
  // Structure
  "missing-module-json": ["Structure", "#generate-modulejson"],
  "invalid-json": ["Structure", "#generate-modulejson"],
  "schema": ["Structure", "#generate-modulejson"],
  "folder-id-mismatch": ["Structure", "#pick-a-module-id"],
  "missing-content": ["Structure", "#write-contentmd"],
  "stale-module-json": ["Structure", "#generate-modulejson"],
  "duplicate-id": ["Structure", "#generate-modulejson"],
  "id-collision": ["Structure", "#pick-a-module-id"],
  "step-id-prefix": ["Structure", "#generate-modulejson"],
  "outdated-tooling": ["Structure", "#updating-an-older-pull-request"],
  "outside-module": ["Structure", "#one-module-per-pull-request"],
  "multiple-modules": ["Structure", "#one-module-per-pull-request"],
  // Content
  "short-content": ["Content quality", "#write-contentmd"],
  "template-text": ["Content quality", "#write-contentmd"],
  "missing-validation": ["Content quality", "#the-validation-line"],
  "missing-preamble": ["Content quality", "#write-contentmd"],
  "missing-outcome": ["Content quality", "#summary-lines"],
  "description-length": ["Content quality", "#summary-lines"],
  "content-lint": ["Content quality", "#code-blocks"],
  "image": ["Content quality", "#images"],
  "badge": ["Content quality", "#the-badge-is-on-us"],
  // Validators
  "missing-validators-dir": ["Validators", "#validators"],
  "missing-validator": ["Validators", "#validators"],
  "validator-prefix": ["Validators", "#validators"],
  "validator-export": ["Validators", "#validators"],
  "validator-points": ["Validators", "#validators"],
  "validator-stub": ["Validators", "#validators"],
  // Credit
  "missing-author": ["Credit", "#get-credit"],
  "author-mismatch": ["Credit", "#get-credit"],
};

const ajv = new Ajv({ allErrors: true, strict: false });
const validateSchema = ajv.compile(JSON.parse(fs.readFileSync(SCHEMA_PATH, "utf-8")));
const live = fs.existsSync(LIVE_PATH) ? JSON.parse(fs.readFileSync(LIVE_PATH, "utf-8")).modules : [];

// --- args ---
const args = process.argv.slice(2);
function opt(name) {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}
const jsonOut = opt("json");
const prAuthor = opt("pr-author");
const changedFilesPath = opt("changed-files");
const only = args.filter((a) => !a.startsWith("--")).map((a) => path.basename(path.resolve(a)));

/**
 * Sentences from module-template/content.md that should never ship. Errors
 * are placeholders a learner would see as nonsense; warnings are example
 * content that's fine to keep only on purpose.
 */
const TEMPLATE_TEXT = [
  ["error", "In one or two plain sentences, say what the learner learns", "the module description"],
  ["error", "Build the main thing this module is about.", "the Part 2 intro"],
  ["error", "# My Module Title", "the title"],
  ["warning", "A Postman workspace with a collection that calls the Postman Echo API.", "the OUTCOME line"],
  ["warning", "Before you build anything, take a minute to learn where things live.", "Step 2"],
  ["warning", "Running a collection sends every request in it and checks the results in one go.", "Step 4"],
];

// --- helpers ---
function camel(id) {
  return id.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Line number (1-based) of the first line in text matching re, or undefined. */
function lineOf(text, re) {
  const test = typeof re === "function" ? re : (l) => re.test(l);
  const idx = text.split("\n").findIndex(test);
  return idx === -1 ? undefined : idx + 1;
}

/** Blanks out fenced code blocks (keeping line count) so headings inside examples are ignored. */
function stripFences(md) {
  let fence = null;
  return md
    .split("\n")
    .map((line) => {
      const m = line.match(/^\s*(`{3,})/);
      if (fence) {
        if (m && m[1].length >= fence && /^\s*`+\s*$/.test(line)) fence = null;
        return "";
      }
      if (m) {
        fence = m[1].length;
        return "";
      }
      return line;
    })
    .join("\n");
}

function schemaMessage(e) {
  // ajv 8 says instancePath ("/description"); older copies say dataPath (".description").
  const path = (e.instancePath ?? e.dataPath ?? "").replace(/^\./, "/").replace(/\./g, "/");
  const where = path || "(top level)";
  if (e.keyword === "additionalProperties") {
    return {
      message: `${where} has a field LiftOff doesn't know: "${e.params.additionalProperty}".`,
      fix: "Remove it, or check the spelling against schema/module-schema.json. If you edited module.json by hand, re-run npm run generate.",
    };
  }
  if (e.keyword === "required" && e.params.missingProperty === "contributors") {
    return null; // reported as missing-author with a better message
  }
  if (e.keyword === "maxLength" && path === "/description") {
    return null; // reported as description-length
  }
  return {
    message: `${where} ${e.message}.`,
    fix: "Fix it in content.md, then run npm run generate. Only hand-edit module.json for points, inputField and widget.",
  };
}

// --- checks ---
function checkModule(dir) {
  const findings = [];
  const add = (level, code, message, fix, file, line) =>
    findings.push({ level, code, module: dir, file: file && `modules/${dir}/${file}`, line, message, fix });
  const err = (...a) => add("error", ...a);
  const warn = (...a) => add("warning", ...a);

  const modPath = path.join(MODULES_DIR, dir);
  const contentPath = path.join(modPath, "content.md");
  const jsonPath = path.join(modPath, "module.json");
  const content = fs.existsSync(contentPath) ? fs.readFileSync(contentPath, "utf-8") : null;

  if (!content) {
    err("missing-content", "There's no content.md.", "Start with npm run new, or copy module-template/content.md into this folder.", "content.md");
  }
  if (!fs.existsSync(jsonPath)) {
    err("missing-module-json", "There's no module.json yet.", `Run: npm run generate modules/${dir}`, "module.json");
    return findings;
  }

  let mod;
  try {
    mod = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
  } catch (e) {
    err("invalid-json", `module.json isn't valid JSON (${e.message}).`, `Re-create it with: npm run generate modules/${dir}`, "module.json");
    return findings;
  }

  // Schema
  if (!validateSchema(mod)) {
    const seen = new Set();
    for (const e of validateSchema.errors) {
      const m = schemaMessage(e);
      if (!m || seen.has(m.message)) continue;
      seen.add(m.message);
      err("schema", m.message, m.fix, "module.json");
    }
  }

  if (mod.id && mod.id !== dir) {
    err("folder-id-mismatch", `The folder is "${dir}" but module.json says id "${mod.id}".`, `Rename the folder to "${mod.id}", or run npm run generate modules/${dir} to take the id from the folder.`, "module.json");
  }

  // Credit
  if (!Array.isArray(mod.contributors) || mod.contributors.length === 0) {
    err(
      "missing-author",
      "Nobody is credited for this module yet.",
      "Add **AUTHOR:** Your Name (@your-github-handle) as the first line of content.md, then run npm run generate. It's how LiftOff credits you on the module page and your contributor card.",
      "content.md",
      1
    );
  } else if (mod.contributors.some((c) => c.github === "your-github-handle")) {
    err(
      "missing-author",
      "The AUTHOR line still has the template placeholder.",
      "Replace it with your own details: **AUTHOR:** Your Name (@your-github-handle) → e.g. **AUTHOR:** Jane Doe (@janedoe), then run npm run generate.",
      "content.md",
      content ? lineOf(content, /^\*\*AUTHOR:\*\*/) : 1
    );
  } else if (prAuthor) {
    const handles = mod.contributors.map((c) => String(c.github).toLowerCase());
    if (!handles.includes(prAuthor.toLowerCase())) {
      err(
        "author-mismatch",
        `This PR was opened by @${prAuthor}, but the AUTHOR line credits ${mod.contributors.map((c) => "@" + c.github).join(", ")}.`,
        `Add yourself: **AUTHOR:** Your Name (@${prAuthor}). Co-authors can have their own AUTHOR lines.`,
        "content.md",
        content ? lineOf(content, /^\*\*AUTHOR:\*\*/) : undefined
      );
    }
  }

  // Summary fields
  if (!mod.outcome) {
    err("missing-outcome", "There's no outcome: the one sentence learners see under \"You'll build\".", "Add **OUTCOME:** <what exists at the end> near the top of content.md, then run npm run generate.", "content.md", 1);
  }
  if (typeof mod.description === "string" && mod.description.length > 300) {
    err("description-length", `The description is ${mod.description.length} characters; LiftOff shows up to about 280 on cards.`, "Trim the paragraph under the # Title to one or two plain sentences. Move setup and prerequisites into a section before Part 1 instead.", "content.md", content ? lineOf(content, /^# /) + 2 : undefined);
  }

  // Ids
  const lessons = Array.isArray(mod.lessons) ? mod.lessons : [];
  const steps = lessons.flatMap((l) => (Array.isArray(l.steps) ? l.steps : []));
  const seen = { lesson: new Set(), step: new Set(), validator: new Set() };
  for (const l of lessons) {
    if (seen.lesson.has(l.id)) err("duplicate-id", `Two lessons share the id "${l.id}".`, "Give each ## Part a different title.", "content.md");
    seen.lesson.add(l.id);
  }
  for (const s of steps) {
    if (seen.step.has(s.id)) err("duplicate-id", `Two steps share the id "${s.id}".`, "Number steps once across the whole module (Step 1, 2, 3… continuing into later parts) and give each a different title.", "content.md");
    seen.step.add(s.id);
    if (seen.validator.has(s.validatorId)) err("duplicate-id", `Two steps share the validatorId "${s.validatorId}".`, "Give each step a different title.", "content.md");
    seen.validator.add(s.validatorId);
  }
  // One finding for all of them: they share a cause and a fix.
  const unprefixed = steps.filter((s) => mod.id && s.id && !s.id.startsWith(`${mod.id}-step-`));
  if (unprefixed.length) {
    err(
      "step-id-prefix",
      `${unprefixed.length === steps.length ? "All" : unprefixed.length} step id${unprefixed.length === 1 ? "" : "s"} (e.g. "${unprefixed[0].id}") ${unprefixed.length === 1 ? "doesn't" : "don't"} start with "${mod.id}-step-". LiftOff looks steps up across every module, so ids must carry the module id.`,
      `Run npm run generate modules/${dir} to rebuild the ids.`,
      "module.json"
    );
  }

  // Made with an older copy of this repo's tooling? Then "run npm run generate"
  // only helps after the fork is updated, so say that once, up front.
  if (!mod.contributors && unprefixed.length) {
    findings.unshift({
      level: "warning",
      code: "outdated-tooling",
      module: dir,
      file: `modules/${dir}/module.json`,
      message: "This module was generated with an older version of this repo's tooling, so several checks below fail for the same reason.",
      fix: 'Update your fork first: on GitHub click "Sync fork" (or run git pull https://github.com/Postman-Devrel/liftoff-community-modules.git main), then npm install. Then add the AUTHOR and OUTCOME lines and run npm run generate. Most of the items below fix themselves.',
    });
  }

  // Collisions with live LiftOff (public modules; private ones are checked in CI)
  // A community module that's already live is this same module coming back for an update.
  const self = live.find((m) => m.id === mod.id);
  if (self && !self.fromCommunity) {
    err("id-collision", `"${mod.id}" is already a live LiftOff module.`, "Pick a new id: rename the folder and run npm run generate.", "module.json");
  }
  for (const m of live) {
    if (m === self) continue;
    for (const s of steps) {
      if (m.stepIds.includes(s.id)) err("id-collision", `Step id "${s.id}" is already used by LiftOff module "${m.id}".`, "Rename your module id so its step ids are unique.", "module.json");
      if (m.validatorIds.includes(s.validatorId)) err("id-collision", `validatorId "${s.validatorId}" is already used by LiftOff module "${m.id}".`, "Rename your module id so its validator ids are unique.", "module.json");
    }
  }

  // content.md quality
  if (content) {
    const body = content.trim();
    if (body.length < 400) {
      warn("short-content", `content.md is only ${body.length} characters.`, "Each step should be self-contained: a sentence on why, numbered instructions with exact values, and what the learner should see.", "content.md");
    }
    for (const [level, text, where] of TEMPLATE_TEXT) {
      if (!content.includes(text)) continue;
      add(
        level,
        "template-text",
        `${where[0].toUpperCase() + where.slice(1)} is still the template's example text.`,
        level === "error"
          ? "Replace it with your own words about this module."
          : "Fine to keep if it really fits your module; otherwise replace it with your own.",
        "content.md",
        lineOf(content, (l) => l.includes(text))
      );
    }
    // module.json is generated from content.md; catch "forgot to regenerate".
    const mdSteps = (stripFences(content).match(/^### Step \d+:/gm) || []).length;
    if (mdSteps !== steps.length) {
      err("stale-module-json", `content.md has ${mdSteps} steps but module.json has ${steps.length}.`, `Run npm run generate modules/${dir} after every edit to content.md.`, "module.json");
    }
    const mdLines = content.split("\n");
    const outside = stripFences(content);
    const stepHeadings = [...outside.matchAll(/^### Step (\d+):\s*(.+)$/gm)];
    stepHeadings.forEach((h, i) => {
      const start = h.index + h[0].length;
      const end = i + 1 < stepHeadings.length ? stepHeadings[i + 1].index : outside.length;
      let block = outside.slice(start, end);
      const nextPart = block.search(/^## /m);
      if (nextPart > -1) block = block.slice(0, nextPart);
      const line = mdLines.findIndex((l) => l.startsWith(h[0])) + 1 || undefined;
      if (!/\*\*Validation:\*\*/.test(block)) {
        err("missing-validation", `Step ${h[1]} ("${h[2].trim()}") has no **Validation:** line.`, 'End the step with **Validation:** <what to check in Postman>, or **Validation:** [MANUAL] <what the learner confirms> if it can\'t be checked through the Postman API.', "content.md", line);
      }
      const first = block.trim().split("\n")[0] || "";
      if (/^(\d+\.|[-*]\s|```)/.test(first.trim())) {
        warn("missing-preamble", `Step ${h[1]} ("${h[2].trim()}") jumps straight into instructions.`, "Open the step with a sentence or two on what it does and why it matters, before the numbered list.", "content.md", line);
      }
    });
    for (const w of lintContent(content)) {
      warn("content-lint", w.message, "LiftOff renders tagged code blocks as editors, request bars and tables. See docs/liftoff-reference.md → Lesson code fences.", "content.md", w.line);
    }
  }

  // Validators
  const vDir = path.join(modPath, "validators");
  if (steps.length && !fs.existsSync(vDir)) {
    err("missing-validators-dir", "There's no validators/ folder.", `Run npm run generate modules/${dir} to create a stub for every step.`, "validators");
  } else {
    let stubs = 0;
    for (const s of steps) {
      if (!s.validatorId) continue;
      if (mod.id && !s.validatorId.startsWith(`validate-${mod.id}-`)) {
        warn("validator-prefix", `validatorId "${s.validatorId}" doesn't start with "validate-${mod.id}-".`, `Run npm run generate modules/${dir} to rebuild ids.`, "module.json");
      }
      const file = path.join(vDir, `${s.validatorId}.ts`);
      if (!fs.existsSync(file)) {
        err("missing-validator", `Step "${s.title}" has no validator file validators/${s.validatorId}.ts.`, `Run npm run generate modules/${dir}; it creates missing stubs and never overwrites yours.`, `validators/${s.validatorId}.ts`);
        continue;
      }
      const src = fs.readFileSync(file, "utf-8");
      const exportName = camel(s.validatorId);
      if (!new RegExp(`export\\s+const\\s+${exportName}\\b`).test(src)) {
        err("validator-export", `validators/${s.validatorId}.ts doesn't export "${exportName}".`, `Export it as: export const ${exportName}: ValidatorFn = async (apiKey, context) => { … }`, `validators/${s.validatorId}.ts`);
      }
      if (!/pointsAwarded/.test(src)) {
        err(
          "validator-points",
          `validators/${s.validatorId}.ts never sets pointsAwarded, so LiftOff can't build it (every result needs one).`,
          `Add pointsAwarded to each result: ${s.points ?? "the step's points"} when the step passes, 0 when it fails. Example: return { success: true, message: "Found it!", pointsAwarded: ${s.points ?? 10} };`,
          `validators/${s.validatorId}.ts`
        );
      }
      if (!s.manual && /Validator not yet implemented/.test(src)) stubs++;
    }
    if (stubs) {
      warn("validator-stub", `${stubs} validator(s) are still stubs.`, "That's fine: the **Validation:** lines tell the LiftOff team what to check, and they'll write or finish the validators. If you want to write them, see the comments in each stub.", "validators");
    }
  }

  // The LiftOff team designs every badge, so one here is never used.
  if (fs.existsSync(path.join(modPath, "badge.png"))) {
    warn(
      "badge",
      "There's a badge.png, but the LiftOff team designs every module's badge, so this one won't be used.",
      "You can delete it. If you have an idea for your badge, describe it in the PR description instead.",
      "badge.png"
    );
  }
  const imgDir = path.join(modPath, "images");
  if (fs.existsSync(imgDir)) {
    for (const f of fs.readdirSync(imgDir)) {
      const full = path.join(imgDir, f);
      const ext = path.extname(f).toLowerCase();
      if (![".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
        err("image", `images/${f} isn't a supported image type.`, "Use PNG, JPG, WebP or GIF.", `images/${f}`);
        continue;
      }
      const bytes = fs.statSync(full).size;
      if (bytes > 1024 * 1024) err("image", `images/${f} is ${(bytes / 1024).toFixed(0)}KB (max 1MB).`, "Compress it, or downscale to 1024–1536px wide.", `images/${f}`);
      else if (bytes > 400 * 1024) warn("image", `images/${f} is ${(bytes / 1024).toFixed(0)}KB.`, "Aim for under 400KB so lessons load fast.", `images/${f}`);
      if (ext === ".png") {
        const size = pngSize(full);
        if (size && size.width > 2000) err("image", `images/${f} is ${size.width}px wide (max 2000px).`, "Downscale it to 1024–1536px wide.", `images/${f}`);
      }
      if (content && !content.includes(`images/${f}`)) {
        warn("image", `images/${f} isn't used in content.md.`, `Reference it as ![alt text](images/${f}), or delete it.`, `images/${f}`);
      }
    }
  }

  return findings;
}

function checkChangedFiles(file) {
  const findings = [];
  const paths = fs.readFileSync(file, "utf-8").split("\n").map((s) => s.trim()).filter(Boolean);
  const modules = new Set();
  const outside = [];
  for (const p of paths) {
    const parts = p.split("/");
    if (parts[0] === "modules" && parts.length > 2) modules.add(parts[1]);
    else outside.push(p);
  }
  if (modules.size && outside.length) {
    findings.push({
      level: "error",
      code: "outside-module",
      module: null,
      message: `This PR also changes files outside modules/: ${outside.join(", ")}.`,
      fix: "Keep module PRs to modules/<your-module-id>/ only. Open a separate PR (or an issue) for changes to tooling or docs.",
    });
  }
  if (modules.size > 1) {
    findings.push({
      level: "error",
      code: "multiple-modules",
      module: null,
      message: `This PR touches ${modules.size} modules: ${[...modules].join(", ")}.`,
      fix: "Open one pull request per module, so each can be reviewed, staged and credited on its own.",
    });
  }
  return { findings, modules: [...modules] };
}

// --- main ---
let dirs = fs.existsSync(MODULES_DIR)
  ? fs.readdirSync(MODULES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
  : [];
let findings = [];

if (changedFilesPath) {
  const changed = checkChangedFiles(changedFilesPath);
  findings.push(...changed.findings);
  // In CI only check what the PR touches; deleted folders are skipped.
  if (!only.length) dirs = dirs.filter((d) => changed.modules.includes(d));
}
if (only.length) dirs = dirs.filter((d) => only.includes(d));

for (const dir of dirs) findings.push(...checkModule(dir));

for (const f of findings) {
  const [group, anchor] = CODES[f.code] || ["Structure", ""];
  f.group = group;
  f.docs = `${DOCS}${anchor}`;
}

const errors = findings.filter((f) => f.level === "error");
const warnings = findings.filter((f) => f.level === "warning");

if (jsonOut) {
  fs.writeFileSync(
    jsonOut,
    JSON.stringify({ modules: dirs, errors: errors.length, warnings: warnings.length, findings }, null, 2) + "\n"
  );
}

if (!dirs.length && !findings.length) {
  console.log("No modules to check. Start one with: npm run new");
  process.exit(0);
}

const inCI = process.env.GITHUB_ACTIONS === "true";
for (const dir of [null, ...dirs]) {
  const mine = findings.filter((f) => f.module === dir);
  if (dir === null && !mine.length) continue;
  console.log(`\n${dir ? `📦 ${dir}` : "📋 Pull request"}`);
  if (!mine.length) console.log("  ✓ Everything looks good");
  for (const f of mine) {
    const icon = f.level === "error" ? "✗" : "⚠";
    const where = f.file ? `  (${f.file}${f.line ? `:${f.line}` : ""})` : "";
    console.log(`  ${icon} ${f.message}${where}`);
    console.log(`      → ${f.fix}`);
    if (inCI && f.file) {
      const cmd = f.level === "error" ? "error" : "warning";
      const esc = (s) => s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
      console.log(`::${cmd} file=${f.file}${f.line ? `,line=${f.line}` : ""}::${esc(`${f.message} ${f.fix}`)}`);
    }
  }
}

console.log(
  `\n${dirs.length} module(s) checked: ${errors.length} error(s), ${warnings.length} warning(s).` +
    (errors.length ? " Fix the ✗ items; ⚠ items are advice." : warnings.length ? " Nothing blocking 🎉" : " All clear 🎉")
);
process.exit(errors.length ? 1 : 0);
