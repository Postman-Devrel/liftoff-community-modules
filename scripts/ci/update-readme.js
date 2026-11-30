#!/usr/bin/env node
/**
 * Rewrites the "Community modules in LiftOff" list in README.md from
 * kit/live-modules.json. The LiftOff kit-sync PR runs this, so the list
 * updates whenever a community module goes live.
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const README = path.join(ROOT, "README.md");
const START = "<!-- community-modules:start -->";
const END = "<!-- community-modules:end -->";
const SITE = "https://quickstarts.postman.com/liftoff";

function render(modules) {
  const live = modules
    .filter((m) => m.fromCommunity && m.title)
    .sort((a, b) => (b.promotedAt || "").localeCompare(a.promotedAt || ""));
  if (!live.length) return "_Be the first!_";
  const rows = live.map((m) => {
    const who = (m.contributors || [])
      .map((c) => `[@${c.github}](${SITE}/share/contributor/${c.github}/)`)
      .join(", ");
    return `| [${m.title.replace(/\|/g, "\\|")}](${SITE}/modules/${m.id}/) | ${who} |`;
  });
  return ["| Module | Built by |", "|--------|----------|", ...rows].join("\n");
}

const { modules } = JSON.parse(fs.readFileSync(path.join(ROOT, "kit/live-modules.json"), "utf-8"));
const readme = fs.readFileSync(README, "utf-8");
const a = readme.indexOf(START);
const b = readme.indexOf(END);
if (a === -1 || b === -1) throw new Error("community-modules markers missing from README.md");
fs.writeFileSync(README, `${readme.slice(0, a + START.length)}\n${render(modules)}\n${readme.slice(b)}`);
console.log("README community list updated");

module.exports = { render };
