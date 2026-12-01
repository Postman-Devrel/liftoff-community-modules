#!/usr/bin/env node
/**
 * Tests for the contributor tooling itself (not for modules).
 * Runs validate.js against test/fixtures/modules and checks each finding code
 * shows up where it should, with a fix and a docs link.
 *
 *   npm run test:tooling
 */
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "liftoff-validate-")), "report.json");
const changed = path.join(path.dirname(out), "changed.txt");
fs.writeFileSync(changed, ["modules/good-module/content.md", "modules/broken-module/module.json", "README.md"].join("\n"));

const run = spawnSync(
  process.execPath,
  [path.join(ROOT, "scripts/validate.js"), "--json", out, "--changed-files", changed, "--pr-author", "fixture-author"],
  { env: { ...process.env, LIFTOFF_MODULES_DIR: path.join(__dirname, "fixtures/modules"), GITHUB_ACTIONS: "" }, encoding: "utf-8" }
);
const report = JSON.parse(fs.readFileSync(out, "utf-8"));
const codes = (mod) => report.findings.filter((f) => f.module === mod).map((f) => f.code);

let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ✗ ${name}\n    ${e.message}`);
  }
}

console.log("validate.js");
test("exits 1 when there are errors", () => assert.strictEqual(run.status, 1));
test("good module has no errors", () => {
  const errs = report.findings.filter((f) => f.module === "good-module" && f.level === "error");
  assert.deepStrictEqual(errs, []);
});
for (const code of [
  "schema",
  "missing-author",
  "missing-outcome",
  "stale-module-json",
  "missing-validation",
  "missing-preamble",
  "content-lint",
  "step-id-prefix",
  "missing-validator",
  "validator-export",
  "validator-points",
]) {
  test(`broken module reports ${code}`, () => assert.ok(codes("broken-module").includes(code), `got ${codes("broken-module").join(", ")}`));
}
test("good module (template copy) gets template-text warnings, not errors", () => {
  const t = report.findings.filter((f) => f.module === "good-module" && f.code === "template-text");
  assert.ok(t.length > 0 && t.every((f) => f.level === "warning"), JSON.stringify(t));
});
test("PR-level checks catch files outside modules/ and multiple modules", () => {
  const pr = codes(null);
  assert.ok(pr.includes("outside-module") && pr.includes("multiple-modules"), `got ${pr.join(", ")}`);
});
test("unknown fields are named", () =>
  assert.ok(report.findings.some((f) => f.code === "schema" && f.message.includes('"authr"'))));
test("every finding has a fix, a group and a docs link", () => {
  for (const f of report.findings) {
    assert.ok(f.fix && f.group && f.docs.includes("CONTRIBUTING.md#"), JSON.stringify(f));
  }
});

console.log("\ngenerate.js");
const gm = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/modules/good-module/module.json"), "utf-8"));
test("reads AUTHOR and OUTCOME, and leaves timing to LiftOff", () => {
  assert.deepStrictEqual(gm.contributors, [{ name: "Fixture Author", github: "fixture-author" }]);
  assert.ok(gm.outcome);
  assert.strictEqual(gm.estimatedMinutes, undefined);
});
test("prefixes step ids with the module id and numbers steps per lesson", () => {
  assert.strictEqual(gm.lessons[1].steps[0].id, "good-module-step-3-build-the-collection");
  assert.strictEqual(gm.lessons[1].steps[0].stepNumber, 1);
});

console.log("\npr-feedback.js");
const { render, MARKER } = require("../scripts/ci/pr-feedback");
const body = render(report, { author: "fixture-author", firstTime: true, collisions: { status: "ok", ids: ["broken-module"] } });
test("comment starts with the sticky marker", () => assert.ok(body.startsWith(MARKER)));
test("welcomes first-time contributors", () => assert.ok(body.includes("first LiftOff module")));
test("shows a section per group, open when it has errors", () => {
  for (const g of ["Structure", "Content quality", "Validators", "Credit"]) assert.ok(body.includes(`<b>${g}</b>`), g);
  assert.ok(body.includes("<details open><summary>❌ <b>Credit</b>"));
});
test("reports LiftOff id collisions", () => assert.ok(body.includes("Id already used in LiftOff")));
test("never pings anyone from PR-supplied text", () => {
  const pinged = render(
    { modules: ["x"], errors: 1, findings: [{ level: "error", group: "Credit", message: "hi @octocat <img>", fix: "f", docs: "" }] },
    { author: "a", firstTime: false, collisions: { status: "skipped", ids: [] } }
  );
  assert.ok(!pinged.includes("@octocat") && !pinged.includes("<img>"));
});
const clean = render({ modules: ["good-module"], errors: 0, findings: [] }, { author: "a", firstTime: false, collisions: { status: "ok", ids: [] } });
test("says everything passes when it does", () => assert.ok(clean.includes("Everything passes")));

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
