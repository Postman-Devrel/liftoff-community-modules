/**
 * Builds the preview page: LiftOff's module overview plus one page per part
 * (lesson), switched client-side by the URL hash.
 *
 * Layout source of truth: liftoff/src/app/modules/[moduleId]/page.tsx,
 * src/components/lesson/LessonView.tsx, StepCard.tsx, LearningPathSidebar.tsx,
 * ValidateButton.tsx and src/components/auth/PostmanConnectionBar.tsx.
 */

const fs = require("fs");
const path = require("path");
const { esc, renderMarkdown, renderInline, lintContent } = require("./markdown");

const STYLES = fs.readFileSync(path.join(__dirname, "styles.css"), "utf-8");
const CLIENT = fs.readFileSync(path.join(__dirname, "client.js"), "utf-8");

// module-accent.ts: the dark hexes in module.json map to theme tokens.
const ACCENT_TOKENS = {
  "#ff6c37": "var(--orange)",
  "#8b5cf6": "var(--purple)",
  "#06b6d4": "var(--cyan)",
  "#ec4899": "var(--pink)",
  "#f59e0b": "var(--amber)",
  "#10b981": "var(--green)",
};

function moduleAccent(color) {
  const c = color || "#FF6C37";
  return ACCENT_TOKENS[c.toLowerCase()] || c;
}

/** page.tsx helpers: deepen module colours towards ink in light mode. */
function inkMix(color, pct) {
  return `light-dark(color-mix(in srgb, ${color} ${pct}%, var(--text-strong)), ${color})`;
}
const themeText = (c) => inkMix(c, 55);
const themeGraphic = (c) => inkMix(c, 75);
const themeAlpha = (c, dark, light) => `light-dark(${c}${light}, ${c}${dark})`;

function formatDuration(minutes) {
  if (!minutes) return "";
  if (minutes < 60) return `About ${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `About ${h} hr${m ? ` ${m} min` : ""}`;
}

/** page.tsx lessonSummary: first plain paragraph of a lesson intro. */
function lessonSummary(markdown) {
  if (!markdown) return null;
  const para = markdown
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !/^(#|!\[|>|```|[-*] |\d+\. |\|)/.test(p));
  return para ? para.replace(/\s*\n\s*/g, " ") : null;
}

function howItWorks(autoSteps, manualSteps, externalLabel) {
  if (externalLabel && autoSteps === 0) {
    return `You do each step on ${externalLabel}, following the instructions here, then click Done to mark it complete.`;
  }
  if (manualSteps === 0) {
    return "You do each step in Postman, then click Validate. LiftOff checks your workspace and marks the step complete.";
  }
  if (autoSteps === 0) {
    return "You follow each step's instructions, then click Done to mark it complete. These steps are self-checked.";
  }
  return `You do each step, then click Validate and LiftOff checks your work. ${manualSteps} of the ${autoSteps + manualSteps} steps can't be checked automatically, so you click Done for those.`;
}

const CHEVRON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TICK = '<svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.5 9.5 3.8" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ARROW = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';
const CHAT = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

function ring(color) {
  const r = 7;
  const c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 18 18" class="sb-ring" aria-hidden="true"><circle cx="9" cy="9" r="${r}" fill="none" stroke-width="2.5" style="stroke:var(--input-border)"/><circle cx="9" cy="9" r="${r}" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-ring style="stroke:${color};transition:stroke-dashoffset .5s"/></svg>`;
}

function pointsPill() {
  return '<div class="points-pill"><span class="n" data-points>0</span><span class="u">pts</span></div>';
}

