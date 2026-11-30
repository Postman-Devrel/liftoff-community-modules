#!/usr/bin/env node

/**
 * Generates module.json and validator stubs from a structured content.md file.
 *
 * Usage:
 *   node scripts/generate.js modules/my-module-name
 *   node scripts/generate.js modules/my-module-name --private
 *
 * The content.md must follow this format:
 *
 *   **AUTHOR:** Your Name (@your-github-handle)
 *   **OUTCOME:** One sentence: what the learner has built by the end.
 *   **REQUIRES:** Solo         (optional, a Postman plan: Free, Solo, Team, Enterprise)
 *   **PRIVATE**                (optional)
 *
 *   # Module Title
 *   Description paragraph(s)...
 *
 *   ## Part 1: Lesson Title
 *   Optional lesson description...
 *
 *   ### Step 1: Step Title
 *   Step instructions (full markdown)...
 *
 *   **Validation:** What the validator checks.
 *
 *   ### Step 2: Another Step
 *   ...
 *   **Validation:** [MANUAL] Learner self-reports completion.
 */

const fs = require("fs");
const path = require("path");

const COLORS = ["#FF6C37", "#8B5CF6", "#06B6D4", "#F59E0B", "#10B981", "#EC4899"];
const ICONS = ["🚀", "🔧", "🌐", "📡", "🧪", "⚡", "🎯", "🔬", "📦", "🛡️"];

function usage() {
  console.log(`
Usage: node scripts/generate.js <module-directory> [--private]

Examples:
  node scripts/generate.js modules/my-module-name
  node scripts/generate.js modules/my-module-name --private

The module directory must contain a content.md file written in the
structured authoring format (see module-template/content.md).
`);
  process.exit(1);
}

