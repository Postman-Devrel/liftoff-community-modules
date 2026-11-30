#!/usr/bin/env node

/**
 * Posts (or updates) the one feedback comment on a module PR, and labels it.
 * Runs from the pr-feedback workflow (workflow_run), which has a write token,
 * on the BASE branch's code. The report it reads was produced from PR code,
 * so it's treated as untrusted data: the PR number is re-checked against the
 * run's head SHA, ids are re-validated, and text is escaped before posting.
 *
 * Env: GH_TOKEN, REPO, RUN_HEAD_SHA, REPORT_DIR, LIFTOFF_TOKEN (optional), LIFTOFF_REPO
 */

const fs = require("fs");
const path = require("path");

const MARKER = "<!-- liftoff-pr-feedback -->";
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const GROUPS = ["Structure", "Content quality", "Validators", "Credit"];
const LABELS = { ready: "ready-for-review", changes: "needs-changes", first: "first-time-contributor" };

/** Neutralise anything in PR-supplied text that could ping people or inject markup. */
function esc(s) {
  return String(s ?? "")
    .replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;"))
    .replace(/@(?=[A-Za-z0-9])/g, "@​")
    .replace(/\r?\n/g, " ")
    .slice(0, 500);
}

/**
 * Builds the comment body. Pure, so test/run.js can check it.
 * collisions: { status: "ok" | "skipped" | "error", ids: string[] }
 */
function render(report, { author, firstTime, collisions }) {
  const findings = report.findings || [];
  const errors = findings.filter((f) => f.level === "error");
  const warnings = findings.filter((f) => f.level === "warning");
  const blocking = errors.length + (collisions.ids?.length || 0);
  const mods = (report.modules || []).filter((m) => ID_RE.test(m));
  const out = [MARKER];

  const hi = firstTime ? `Welcome, @${author}, and thank you for your first LiftOff module! 🎉` : `Thanks, @${author}! 🚀`;
  out.push(`## ${blocking ? "🛠️" : "✅"} LiftOff module check`, "", hi, "");

  if (!mods.length && !findings.length) {
    out.push("This PR doesn't change anything under `modules/`, so there's nothing to check.");
    return out.join("\n");
  }

  out.push(
    blocking
      ? `**${blocking} thing${blocking === 1 ? "" : "s"} to fix** before a maintainer can merge this${warnings.length ? `, plus ${warnings.length} suggestion${warnings.length === 1 ? "" : "s"}` : ""}. Each one says how. Push a fix and this comment updates itself.`
      : warnings.length
        ? `**Nothing blocking.** ${warnings.length} suggestion${warnings.length === 1 ? "" : "s"} below; take them or leave them. A maintainer will review soon.`
        : "**Everything passes.** A maintainer will review soon.",
    ""
  );
  if (mods.length) out.push(`Module${mods.length > 1 ? "s" : ""}: ${mods.map((m) => `\`${m}\``).join(", ")}`, "");

  const collisionRow =
    collisions.status === "ok"
      ? collisions.ids.length
        ? { icon: "❌", text: `Id already used in LiftOff: ${collisions.ids.map((i) => `\`${i}\``).join(", ")}. Rename the folder and run \`npm run generate\`.` }
        : { icon: "✅", text: "Module id is free in LiftOff" }
      : { icon: "⚠️", text: "Couldn't check the id against LiftOff this time; a maintainer will." };

  for (const group of GROUPS) {
    const mine = findings.filter((f) => f.group === group);
    const errs = mine.filter((f) => f.level === "error").length + (group === "Structure" && collisionRow.icon === "❌" ? 1 : 0);
    const icon = errs ? "❌" : mine.length || (group === "Structure" && collisionRow.icon === "⚠️") ? "⚠️" : "✅";
    const summary = errs ? `${errs} to fix` : mine.length ? `${mine.length} suggestion${mine.length === 1 ? "" : "s"}` : "all good";
    out.push(`<details${errs ? " open" : ""}><summary>${icon} <b>${group}</b>: ${summary}</summary>`, "");
    if (group === "Structure") out.push(`- ${collisionRow.icon} ${collisionRow.text}`);
    for (const f of mine.sort((a, b) => (a.level === b.level ? 0 : a.level === "error" ? -1 : 1))) {
      const where = f.file ? ` <sub>\`${esc(f.file)}${f.line ? `:${Number(f.line) || ""}` : ""}\`</sub>` : "";
      const docs = /^https:\/\/github\.com\//.test(f.docs || "") ? ` · [guide](${f.docs})` : "";
      out.push(`- ${f.level === "error" ? "❌" : "⚠️"} ${esc(f.message)}${where}`, `  ↳ ${esc(f.fix)}${docs}`);
    }
    if (!mine.length && group !== "Structure") out.push("- ✅ Nothing to change");
    out.push("", "</details>", "");
  }

  out.push(
    "### What happens next",
    "",
    blocking
      ? "1. Fix the ❌ items above (`npm test` shows the same list locally)\n2. A maintainer reviews the content\n3. Once merged, your module is staged in LiftOff, where the team designs its badge, then goes live with your byline and a contributor share card"
      : "1. A maintainer reviews the content (we aim for within a week)\n2. Once merged, your module is staged in LiftOff, where the team designs its badge, then goes live with your byline and a contributor share card",
    "",
    "<sub>Stuck? Reply here or [open an \"I'm stuck\" issue](../issues/new?template=stuck.yml). See [CONTRIBUTING.md](../blob/main/CONTRIBUTING.md) for the full guide. Using an AI coding agent? Point it at this comment and [AGENTS.md](../blob/main/AGENTS.md); each item above says exactly what to change.</sub>"
  );
  return out.join("\n");
}