/** PostmanConnectionBar, with an inline key form standing in for Settings. */
function connectionBar() {
  return `<div class="conn-bar-wrap" data-conn>
  <div class="conn-bar" data-conn-off>
    <div class="row">
      <div class="conn-dot"></div>
      <div style="min-width:0;flex:1">
        <p class="title">Connect a Postman API key to check your work</p>
        <p class="body">You do each step in Postman, then LiftOff uses your key to look at your workspace and confirm it's done. Connect once and it works for every module. Your key is saved in this browser and is only used to check your work in Postman.</p>
        <form class="conn-form" data-conn-form autocomplete="off">
          <input type="password" name="key" placeholder="PMAK-..." aria-label="Postman API key" spellcheck="false">
          <button type="submit">Connect key →</button>
        </form>
        <p class="conn-error" data-conn-error hidden></p>
        <div class="conn-links"><a href="https://go.postman.co/settings/me/api-keys" target="_blank" rel="noopener noreferrer">Generate a key</a><a href="https://www.postman.com/postman-account/" target="_blank" rel="noopener noreferrer">No Postman account yet?</a></div>
      </div>
    </div>
  </div>
  <div class="conn-bar connected" data-conn-on hidden>
    <div class="conn-dot"></div>
    <span class="who">Connected as <b data-conn-name></b></span>
    <button type="button" data-disconnect>Disconnect</button>
  </div>
</div>`;
}

function byline(contributors) {
  if (!contributors || !contributors.length) return "";
  const people = contributors
    .map((c, i) => {
      const gh = c.github || "";
      const href = c.url || `https://github.com/${encodeURIComponent(gh)}`;
      return `<span><a href="${esc(href)}" target="_blank" rel="noopener noreferrer"><img src="https://github.com/${encodeURIComponent(gh)}.png?size=48" alt="" width="20" height="20"><span class="name">${esc(c.name || gh)}</span><span class="gh">@${esc(gh)}</span></a>${i < contributors.length - 1 ? "," : ""}</span>`;
    })
    .join("");
  return `<p class="byline"><span class="lbl">Community module by</span>${people}</p>`;
}

function fieldsFor(step) {
  if (step.inputFields && step.inputFields.length) return step.inputFields;
  return step.inputField ? [step.inputField] : [];
}

/** content.md numbers steps across the whole module; the step id keeps that number (validator hints use it). */
function globalStepNumber(step) {
  const m = String(step.id).match(/step-(\d+)-/);
  return m ? parseInt(m[1], 10) : step.stepNumber;
}