function toKebab(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const PLANS = ["free", "solo", "team", "enterprise"];

/**
 * Reads the **KEY:** value marker lines that sit above the # Title.
 * Returns the markers and the text with those lines removed.
 */
function parseMarkers(text) {
  const lines = text.split("\n");
  const firstHeading = lines.findIndex((l) => l.startsWith("# "));
  const headerEnd = firstHeading === -1 ? Math.min(lines.length, 10) : firstHeading;
  const markers = { authors: [], outcome: null, plan: null, isPrivate: false, ignored: [] };
  const kept = [];

  lines.forEach((line, idx) => {
    // **PRIVATE** may sit just under the title too, as in LiftOff's own guide.
    if (idx < Math.max(headerEnd, 5) && line.trim() === "**PRIVATE**") {
      markers.isPrivate = true;
      return;
    }
    const m = idx < headerEnd && line.match(/^\*\*([A-Z]+):\*\*\s*(.*)$/);
    if (m && !["AUTHOR", "OUTCOME", "REQUIRES"].includes(m[1])) {
      // e.g. MINUTES: the LiftOff team sets the time estimate after trying the module.
      markers.ignored.push(m[1]);
      return;
    }
    if (!m) {
      kept.push(line);
      return;
    }
    const value = m[2].trim();
    if (m[1] === "AUTHOR") {
      // "Jane Doe (@janedoe)", "Jane Doe (@janedoe) https://jane.dev", or "@janedoe"
      const a = value.match(/^(.*?)\s*\(?@([A-Za-z0-9-]+)\)?\s*(https:\/\/\S+)?$/);
      if (!a) throw new Error(`Couldn't read the AUTHOR line "${value}". Write it as: **AUTHOR:** Your Name (@your-github-handle)`);
      const author = { name: a[1].trim() || a[2], github: a[2] };
      if (a[3]) author.url = a[3];
      markers.authors.push(author);
    } else if (m[1] === "OUTCOME") {
      markers.outcome = value;
    } else if (m[1] === "REQUIRES") {
      const plan = value.toLowerCase();
      if (!PLANS.includes(plan)) throw new Error(`REQUIRES must be one of Free, Solo, Team, Enterprise, got "${value}"`);
      markers.plan = plan;
    }
  });

  return { markers, text: kept.join("\n") };
}

function parseContentMd(text) {
  const { markers, text: cleaned } = parseMarkers(text);

  const result = {
    title: "",
    description: "",
    gettingStarted: null,
    isPrivate: markers.isPrivate,
    markers,
    lessons: [],
  };

  const sectionLines = cleaned.split("\n");
  let i = 0;

  // Skip leading blank lines
  while (i < sectionLines.length && sectionLines[i].trim() === "") i++;

  // Parse H1 title
  if (i < sectionLines.length && sectionLines[i].startsWith("# ")) {
    result.title = sectionLines[i].replace(/^# /, "").trim();
    i++;
  } else {
    throw new Error("content.md must start with an H1 (# Title)");
  }

  // Collect description — everything between H1 and the first H2 or H3
  const descLines = [];
  const prePartLines = [];
  let foundFirstHeading = false;

  while (i < sectionLines.length) {
    const line = sectionLines[i];
    if (line.startsWith("## ") || line.startsWith("### ")) {
      foundFirstHeading = true;
      break;
    }
    descLines.push(line);
    i++;
  }

  // Split desc: first paragraph(s) before --- or ### become description,
  // content between a standalone ### (non-Part) and first ## Part becomes gettingStarted
  const descText = descLines.join("\n").trim();

  // Check if there's a --- separator: content before it is description,
  // standalone H3 sections after it (before first ## Part) become gettingStarted
  const hrIndex = descLines.findIndex((l) => l.trim() === "---");
  if (hrIndex >= 0) {
    result.description = descLines.slice(0, hrIndex).join("\n").trim();
  } else {
    result.description = descText;
  }

  // Check for standalone H3 sections before first ## Part (gettingStarted content)
  // These are H3s that appear before any ## Part heading
  if (foundFirstHeading && sectionLines[i] && sectionLines[i].startsWith("### ")) {
    const gsLines = [];
    while (i < sectionLines.length && !sectionLines[i].startsWith("## ")) {
      gsLines.push(sectionLines[i]);
      i++;
    }
    const gsText = gsLines.join("\n").trim();
    if (gsText) {
      result.gettingStarted = gsText;
    }
  }

  // Parse lessons (## Part N: Title) and steps (### Step N: Title)
  let currentLesson = null;
  let currentStep = null;
  let stepContentLines = [];

  function flushStep() {
    if (!currentStep) return;
    const content = stepContentLines.join("\n").trim();

    // Extract **Validation:** block
    const valMatch = content.match(/\*\*Validation:\*\*\s*([\s\S]*?)$/);
    let description = content;
    let validationText = "";
    let isManual = false;

    if (valMatch) {
      description = content.slice(0, valMatch.index).trim();
      validationText = valMatch[1].trim();
      isManual = validationText.includes("[MANUAL]");
    }

    currentStep.description = description;
    currentStep.validationHint = validationText;
    if (isManual) currentStep.manual = true;

    if (currentLesson) {
      currentLesson.steps.push(currentStep);
    }
    currentStep = null;
    stepContentLines = [];
  }

  function flushLesson() {
    flushStep();
    if (currentLesson && currentLesson.steps.length > 0) {
      result.lessons.push(currentLesson);
    }
    currentLesson = null;
  }

  while (i < sectionLines.length) {
    const line = sectionLines[i];

    // Match ## Part N: Title
    const partMatch = line.match(/^## Part (\d+):\s*(.+)$/);
    if (partMatch) {
      flushLesson();
      const partNumber = parseInt(partMatch[1], 10);
      const lessonTitle = partMatch[2].trim();
      const lessonSlug = toKebab(lessonTitle);
      currentLesson = {
        id: `lesson-${partNumber}-${lessonSlug}`,
        slug: lessonSlug,
        title: lessonTitle,
        partNumber,
        description: "",
        steps: [],
      };

      // Collect lesson description (lines between ## Part and first ### Step)
      i++;
      const lessonDescLines = [];
      while (i < sectionLines.length) {
        if (
          sectionLines[i].startsWith("### ") ||
          sectionLines[i].startsWith("## ")
        ) {
          break;
        }
        // Skip horizontal rules between parts
        if (sectionLines[i].trim() === "---") {
          i++;
          continue;
        }
        lessonDescLines.push(sectionLines[i]);
        i++;
      }
      currentLesson.description = lessonDescLines.join("\n").trim();
      continue;
    }

    // Match ### Step N: Title
    const stepMatch = line.match(/^### Step (\d+):\s*(.+)$/);
    if (stepMatch) {
      flushStep();
      const stepNumber = parseInt(stepMatch[1], 10);
      const stepTitle = stepMatch[2].trim();
      const stepSlug = toKebab(stepTitle);
      currentStep = {
        id: `step-${stepNumber}-${stepSlug}`,
        stepNumber,
        title: stepTitle,
        slug: stepSlug,
        description: "",
        points: 10,
      };
      i++;
      continue;
    }

    // Skip --- separators between parts
    if (line.trim() === "---" && !currentStep) {
      i++;
      continue;
    }

    // Accumulate step content
    if (currentStep) {
      stepContentLines.push(line);
    }

    i++;
  }

  flushLesson();

  if (result.lessons.length === 0) {
    throw new Error(
      'No lessons found. content.md must have at least one "## Part N: Title" section.'
    );
  }

  return result;
}

function buildModuleJson(moduleId, parsed, options = {}) {
  const color = options.color || COLORS[Math.floor(Math.random() * COLORS.length)];
  const icon = options.icon || ICONS[Math.floor(Math.random() * ICONS.length)];

  const module = {
    id: moduleId,
    title: parsed.title,
    description: parsed.description,
  };

  const m = parsed.markers;
  if (m.outcome) module.outcome = m.outcome;
  // No estimatedMinutes: the LiftOff team times the module during staging.

  if (parsed.gettingStarted) {
    module.gettingStarted = parsed.gettingStarted;
    module.gettingStartedTitle = "Before you start";
  }

  module.color = color;
  module.icon = icon;

  if (parsed.isPrivate || options.isPrivate) {
    module.private = true;
  }
  if (m.plan) module.requiredPlan = m.plan;
  if (m.authors.length) module.contributors = m.authors;

  module.lessons = parsed.lessons.map((lesson) => {
    const lessonObj = {
      id: lesson.id,
      slug: lesson.slug,
      title: lesson.title,
      partNumber: lesson.partNumber,
    };

    if (lesson.description) {
      lessonObj.description = lesson.description;
    }

    lessonObj.steps = lesson.steps.map((step, idx) => {
      const stepObj = {
        // Step ids are looked up across every LiftOff module, so they carry the
        // module id and the step's number across the whole module.
        id: `${moduleId}-${step.id}`,
        // LiftOff numbers steps from 1 inside each lesson.
        stepNumber: idx + 1,
        title: step.title,
        description: step.description,
        points: step.points,
        validatorId: `validate-${moduleId}-${step.slug}`,
      };

      if (step.manual) {
        stepObj.manual = true;
      }

      return stepObj;
    });

    return lessonObj;
  });

  return module;
}

function generateValidatorStub(validatorId, step, moduleId) {
  if (step.manual) {
    return `import type { ValidatorFn } from "../types";

/**
 * ${step.title}
 * Manual validation — learner self-reports completion.
 */
export const ${toCamelCase(validatorId)}: ValidatorFn = async (_apiKey, _context) => {
  return { success: true, message: "Self-verified by learner.", pointsAwarded: ${step.points} };
};
`;
  }

  return `import type { ValidatorFn } from "../types";

/**
 * ${step.title}
 * TODO: Implement validation logic.
 * Hint: ${step.validationHint || "Check that the learner completed this step."}
 */
export const ${toCamelCase(validatorId)}: ValidatorFn = async (apiKey, context) => {
  // Example: call the Postman API to verify the step
  // const workspaces = await listWorkspaces(apiKey);
  // const found = workspaces.find(ws => ws.name.includes("..."));

  // On success, return the step's points and save anything later steps need:
  // return { success: true, message: "Found it!", pointsAwarded: ${step.points}, context: { myWorkspaceId: ws.id } };

  return {
    success: false,
    message: "Validator not yet implemented — replace this stub with real logic.",
    pointsAwarded: 0,
  };
};
`;
}

function toCamelCase(str) {
  return str.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

function generateTypesFile() {
  // Kept in sync with LiftOff by the community-kit sync PR.
  return fs.readFileSync(path.resolve(__dirname, "..", "kit", "validator-types.ts"), "utf-8");
}

// --- Main ---

const args = process.argv.slice(2);
if (args.length === 0) usage();

const moduleDir = args[0];
const forcePrivate = args.includes("--private");

const fullPath = path.resolve(moduleDir);
const moduleId = path.basename(fullPath);

const contentPath = path.join(fullPath, "content.md");
if (!fs.existsSync(contentPath)) {
  console.error(`✗ No content.md found at ${contentPath}`);
  console.error(
    "  Create your content.md first, then run this script to generate module.json."
  );
  process.exit(1);
}

console.log(`\nGenerating module from ${contentPath}...\n`);

const contentText = fs.readFileSync(contentPath, "utf-8");
let parsed;
try {
  parsed = parseContentMd(contentText);
} catch (e) {
  console.error(`✗ Parse error: ${e.message}`);
  process.exit(1);
}

const moduleJson = buildModuleJson(moduleId, parsed, { isPrivate: forcePrivate });

// Check for existing module.json — don't overwrite without flag
const jsonPath = path.join(fullPath, "module.json");
if (fs.existsSync(jsonPath)) {
  const existing = fs.readFileSync(jsonPath, "utf-8");
  const existingData = JSON.parse(existing);
  // Keep hand-tuned fields that content.md doesn't describe.
  moduleJson.color = existingData.color || moduleJson.color;
  moduleJson.icon = existingData.icon || moduleJson.icon;
  if (existingData.buildsOn) moduleJson.buildsOn = existingData.buildsOn;
  if (existingData.requiresPostman === false) {
    moduleJson.requiresPostman = false;
    if (existingData.externalAccount) moduleJson.externalAccount = existingData.externalAccount;
  }
  // Points, inputs and widgets are set per step in module.json; keep them by step id.
  const oldSteps = new Map(
    (existingData.lessons || []).flatMap((l) => l.steps || []).map((st) => [st.id, st])
  );
  for (const lesson of moduleJson.lessons) {
    for (const st of lesson.steps) {
      const old = oldSteps.get(st.id);
      if (!old) continue;
      st.points = old.points ?? st.points;
      for (const key of ["inputField", "inputFields", "widget"]) {
        if (old[key]) st[key] = old[key];
      }
    }
  }
  if (!moduleJson.contributors && existingData.contributors) {
    moduleJson.contributors = existingData.contributors;
  }
  console.log(
    "  ℹ  Existing module.json found — keeping color, icon, points, inputs and widgets; regenerating structure."
  );
}

// Write module.json
fs.writeFileSync(jsonPath, JSON.stringify(moduleJson, null, 2) + "\n");
console.log(`  ✓  module.json written`);

// Generate validator stubs
const validatorsDir = path.join(fullPath, "validators");
if (!fs.existsSync(validatorsDir)) {
  fs.mkdirSync(validatorsDir, { recursive: true });
}

// Shared types always match the current kit, so refresh them every run.
const typesPath = path.join(validatorsDir, "types.ts");
fs.writeFileSync(typesPath, generateTypesFile());
console.log(`  ✓  validators/types.ts refreshed`);

let created = 0;
let skipped = 0;

for (const lesson of parsed.lessons) {
  for (const step of lesson.steps) {
    const validatorId = `validate-${moduleId}-${step.slug}`;
    const stubPath = path.join(validatorsDir, `${validatorId}.ts`);

    if (fs.existsSync(stubPath)) {
      skipped++;
      continue;
    }

    const stub = generateValidatorStub(validatorId, step, moduleId);
    fs.writeFileSync(stubPath, stub);
    created++;
  }
}

console.log(
  `  ✓  Validators: ${created} created, ${skipped} already existed`
);

// Count totals
const totalSteps = moduleJson.lessons.reduce(
  (sum, l) => sum + l.steps.length,
  0
);
const totalPoints = moduleJson.lessons.reduce(
  (sum, l) => sum + l.steps.reduce((s, st) => s + st.points, 0),
  0
);
const manualSteps = moduleJson.lessons.reduce(
  (sum, l) => sum + l.steps.filter((s) => s.manual).length,
  0
);

console.log(`
Summary:
  Module:     ${moduleJson.title} (${moduleId})
  Lessons:    ${moduleJson.lessons.length}
  Steps:      ${totalSteps} (${manualSteps} manual)
  Points:     ${totalPoints}
  Color:      ${moduleJson.color}
  Icon:       ${moduleJson.icon}
  Private:    ${moduleJson.private ? "yes" : "no"}
  Author(s):  ${(moduleJson.contributors || []).map((c) => `${c.name} (@${c.github})`).join(", ") || "⚠ none — add **AUTHOR:** Your Name (@handle) at the top of content.md"}

Next steps:
  1. Preview it:            npm run preview ${moduleDir}
  2. Check it:              npm test
  3. (Optional) Fill in the validator stubs in validators/ — the LiftOff team can do this for you
  4. Open a pull request — a bot will review it and tell you exactly what (if anything) to change
`);
if (parsed.markers.ignored.length) {
  console.log(`  ℹ  Ignored ${parsed.markers.ignored.map((k) => `**${k}:**`).join(", ")}: only AUTHOR, OUTCOME and REQUIRES are read. (Timing is set by the LiftOff team.)\n`);
}
if (!moduleJson.contributors) {
  console.log("  ⚠  No **AUTHOR:** line found. Add one at the top of content.md so you get credit in LiftOff.\n");
}