async function gh(method, url, body, token = process.env.GH_TOKEN) {
  const res = await fetch(url.startsWith("http") ? url : `https://api.github.com${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "liftoff-community-bot",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 404 && method === "DELETE") return null;
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function liftoffCollisions(ids) {
  const token = process.env.LIFTOFF_TOKEN;
  const repo = process.env.LIFTOFF_REPO || "Postman-Devrel/liftoff";
  if (!token) return { status: "skipped", ids: [] };
  try {
    const existing = new Set();
    for (const dir of ["src/content/modules", "src/content/community-staging"]) {
      try {
        const list = await gh("GET", `/repos/${repo}/contents/${dir}`, null, token);
        for (const e of list) if (e.type === "dir") existing.add(e.name);
      } catch (e) {
        if (!String(e.message).includes("404")) throw e;
      }
    }
    return { status: "ok", ids: ids.filter((i) => existing.has(i)) };
  } catch (e) {
    console.error(`collision check failed: ${e.message}`);
    return { status: "error", ids: [] };
  }
}

async function main() {
  const { REPO, RUN_HEAD_SHA, REPORT_DIR } = process.env;
  const prNumber = parseInt(fs.readFileSync(path.join(REPORT_DIR, "pr-number.txt"), "utf-8").trim(), 10);
  if (!Number.isInteger(prNumber) || prNumber < 1) throw new Error("bad PR number in artifact");

  const pr = await gh("GET", `/repos/${REPO}/pulls/${prNumber}`);
  if (pr.head.sha !== RUN_HEAD_SHA) {
    console.log(`PR #${prNumber} head is ${pr.head.sha}, run was for ${RUN_HEAD_SHA}; a newer run will comment.`);
    return;
  }

  const report = JSON.parse(fs.readFileSync(path.join(REPORT_DIR, "report.json"), "utf-8"));
  const ids = (report.modules || []).filter((m) => ID_RE.test(m));
  // Modules already merged here are updates to themselves, not new ids.
  const newIds = [];
  for (const id of ids) {
    try {
      await gh("GET", `/repos/${REPO}/contents/modules/${id}?ref=${encodeURIComponent(pr.base.ref)}`);
    } catch {
      newIds.push(id);
    }
  }
  const collisions = await liftoffCollisions(newIds);
  const firstTime = ["FIRST_TIME_CONTRIBUTOR", "FIRST_TIMER", "NONE"].includes(pr.author_association);
  const body = render(report, { author: pr.user.login, firstTime, collisions });

  const comments = await gh("GET", `/repos/${REPO}/issues/${prNumber}/comments?per_page=100`);
  const mine = comments.find((c) => c.user.type === "Bot" && c.body.startsWith(MARKER));
  if (mine) await gh("PATCH", `/repos/${REPO}/issues/comments/${mine.id}`, { body });
  else await gh("POST", `/repos/${REPO}/issues/${prNumber}/comments`, { body });

  if (!ids.length) return;
  const blocking = report.errors > 0 || collisions.ids.length > 0;
  const add = [blocking ? LABELS.changes : LABELS.ready];
  if (firstTime) add.push(LABELS.first);
  await gh("POST", `/repos/${REPO}/issues/${prNumber}/labels`, { labels: add });
  await gh("DELETE", `/repos/${REPO}/issues/${prNumber}/labels/${blocking ? LABELS.ready : LABELS.changes}`);
  console.log(`Commented on #${prNumber} (${blocking ? "needs changes" : "ready"})`);
}

module.exports = { render, esc, MARKER };

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