function stepCard(step, mod, hint, collect) {
  const accent = moduleAccent(mod.color);
  const color = mod.color || "#FF6C37";
  const rendered = renderMarkdown(step.description);
  collect(step, rendered);
  const fields = fieldsFor(step)
    .map(
      (f) => `<div class="field"><label>${esc(f.label)}</label><input type="${(f.key || "").toLowerCase().includes("key") ? "password" : "text"}" autocomplete="off" data-input-key="${esc(f.key)}" placeholder="${esc(f.placeholder || "")}"></div>`
    )
    .join("");
  const hintHtml = hint
    ? `<div class="preview-hint"><b>Validator</b>${esc(hint)}</div>`
    : `<div class="preview-hint"><b>Validator</b>No <code>**Validation:**</code> block found for this step.</div>`;
  return `<div class="glass-card step-card" id="${esc(step.id)}" data-step="${esc(step.id)}" data-step-number="${globalStepNumber(step)}" data-display-number="${step.stepNumber}" data-step-points="${step.points}" data-manual="${step.manual ? "true" : "false"}" style="--accent:${accent};border-left-color:${accent}">
  <div class="row">
    <div class="step-num" data-step-num>${step.stepNumber}</div>
    <div class="step-body">
      <div class="step-head">
        <h2 class="step-title">${esc(step.title)}</h2>
        <button type="button" class="help-btn" title="In LiftOff this opens a Discord help thread for the step">${CHAT}Ask for help</button>
      </div>
      <div class="md md-step">${rendered.html}</div>
      <div class="validate-area" data-validate-area>
        ${fields}
        <button type="button" class="validate-btn" data-validate style="background:${color};box-shadow:0 4px 16px ${color}30">${step.manual ? "Done" : "Validate"}</button>
        ${step.manual ? "" : `<p class="first-time" data-first-time>First time? You'll connect Postman when you validate. It takes about a minute.</p>`}
        <div data-v-msg></div>
      </div>
      <div class="done-pill" data-done-pill hidden><span>✓</span><span>Completed · +${step.points} pts</span><button type="button" class="undo" data-undo title="Preview only: mark this step as not done">undo</button></div>
      ${hintHtml}
    </div>
  </div>
</div>`;
}

function sidebar(mod, currentSlug, totalSteps) {
  const accent = moduleAccent(mod.color);
  const parts = mod.lessons
    .map((lesson) => {
      const current = lesson.slug === currentSlug;
      const steps = lesson.steps
        .map(
          (s) => `<li><a class="sb-step" href="#/${esc(lesson.slug)}/${esc(s.id)}" data-sb-step="${esc(s.id)}"><span class="sb-ind" aria-hidden="true">${TICK}</span><span style="min-width:0">${esc(s.title)}</span></a></li>`
        )
        .join("");
      return `<li data-sb-part="${esc(lesson.slug)}">
        <div class="sb-part${current ? " current" : ""}">
          <button type="button" class="sb-chev${current ? " open" : ""}" data-sb-toggle aria-label="Toggle Part ${lesson.partNumber} steps">${CHEVRON}</button>
          <a href="#/${esc(lesson.slug)}" class="sb-link"><span class="k" data-sb-kicker style="color:${accent}">Part ${lesson.partNumber}</span><span class="t">${esc(lesson.title)}</span></a>
          <span class="sb-count" data-sb-count>0/${lesson.steps.length}</span>
          ${ring(accent)}
        </div>
        <ol class="sb-steps"${current ? "" : " hidden"}>${steps}</ol>
      </li>`;
    })
    .join("");
  return `<aside class="glass-card sidebar"><nav aria-label="${esc(mod.title)} learning path">
    <div class="sb-head"><a href="#/">${esc(mod.title)}</a>
      <div class="sb-meta"><span class="l"><span data-done-count>0</span> / ${totalSteps} steps</span><span class="r" data-module-pct>0%</span></div>
      <div class="sb-track"><div class="prog-fill" data-module-fill style="width:0%"></div></div>
    </div>
    <ol class="sb-parts">${parts}</ol>
  </nav></aside>`;
}

function lessonView(mod, lesson, index, hints, totalSteps, collect) {
  const prev = index > 0 ? mod.lessons[index - 1] : null;
  const next = index < mod.lessons.length - 1 ? mod.lessons[index + 1] : null;
  const contributors = mod.contributors && mod.contributors.length
    ? `<span class="by"> · community module by ${mod.contributors.map((c) => `@${esc(c.github)}`).join(", ")}</span>`
    : "";
  const desc = lesson.description ? renderMarkdown(lesson.description, { plainFences: true }) : null;
  if (desc) collect({ id: `${lesson.id} (lesson description)`, title: `Part ${lesson.partNumber} description` }, desc);
  const steps = lesson.steps.map((s) => stepCard(s, mod, hints[globalStepNumber(s)], collect)).join("");
  return `<section data-view="lesson" data-slug="${esc(lesson.slug)}" hidden>
  <nav class="topnav"><div class="inner w-6xl">
    <div class="left"><a href="#/" class="back-link" aria-label="Back to module">←</a>
      <div style="min-width:0"><p class="nav-kicker" style="color:${esc(mod.color)}">${esc(mod.title)}${contributors}</p>
      <h1 class="nav-title">Part ${lesson.partNumber}: ${esc(lesson.title)}</h1></div>
    </div>
    ${pointsPill()}
  </div></nav>
  <div class="lesson-grid">
    <div class="sidebar-col">${sidebar(mod, lesson.slug, totalSteps)}</div>
    <main class="lesson-main">
      ${connectionBar()}
      <div class="lesson-progress">
        <div class="prog-row"><span class="l"><span data-lesson-done>0</span> of ${lesson.steps.length} steps</span><span class="r" data-lesson-pct>0%</span></div>
        <div class="prog-track"><div class="prog-fill" data-lesson-fill style="width:0%"></div></div>
      </div>
      ${desc ? `<div class="md md-content lesson-desc">${desc.html}</div>` : ""}
      <div class="steps">${steps}</div>
      <div class="lesson-nav">
        ${prev ? `<a class="btn-ghost" href="#/${esc(prev.slug)}">← Part ${prev.partNumber}: ${esc(prev.title)}</a>` : "<div></div>"}
        ${next ? `<a class="btn-ghost" href="#/${esc(next.slug)}">Part ${next.partNumber}: ${esc(next.title)} →</a>` : `<a class="btn-ghost" href="#/">Module Overview →</a>`}
      </div>
      <div class="glass-card lesson-complete" data-lesson-complete hidden>
        <div class="emoji">🎉</div>
        <h2 class="gradient-text-rainbow">Lesson Complete!</h2>
        <p>${next ? `Ready for Part ${next.partNumber}: ${esc(next.title)}` : "You've finished all lessons in this module!"}</p>
        <div class="actions">
          ${next ? `<a class="btn-primary" href="#/${esc(next.slug)}">Next Lesson →</a>` : `<a class="btn-primary" href="#/">View Results</a>`}
          <a class="btn-ghost" href="#/">Module Overview</a>
        </div>
      </div>
    </main>
  </div>
</section>`;
}

function previewPanel(warnings, notes) {
  if (!warnings.length && !notes.length) return "";
  const items = [
    ...warnings.map((w) => `<li><span class="ln">content.md:${w.line}</span> ${esc(w.message).replace(/```(\w[\w-]*)/g, "<code>```$1</code>")} <span class="dim">(${esc(w.rule)})</span></li>`),
    ...notes.map((n) => `<li>${n}</li>`),
  ].join("");
  return `<div class="preview-panel" data-preview-panel>
  <h3><span class="pb-tag">Preview</span> ${warnings.length + notes.length} thing${warnings.length + notes.length === 1 ? "" : "s"} to check before you submit</h3>
  <div>Fence checks are the same as LiftOff's <code>lint:content</code> (warn-only). The rest are rendering differences this preview spotted.</div>
  <ul>${items}</ul>
</div>`;
}

function overview(mod, totalSteps, panel, hasBadge) {
  const color = mod.color || "#FF6C37";
  const allSteps = mod.lessons.flatMap((l) => l.steps);
  const manualSteps = allSteps.filter((s) => s.manual).length;
  const autoSteps = allSteps.length - manualSteps;
  const needs = [];
  if (mod.requiresPostman !== false) needs.push("A free Postman account and API key (connect it below)");
  if (mod.externalAccount) needs.push(`A free ${esc(mod.externalAccount.label)} account`);
  if (mod.requiredPlan && mod.requiredPlan !== "free") needs.push(`A Postman ${esc(mod.requiredPlan)} plan or higher`);
  if (mod.gettingStarted) needs.push("A few setup steps, shown below before you start");

  const facts = [
    mod.outcome ? `<dt>You'll build</dt><dd>${esc(mod.outcome)}</dd>` : "",
    `<dt>Time</dt><dd>${mod.estimatedMinutes ? `${formatDuration(mod.estimatedMinutes)} · ` : ""}${mod.lessons.length} ${mod.lessons.length === 1 ? "part" : "parts"} · ${totalSteps} steps<span class="muted"> · progress saves as you go</span></dd>`,
    `<dt>How it works</dt><dd>${esc(howItWorks(autoSteps, manualSteps, mod.requiresPostman === false && mod.externalAccount ? mod.externalAccount.label : undefined))}</dd>`,
    needs.length ? `<dt>You'll need</dt><dd><ul>${needs.map((n) => `<li>${n}</li>`).join("")}</ul></dd>` : "",
  ].join("");

  const gettingStarted = mod.gettingStarted
    ? `<div class="glass-card getting-started" data-getting-started style="border-left-color:${themeGraphic(color)};background:linear-gradient(135deg, ${color}12, transparent)">
        <div class="head"><div class="globe" style="background:${themeAlpha(color, "20", "46")};color:${themeText(color)}" aria-hidden="true">🌐</div><h2>${esc(mod.gettingStartedTitle || "Open LiftOff in Postman")}</h2></div>
        <div class="md md-content">${renderMarkdown(mod.gettingStarted).html}</div>
      </div>`
    : "";

  const lessons = mod.lessons
    .map((lesson) => {
      const summary = lessonSummary(lesson.description);
      return `<a href="#/${esc(lesson.slug)}" class="glass-card lesson-card" data-lesson-card="${esc(lesson.slug)}" style="border-left-color:${themeGraphic(color)}">
        <div class="row">
          <div class="pnum" data-pnum style="background:${themeAlpha(color, "15", "2E")};color:${themeText(color)}">P${lesson.partNumber}</div>
          <div class="mid">
            <div class="kick"><span data-kick style="color:${themeText(color)}">Part ${lesson.partNumber} · ${lesson.steps.length} steps</span><span class="chip" data-chip-done hidden style="background:color-mix(in srgb, var(--green) 10%, transparent);color:${themeText("var(--green)")}">Done</span><span class="chip" data-chip-next hidden style="background:${themeAlpha(color, "15", "2E")};color:${themeText(color)}">Start here</span></div>
            <h2>${esc(lesson.title)}</h2>
            ${summary ? `<p class="lesson-card-summary">${renderInline(summary, { linkless: true })}</p>` : ""}
          </div>
          <span class="count" data-count>0/${lesson.steps.length}</span>
        </div>
        <div class="bar"><div data-bar style="width:0%;background:${themeGraphic(color)}"></div></div>
      </a>`;
    })
    .join("");

  const icon = hasBadge
    ? `<img src="/badge.png" alt="" width="28" height="28">`
    : `<span>${esc(mod.icon || "🚀")}</span>`;

  return `<section data-view="overview">
  <nav class="topnav"><div class="inner w-3xl">
    <div class="left"><span class="back-link" aria-hidden="true">←</span>
      <h1 class="nav-title">${icon}${esc(mod.title)}</h1>
    </div>
    ${pointsPill()}
  </div></nav>
  <main class="main-3xl">
    ${panel}
    <p class="mod-desc">${renderInline(mod.description)}</p>
    ${byline(mod.contributors)}
    <dl class="glass-card facts">${facts}</dl>
    ${mod.requiresPostman === false ? "" : connectionBar()}
    <div data-gs-slot>${gettingStarted}</div>
    <div class="mod-progress">
      <div class="prog-row"><span class="l"><span data-done-count>0</span> of ${totalSteps} steps completed<span class="muted" data-on-part></span></span><span class="r" data-module-pct>0%</span></div>
      <div class="prog-track"><div class="prog-fill" data-module-fill style="width:0%"></div></div>
      <a class="start-btn" data-start-btn href="#/" style="background:${themeGraphic(color)};box-shadow:0 0 24px ${color}40"><span data-start-label>Start</span>${ARROW}</a>
    </div>
    <div class="glass-card complete-card" data-module-complete hidden style="background:linear-gradient(135deg, color-mix(in srgb, var(--orange) 8%, transparent), color-mix(in srgb, var(--purple) 8%, transparent))">
      ${hasBadge ? '<img src="/badge.png" alt="">' : `<div class="emoji">${esc(mod.icon || "🏅")}</div>`}
      <h2 class="gradient-text-rainbow">Module Complete!</h2>
      <p>You earned the ${esc(mod.title)} badge.</p>
    </div>
    <div class="lesson-list">${lessons}</div>
  </main>
</section>`;
}

/**
 * @param {object} mod      module.json
 * @param {string} contentMd content.md source (for lint and validator hints)
 * @param {Record<number,string>} hints validator hints by step number
 * @param {{ hasBadge: boolean }} opts
 */
function buildPage(mod, contentMd, hints, opts = {}) {
  const totalSteps = mod.lessons.reduce((s, l) => s + l.steps.length, 0);
  const totalPoints = mod.lessons.reduce((s, l) => s + l.steps.reduce((ss, st) => ss + (st.points || 0), 0), 0);

  // Rendering notes collected while building the step cards.
  const notes = [];
  const collect = (step, rendered) => {
    if (rendered.droppedHtml.length) {
      notes.push(`<b>${esc(step.title)}</b>: raw HTML is dropped by LiftOff (${rendered.droppedHtml.slice(0, 3).map((h) => `<code>${esc(h.slice(0, 40))}</code>`).join(", ")}). Use markdown instead.`);
    }
    const missing = (rendered.images || []).filter((name) => opts.imageExists && !opts.imageExists(decodeURIComponent(name)));
    if (missing.length) {
      notes.push(`<b>${esc(step.title)}</b>: image${missing.length === 1 ? "" : "s"} not found in the module's <code>images/</code> folder: ${missing.map((m) => `<code>${esc(m)}</code>`).join(", ")}.`);
    }
    if (rendered.quotedCallouts && rendered.quotedCallouts.length) {
      notes.push(`<b>${esc(step.title)}</b>: <code>&gt; **${esc(rendered.quotedCallouts[0])}**</code> is a blockquote, so LiftOff shows it as a copyable <i>prompt</i> box. For a tip or note, drop the <code>&gt;</code> and start the paragraph with <code>**Tip:**</code>, <code>**Note:**</code> or <code>**Important:**</code>.`);
    }
  };

  const lessonsHtml = mod.lessons.map((l, i) => lessonView(mod, l, i, hints, totalSteps, collect)).join("");
  if (!mod.contributors || !mod.contributors.length) {
    notes.unshift("<b>No author yet.</b> Add <code>**AUTHOR:** Your Name (@handle)</code> to the top of content.md and re-run generate.");
  }
  const warnings = contentMd ? lintContent(contentMd) : [];
  const panel = previewPanel(warnings, notes);
  const overviewHtml = overview(mod, totalSteps, panel, opts.hasBadge);

  const data = {
    id: mod.id,
    color: mod.color || "#FF6C37",
    totalPoints,
    lessons: mod.lessons.map((l) => ({ slug: l.slug, partNumber: l.partNumber, title: l.title, steps: l.steps.map((s) => ({ id: s.id, points: s.points, stepNumber: s.stepNumber })) })),
  };
  const issueCount = warnings.length + notes.length;

  return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Preview: ${esc(mod.title)} | LiftOff</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E🚀%3C/text%3E%3C/svg%3E">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800;900&family=Geist+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
<script>try{var t=localStorage.getItem("liftoff-preview-theme");if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
<style>${STYLES}</style>
</head>
<body>
<div class="preview-banner">
  <span class="pb-tag">Preview</span>
  <span><strong>${esc(mod.id)}</strong> as it will look in LiftOff</span>
  ${issueCount ? `<span class="pb-sep">·</span><a href="#/" class="pb-warn" data-goto-panel>${issueCount} to check</a>` : ""}
  <span class="pb-sep">·</span><button type="button" data-toggle-hints>Show validator hints</button>
  <span class="pb-sep">·</span><button type="button" class="theme-toggle" data-toggle-theme>Light mode</button>
  <span class="pb-sep">·</span><button type="button" data-reset>Reset progress</button>
  <span class="pb-sep">·</span><button type="button" onclick="location.reload()">↻ Reload</button>
</div>
${overviewHtml}
${lessonsHtml}
<script type="application/json" id="module-data">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>
<script>${CLIENT}</script>
</body>
</html>`;
}

module.exports = { buildPage };
