/**
 * Server-side markdown rendering for the module preview.
 *
 * Mirrors how LiftOff renders lesson markdown (react-markdown + remark-gfm with
 * custom components), so a module looks the same here as it will in the app:
 *
 *   p           -> CalloutParagraph   (**Note:** / **Tip:** / **Important:** / **Validation:**)
 *   blockquote  -> CopyableBlockquote (purple "Copy prompt" box)
 *   code        -> CopyableCode       (inline code, `icon:NAME` glyphs)
 *   pre         -> LessonCodeFence    (routes fence tags to the styled components)
 *
 * The HTML here is static; scripts/preview/page.js wires up copy buttons,
 * editable tokens, collapsing and the other interactions in the browser.
 *
 * Source of truth: liftoff/src/components/lesson/*. Keep fence routing and
 * parsing rules in step with LessonCodeFence.tsx, url-parse.ts, js-highlight.ts,
 * terminal-parse.ts and dataset-parse.ts.
 */

const { Marked } = require("marked");

// --- Small helpers ---

function esc(str) {
  if (str === undefined || str === null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** `normalizeCopyText` from CopyableBlock.tsx. */
function normalizeCopyText(text) {
  return text.trim().replace(/\r?\n+$/, "");
}

const COPY_ICON =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="copy-icon"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
const EDIT_ICON =
  '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';

/** The standard LiftOff CopyButton. `data-copy` holds the clipboard text. */
function copyButton(text, label = "Copy", extraClass = "") {
  return `<button type="button" class="copy-btn ${extraClass}" data-copy="${esc(text)}" data-label="${esc(label)}">${COPY_ICON}<span>${esc(label)}</span></button>`;
}

/** The small mono buttons used in terminal / prompt / file chrome. */
function termButton(text, label, attrs = "") {
  return `<button type="button" class="term-btn" data-copy="${esc(text)}" data-label="${esc(label)}" ${attrs}>${esc(label)}</button>`;
}

function downloadButton(filename, text, cls = "term-btn") {
  return `<button type="button" class="${cls} dl-btn" data-download="${esc(filename)}" data-content="${esc(text)}">↓ download</button>`;
}

// --- Directives (`#! key: value` lines at the top of a fence) ---

function parseDirectives(raw) {
  const directives = {};
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(/^#!\s*([a-z-]+):\s*(.*)$/i);
    if (!m) break;
    directives[m[1].toLowerCase()] = m[2].trim();
    i++;
  }
  return { directives, body: lines.slice(i).join("\n") };
}

// --- URL fence (url/url-parse.ts) ---

const METHODS = "GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS";
const URL_LINE = new RegExp(`^(?:(${METHODS})\\s+)?((?:https?:\\/\\/|\\{\\{)\\S*)$`);

function parseUrlFence(raw) {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length !== 1) return null;
  const m = lines[0].match(URL_LINE);
  if (!m) return null;
  return { method: m[1] || null, url: m[2], tokens: tokenizeUrl(m[2]) };
}

function tokenizeUrl(url) {
  const out = [];
  const add = (kind, text) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind !== "variable" && kind !== "placeholder") last.text += text;
    else out.push({ kind, text });
  };
  let i = 0;
  let state = "host";
  const scheme = url.match(/^[a-z][a-z0-9+.-]*:\/\//i);
  if (scheme) {
    add("scheme", scheme[0]);
    i = scheme[0].length;
  }
  while (i < url.length) {
    const rest = url.slice(i);
    const variable = rest.match(/^\{\{[^{}\s]*\}\}/);
    if (variable) {
      add("variable", variable[0]);
      i += variable[0].length;
      continue;
    }
    const placeholder = rest.match(/^<[^<>\s]+>/);
    if (placeholder) {
      add("placeholder", placeholder[0]);
      i += placeholder[0].length;
      continue;
    }
    const c = url[i++];
    if (state === "host") {
      if (c === "/") { add("punct", c); state = "path"; }
      else if (c === "?") { add("punct", c); state = "key"; }
      else add("host", c);
    } else if (state === "path") {
      if (c === "/") add("punct", c);
      else if (c === "?") { add("punct", c); state = "key"; }
      else add("path", c);
    } else if (state === "key") {
      if (c === "=") { add("punct", c); state = "value"; }
      else if (c === "&") add("punct", c);
      else add("key", c);
    } else {
      if (c === "&") { add("punct", c); state = "key"; }
      else add("value", c);
    }
  }
  return out;
}

function methodTone(method) {
  switch (method.toUpperCase()) {
    case "GET": return "get";
    case "POST": return "post";
    case "PUT":
    case "PATCH": return "put";
    case "DELETE": return "delete";
    default: return "other";
  }
}

function urlBlock(parsed) {
  const pill = parsed.method
    ? `<span class="url-method m-${methodTone(parsed.method)}">${esc(parsed.method.toUpperCase())}</span>`
    : `<span class="url-method m-none" aria-hidden="true">URL</span>`;
  const tokens = parsed.tokens
    .map((t) => `<span class="u-${t.kind}">${esc(t.text)}</span>${t.kind === "punct" ? "<wbr>" : ""}`)
    .join("");
  return `<figure class="url-block not-prose"><div class="url-bar">${pill}<code class="url-code">${tokens}</code>${copyButton(parsed.url, "copy", "inline")}</div></figure>`;
}

// --- Editor window for javascript / json (script/EditorBlock.tsx + js-highlight.ts) ---

const KEYWORDS = new Set(
  ("const let var function return if else for while do break continue new await async " +
    "of in typeof instanceof try catch finally throw switch case default class extends " +
    "import export from true false null undefined this delete void yield").split(" ")
);
const BUILTINS = new Set(
  "pm console JSON Math Date Promise Object Array String Number Boolean Error require module process setTimeout".split(" ")
);
const JS_TOKEN_RE = new RegExp(
  [
    "(\\/\\/[^\\n]*)",
    "(\\/\\*[\\s\\S]*?(?:\\*\\/|$))",
    "(\"(?:\\\\.|[^\"\\\\\\n])*\"?|'(?:\\\\.|[^'\\\\\\n])*'?|`(?:\\\\[\\s\\S]|[^`\\\\])*`?)",
    "(\\b\\d+(?:\\.\\d+)?\\b)",
    "([A-Za-z_$][A-Za-z0-9_$]*)",
    "(\\s+|[^\\sA-Za-z0-9_$])",
  ].join("|"),
  "g"
);

function highlightJs(source) {
  const lines = [[]];
  let prevSignificant = "";
  const push = (kind, text) => {
    text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part !== "") lines[lines.length - 1].push({ kind, text: part });
    });
  };
  const src = source.replace(/\r\n/g, "\n");
  const re = new RegExp(JS_TOKEN_RE.source, "g");
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m[0] === "") { re.lastIndex++; continue; }
    if (m[1] || m[2]) push("comment", m[0]);
    else if (m[3]) { push("string", m[0]); prevSignificant = "string"; }
    else if (m[4]) { push("number", m[0]); prevSignificant = "number"; }
    else if (m[5]) {
      const word = m[5];
      const next = src.slice(re.lastIndex).match(/^\s*(\()?/);
      const isCall = Boolean(next && next[1]);
      let kind = "text";
      if (prevSignificant === ".") kind = isCall ? "function" : "property";
      else if (KEYWORDS.has(word)) kind = "keyword";
      else if (BUILTINS.has(word)) kind = "builtin";
      else if (isCall) kind = "function";
      push(kind, word);
      prevSignificant = word;
    } else {
      push("text", m[6]);
      const trimmed = m[6].trim();
      if (trimmed) prevSignificant = trimmed.slice(-1);
    }
  }
  return lines;
}

const JSON_TOKEN_RE = new RegExp(
  [
    '("(?:\\\\.|[^"\\\\\\n])*"?)(\\s*:)?',
    "(-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b)",
    "\\b(true|false|null)\\b",
    "(\\s+|[^\\s])",
  ].join("|"),
  "g"
);

function highlightJson(source) {
  const lines = [[]];
  const push = (kind, text) => {
    text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part !== "") lines[lines.length - 1].push({ kind, text: part });
    });
  };
  const src = source.replace(/\r\n/g, "\n");
  const re = new RegExp(JSON_TOKEN_RE.source, "g");
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m[0] === "") { re.lastIndex++; continue; }
    if (m[1]) {
      push(m[2] ? "key" : "string", m[1]);
      if (m[2]) push("text", m[2]);
    } else if (m[3]) push("number", m[3]);
    else if (m[4]) push("keyword", m[4]);
    else push("text", m[5]);
  }
  return lines;
}

const EDITOR_LANGS = {
  js: { file: "script.js", badge: "JS", accent: "var(--amber)", highlight: highlightJs },
  json: { file: "body.json", badge: "{ }", accent: "var(--cyan)", highlight: highlightJson },
};
const EDITOR_COLLAPSED_LINES = 18;

function editorBlock(raw, lang) {
  const cfg = EDITOR_LANGS[lang];
  const text = normalizeCopyText(raw);
  const lines = cfg.highlight(text);
  const collapsible = lines.length > EDITOR_COLLAPSED_LINES + 4;
  const gutter = String(lines.length).length;
  const rows = lines
    .map((tokens, i) => {
      const body = tokens.length === 0
        ? "​"
        : tokens.map((t) => (t.kind === "text" ? esc(t.text) : `<span class="hl-${t.kind}">${esc(t.text)}</span>`)).join("");
      const hidden = collapsible && i >= EDITOR_COLLAPSED_LINES ? ' data-extra hidden' : "";
      return `<div class="ed-line"${hidden}><span class="ed-gutter" aria-hidden="true" style="width:calc(${gutter}ch + 1.5rem)">${i + 1}</span><span class="ed-text">${body}</span></div>`;
    })
    .join("");
  const toggle = collapsible
    ? `<button type="button" class="ed-toggle" data-collapse-toggle data-more="▼ show all ${lines.length} lines" data-less="▲ collapse">▼ show all ${lines.length} lines</button>`
    : "";
  return `<figure class="editor not-prose" style="--ed-accent:${cfg.accent}"><div class="ed-bar"><figcaption class="ed-tab"><span class="ed-badge" aria-hidden="true">${esc(cfg.badge)}</span>${cfg.file}</figcaption><span class="ed-count">${lines.length} ${lines.length === 1 ? "line" : "lines"}</span><div class="ed-copy">${copyButton(text, "copy", "inline")}</div></div><pre class="ed-pre"><code>${rows}</code></pre>${toggle}</figure>`;
}

// --- Plain code block (CopyableBlock.tsx CopyableCodeBlock) ---

const COLLAPSE_LINE_THRESHOLD = 20;

function codeBlock(raw, lang) {
  const text = normalizeCopyText(raw);
  const lineCount = text.split("\n").length;
  const cls = lang ? ` class="language-${esc(lang)}"` : "";
  const wrap = lineCount === 1 ? " wrap" : "";
  if (lineCount <= COLLAPSE_LINE_THRESHOLD) {
    return `<div class="codeblock"><div class="cb-fade"></div><div class="cb-copy">${copyButton(text)}</div><pre class="cb-pre${wrap}"><code${cls}>${esc(text)}</code></pre></div>`;
  }
  return `<div class="codeblock long"><div class="cb-fade tall"></div><div class="cb-copy">${copyButton(text)}</div><div class="cb-clip"><pre class="cb-pre"><code${cls}>${esc(text)}</code></pre><div class="cb-bottom-fade"></div></div><div class="cb-more"><button type="button" class="cb-more-btn" data-code-modal data-lines="${lineCount}">Show more (${lineCount} lines)</button></div></div>`;
}

// --- text-editable (EditableTextBlock.tsx) ---

function editableTextBlock(raw) {
  const text = raw.trim();
  const parts = text.split(/(\[[^\]]+\])/g).filter(Boolean);
  const body = parts
    .map((part) => {
      if (part.startsWith("[") && part.endsWith("]")) {
        const placeholder = part.slice(1, -1) || part;
        return `<span class="et-token"><span class="et-value is-placeholder" contenteditable="true" role="textbox" spellcheck="false" aria-label="${esc(placeholder)}" data-placeholder="${esc(placeholder)}">${esc(placeholder)}</span>${EDIT_ICON.replace('aria-hidden="true"', 'aria-hidden="true" class="et-pen"')}</span>`;
      }
      return `<span class="et-text">${esc(part)}</span>`;
    })
    .join("");
  return `<div class="boxed editable-text" data-editable-text><div class="boxed-head"><div class="boxed-label"><span>text</span><span class="boxed-pen">${EDIT_ICON}</span></div>${copyButton(text.replace(/\[([^\]]+)\]/g, "$1"), "Copy", "editable-copy")}</div><div class="et-body">${body}</div></div>`;
}

// --- json-editable (EditableJsonBlock.tsx + editable-json.ts) ---

function editableJsonBlock(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return `<div class="boxed"><pre class="boxed-pre">${esc(raw)}</pre></div>`;
  }
  const entries = Object.entries(parsed);
  const rows = entries
    .map(([key, value], i) => {
      const comma = i < entries.length - 1 ? "," : "";
      const val = typeof value === "string"
        ? `<span class="j-punct">"</span><span class="et-token"><span class="et-value is-placeholder" contenteditable="true" role="textbox" spellcheck="false" aria-label="${esc(key)}" data-placeholder="${esc(value)}">${esc(value)}</span></span><span class="j-punct">"</span>`
        : `<span class="j-raw">${esc(JSON.stringify(value))}</span>`;
      return `<div class="j-row" data-key="${esc(key)}" data-raw="${esc(JSON.stringify(value))}" data-string="${typeof value === "string"}"><span class="j-key">"${esc(key)}"</span><span class="j-punct">: </span>${val}<span class="j-punct">${comma}</span></div>`;
    })
    .join("");
  return `<div class="boxed editable-json" data-editable-json><div class="boxed-head"><div class="boxed-label"><span>json</span><span class="boxed-pen">${EDIT_ICON}</span></div>${copyButton(JSON.stringify(parsed, null, 2), "Copy", "editable-copy")}</div><div class="ej-body"><span class="j-punct">{</span>${rows}<span class="j-punct">}</span></div></div>`;
}

// --- cli-api-key (ApiKeyCommandBlock.tsx) ---

function apiKeyCommandBlock(raw) {
  const text = normalizeCopyText(raw);
  return `<div class="boxed" data-api-key-cmd data-template="${esc(text)}"><div class="boxed-head"><span class="boxed-label"><span>command</span></span>${copyButton(text)}</div><pre class="boxed-pre wrap" data-cmd-display>${esc(text)}</pre><p class="boxed-note" data-cmd-note>Connect your Postman API key in <span class="link-ish">Settings</span> first — then Copy will fill it into this command.</p></div>`;
}

// --- terminal (terminal/TerminalBlock.tsx + terminal-parse.ts) ---

const BINARIES = new Set(["postman", "gh", "git", "curl", "cat", "cd", "mkdir", "ls", "echo", "npm", "node"]);

function tokenizeCommand(cmd) {
  const parts = cmd.match(/'[^']*'|"[^"]*"|\s+|\S+/g) || [];
  const tokens = [];
  let seenBin = false;
  let subDone = false;
  for (const p of parts) {
    if (/^\s+$/.test(p)) tokens.push({ kind: "space", text: p });
    else if (/^['"]/.test(p)) tokens.push({ kind: "str", text: p });
    else if (/^(\|\||&&|\||>>?|<<|\\)$/.test(p)) {
      tokens.push({ kind: "op", text: p });
      if (p !== "\\") { seenBin = false; subDone = false; }
    } else if (/^-{1,2}[A-Za-z]/.test(p)) { tokens.push({ kind: "flag", text: p }); subDone = true; }
    else if (/^\$[A-Za-z_{]/.test(p) || /\{\{.*\}\}/.test(p) || /^\$\(/.test(p)) tokens.push({ kind: "var", text: p });
    else if (!seenBin && BINARIES.has(p)) { tokens.push({ kind: "bin", text: p }); seenBin = true; }
    else if (seenBin && !subDone && /^[a-z][a-z-]*$/.test(p)) tokens.push({ kind: "sub", text: p });
    else { tokens.push({ kind: "plain", text: p }); if (seenBin) subDone = true; }
  }
  return tokens;
}

function classifyOutput(line) {
  if (/^\s*(✓|✔|OK\b|Created |Updated |Imported |Mock generated|Logged in)/.test(line)) return "ok";
  if (/^\s*(✗|✘|Error|error:|fatal:|The provided API key is invalid)/.test(line)) return "err";
  return "plain";
}

function parseTerminal(raw) {
  const { directives, body } = parseDirectives(raw.trim());
  const src = body.split("\n");
  const lines = [];
  const commands = [];
  for (let i = 0; i < src.length; i++) {
    const line = src[i];
    if (/^\$ /.test(line)) {
      let text = line.slice(2);
      while (/\\\s*$/.test(text) && i + 1 < src.length) {
        i++;
        text += "\n" + src[i];
      }
      lines.push({ kind: "cmd", text, index: commands.length });
      commands.push(text);
    } else if (line.trim() === "") lines.push({ kind: "blank" });
    else if (/^#\s/.test(line) || line === "#") lines.push({ kind: "comment", text: line.replace(/^#\s?/, "") });
    else lines.push({ kind: "out", text: line });
  }
  return { title: directives.title || null, lines, commands };
}

function terminalBlock(raw) {
  const parsed = parseTerminal(raw);
  const title = parsed.title || "terminal";
  const total = parsed.commands.length;
  const body = parsed.lines
    .map((l) => {
      if (l.kind === "blank") return '<div class="t-line">&nbsp;</div>';
      if (l.kind === "comment") return `<div class="t-line t-comment"># ${esc(l.text)}</div>`;
      if (l.kind === "out") return `<div class="t-line t-out t-${classifyOutput(l.text)}">${esc(l.text)}</div>`;
      const toks = tokenizeCommand(l.text).map((t) => `<span class="tk-${t.kind}">${esc(t.text)}</span>`).join("");
      return `<div class="t-line t-cmd" data-cmd-index="${l.index}"><button type="button" class="t-check" data-term-check aria-label="Mark command ${l.index + 1} as run"></button><span class="t-prompt" aria-hidden="true">$</span><span class="t-cmd-text">${toks}</span>${termButton(l.text, "copy", 'data-term-copy')}</div>`;
    })
    .join("");
  const copyAll = total > 1 ? termButton(parsed.commands.join("\n"), "copy all") : "";
  return `<figure class="term not-prose" data-terminal aria-label="Terminal: ${esc(title)}"><div class="term-bar"><span class="term-dots" aria-hidden="true"><i></i><i></i><i></i></span><figcaption class="term-title">${esc(title)}</figcaption>${total ? `<span class="term-progress" data-term-progress data-total="${total}">0/${total} run</span>` : ""}${copyAll}</div><div class="term-body">${body}</div></figure>`;
}

// --- prompt (terminal/PromptBlock.tsx) ---

function promptBlock(raw) {
  const { directives, body } = parseDirectives(raw.trim());
  const src = body.replace(/\n+$/, "").split("\n");
  const sep = src.findIndex((l) => l.trim() === "---");
  const prompt = (sep === -1 ? src : src.slice(0, sep)).join("\n").trim();
  const response = sep === -1 ? [] : src.slice(sep + 1);
  const title = directives.title || "Your coding agent";
  const reply = response.length
    ? `<div class="pr-reply">${response.map((l) => `<div>${esc(l) || "&nbsp;"}</div>`).join("")}</div>`
    : "";
  return `<figure class="term not-prose" aria-label="Agent prompt: ${esc(title)}"><div class="term-bar"><span class="pr-star" aria-hidden="true">✦</span><figcaption class="term-title">${esc(title)}</figcaption>${termButton(prompt, "copy")}</div><div class="pr-body"><div class="pr-input"><span class="pr-caret" aria-hidden="true">›</span><p>${esc(prompt)}</p></div>${reply}</div><div class="term-foot">Paste this into your agent${response.length ? " · reply shown is an example, yours will differ" : ""}</div></figure>`;
}

// --- file (terminal/FileBlock.tsx) ---

function highlightYamlLine(line) {
  const m = line.match(/^(\s*-?\s*)([A-Za-z0-9_.-]+)(:)(\s.*)?$/);
  if (!m) return esc(line);
  return `${esc(m[1])}<span class="y-key">${esc(m[2])}</span><span class="y-colon">${esc(m[3])}</span><span class="y-val">${esc(m[4] || "")}</span>`;
}

function fileBlock(raw) {
  const { directives, body } = parseDirectives(raw.trim());
  const filename = directives.file || "file.txt";
  const contents = body.replace(/\n+$/, "");
  const lines = contents.split("\n");
  const isYaml = /\.ya?ml$/i.test(filename);
  const collapsible = lines.length > EDITOR_COLLAPSED_LINES + 4;
  const heredoc = `cat > ${filename} <<'EOF'\n${contents}\nEOF`;
  const rows = lines
    .map((l, i) => {
      const hidden = collapsible && i >= EDITOR_COLLAPSED_LINES ? " data-extra hidden" : "";
      return `<div class="f-line"${hidden}><span class="f-gutter" aria-hidden="true">${i + 1}</span><span class="f-text">${isYaml ? highlightYamlLine(l) : esc(l)}</span></div>`;
    })
    .join("");
  const toggle = collapsible
    ? `<button type="button" class="term-toggle" data-collapse-toggle data-more="▼ show all ${lines.length} lines" data-less="▲ collapse">▼ show all ${lines.length} lines</button>`
    : "";
  return `<figure class="term not-prose"><div class="term-bar wrap"><span class="f-icon" aria-hidden="true">▤</span><figcaption class="term-title f-name">${esc(filename)}<span class="f-count">${lines.length} lines</span></figcaption>${downloadButton(filename, contents)}${termButton(heredoc, "copy as shell command")}${termButton(contents, "copy contents")}</div><pre class="f-pre"><code>${rows}</code></pre>${toggle}</figure>`;
}

// --- dataset / sql (dataset/*.tsx + dataset-parse.ts) ---

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  const clean = rows.filter((r) => r.some((c) => c.trim() !== ""));
  return { columns: clean[0] || [], rows: clean.slice(1) };
}

function parseJsonTable(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(data) || !data.every((r) => r && typeof r === "object" && !Array.isArray(r))) return null;
  const columns = [];
  data.forEach((r) => Object.keys(r).forEach((k) => { if (!columns.includes(k)) columns.push(k); }));
  return {
    columns,
    rows: data.map((r) => columns.map((k) => (r[k] === undefined ? "" : typeof r[k] === "string" ? r[k] : JSON.stringify(r[k])))),
  };
}

function dataTable(table) {
  const head = table.columns.map((c) => `<th>${esc(c)}</th>`).join("");
  const body = table.rows.map((r) => `<tr>${table.columns.map((_, i) => `<td>${esc(r[i] || "")}</td>`).join("")}</tr>`).join("");
  return `<div class="dt-wrap"><table class="dt"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function datasetBlock(raw) {
  const { directives, body } = parseDirectives(raw.trim());
  const filename = directives.file || "data.csv";
  const content = body.replace(/^\n+/, "").replace(/\n+$/, "");
  const table = /\.json$/i.test(filename) ? parseJsonTable(content) : parseCsv(content);
  const meta = table ? `<span class="dim">${table.rows.length} rows · ${table.columns.length} columns</span>` : "";
  const source = directives.source ? `<span class="ds-source">${esc(directives.source)}</span>` : "";
  const tabs = table
    ? `<div class="ds-tabs" role="group" aria-label="Preview mode"><button type="button" class="ds-tab on" data-ds-view="table">table</button><button type="button" class="ds-tab" data-ds-view="raw">file</button></div>`
    : "";
  const tableView = table ? `<div data-ds-pane="table">${dataTable(table)}</div>` : "";
  const rawView = `<pre class="ds-raw" data-ds-pane="raw"${table ? " hidden" : ""}><code>${esc(content)}</code></pre>`;
  return `<figure class="editor not-prose" data-dataset><div class="ed-bar pad"><span class="ds-icon" aria-hidden="true">▦</span><figcaption class="ds-name">${esc(filename)} ${meta}</figcaption>${source}${tabs}${downloadButton(filename, content, "copy-btn inline")}${copyButton(content, "copy", "inline")}</div>${tableView}${rawView}</figure>`;
}

const SQL_KEYWORDS = new Set(
  "select from where and or not join left right inner outer on group by order having limit offset as with insert into values update set delete create view table distinct count sum avg min max case when then else end is null in like between asc desc union all".split(" ")
);

function highlightSqlLine(line) {
  return line
    .split(/('(?:[^']|'')*'|--.*$|\b\d+(?:\.\d+)?\b|[A-Za-z_][A-Za-z0-9_]*)/)
    .map((part) => {
      if (!part) return "";
      if (part.startsWith("--")) return `<span class="hl-comment">${esc(part)}</span>`;
      if (part.startsWith("'")) return `<span class="hl-string">${esc(part)}</span>`;
      if (/^\d/.test(part)) return `<span class="hl-number">${esc(part)}</span>`;
      if (SQL_KEYWORDS.has(part.toLowerCase())) return `<span class="hl-keyword">${esc(part)}</span>`;
      return esc(part);
    })
    .join("");
}

function sqlBlock(raw) {
  const { directives, body } = parseDirectives(raw.trim());
  const src = body.replace(/\n+$/, "").split("\n");
  const sep = src.findIndex((l) => l.trim() === "---");
  const query = (sep === -1 ? src : src.slice(0, sep)).join("\n").trim();
  const result = sep === -1 ? null : parseCsv(src.slice(sep + 1).join("\n"));
  const view = directives.view;
  const caption = view ? `<span class="dim">view · </span>${esc(view)}` : "query";
  const rows = query.split("\n").map((l, i) => `<div class="f-line"><span class="f-gutter" aria-hidden="true">${i + 1}</span><span class="f-text">${highlightSqlLine(l)}</span></div>`).join("");
  const run = result ? `<button type="button" class="sql-run" data-sql-run>▶ run</button>` : "";
  const resultPane = result
    ? `<div class="sql-result" hidden>${dataTable(result)}<div class="sql-foot">${result.rows.length} ${result.rows.length === 1 ? "row" : "rows"} returned</div></div>`
    : "";
  return `<figure class="editor not-prose" data-sql><div class="ed-bar pad"><span class="sql-badge" aria-hidden="true">SQL</span><figcaption class="ds-name">${caption}</figcaption>${run}${copyButton(query, "query", "inline")}</div><pre class="ed-pre sql"><code>${rows}</code></pre>${resultPane}</figure>`;
}

// --- Inline icons (LessonIcon.tsx) ---

const ICONS = {
  import:
    '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"/><path d="M12 3v10"/><path d="m8.5 9.5 3.5 3.5 3.5-3.5"/>',
  "agent-mode":
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5z" fill="currentColor" stroke="none"/>',
  ellipsis:
    '<circle cx="5" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
};

function inlineCode(text) {
  const m = /^icon:([a-z][a-z0-9-]*)$/.exec(text.trim());
  if (m && ICONS[m[1]]) {
    return `<svg class="lesson-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[m[1]]}</svg>`;
  }
  return `<code>${esc(text)}</code>`;
}

// --- Callouts (CalloutParagraph.tsx) ---

const CALLOUTS = {
  important: { accent: "--orange", icon: "⚡", labels: ["important"] },
  validation: { accent: "--green", icon: "🎯", labels: ["validation"] },
  tip: { accent: "--cyan", icon: "💡", labels: ["tip"] },
  note: { accent: "--purple", icon: "ℹ️", labels: ["note", "heads up"] },
};

function tokensText(tokens) {
  return (tokens || []).map((t) => (t.tokens ? tokensText(t.tokens) : t.text || "")).join("");
}

function detectCallout(tokens) {
  const first = (tokens || []).find((t) => !(t.type === "text" && !t.tokens && t.text.trim() === ""));
  if (!first || first.type !== "strong") return null;
  const label = tokensText(first.tokens).trim().replace(/:$/, "").toLowerCase();
  if (!label) return null;
  for (const [kind, cfg] of Object.entries(CALLOUTS)) {
    if (cfg.labels.includes(label)) return kind;
  }
  return null;
}

// --- Fence routing (LessonCodeFence.tsx) ---

function renderFence(raw, lang, ctx) {
  const tag = (lang || "").trim().split(/\s+/)[0];
  ctx.fences.push(tag || "(plain)");

  // Lesson descriptions render every fence as a plain CopyableCodeBlock.
  if (ctx.plainFences) return codeBlock(raw, tag);

  if (tag === "artemis-key-copy" || tag === "key-path-switch" || tag === "key-path-compact") {
    return `<div class="preview-note">LiftOff-only widget <code>${esc(tag)}</code> (Artemis module). It only renders in the app.</div>`;
  }
  if (tag === "key-path-section") {
    const { body } = parseDirectives(raw.trim());
    return ctx.renderNested(body);
  }
  if (tag === "json-editable") return editableJsonBlock(raw);
  if (tag === "text-editable" || tag === "editable") {
    const { directives, body } = parseDirectives(raw.trim());
    return editableTextBlock(directives.path ? body : raw);
  }
  if (tag === "cli-api-key") return apiKeyCommandBlock(raw);
  if (tag === "terminal") return terminalBlock(raw);
  if (tag === "prompt") return promptBlock(raw);
  if (tag === "file") return fileBlock(raw);
  if (tag === "dataset") return datasetBlock(raw);
  if (tag === "sql") return sqlBlock(raw);
  if (tag === "javascript" || tag === "js") return editorBlock(raw, "js");
  if (tag === "json") return editorBlock(raw, "json");
  if (tag === "" || tag === "text" || tag === "http" || tag === "url") {
    const parsed = parseUrlFence(raw);
    if (parsed) return urlBlock(parsed);
  }
  return codeBlock(raw, tag);
}

// --- Marked instance ---

function resolveImage(src) {
  if (!src) return "";
  if (/^https?:\/\//i.test(src)) return src;
  const fileName = src.split("/").pop() || src;
  return `/images/${encodeURIComponent(fileName)}`;
}

function createRenderer(ctx) {
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      code({ text, lang }) {
        return renderFence(text, lang, ctx);
      },
      codespan({ text }) {
        return inlineCode(text);
      },
      blockquote({ tokens }) {
        // `> **Tip:** ...` reads like a callout but LiftOff renders every
        // blockquote as a copyable agent prompt. Flag it for the author.
        const firstPara = tokens.find((t) => t.type === "paragraph");
        const lead = firstPara && firstPara.tokens && firstPara.tokens[0];
        if (lead && lead.type === "strong") ctx.quotedCallouts.push(tokensText(lead.tokens).trim());
        const body = this.parser.parse(tokens);
        return `<div class="prompt-quote"><div class="pq-copy">${copyButton("", "Copy prompt", "from-quote")}</div><blockquote>${body}</blockquote></div>`;
      },
      paragraph({ tokens }) {
        const inner = this.parser.parseInline(tokens);
        const kind = detectCallout(tokens);
        if (!kind) return `<p>${inner}</p>\n`;
        const { accent, icon } = CALLOUTS[kind];
        return `<div class="callout" style="--callout-accent:var(${accent})"><span class="callout-icon" aria-hidden="true">${icon}</span><div class="callout-body">${inner}</div></div>\n`;
      },
      link({ href, tokens }) {
        return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, text }) {
        if (href && !/^https?:\/\//i.test(href)) ctx.images.push(href.split("/").pop());
        return `<img src="${esc(resolveImage(href))}" alt="${esc(text)}" loading="lazy" class="lesson-screenshot" data-zoom>`;
      },
      // react-markdown drops raw HTML (no rehype-raw), so LiftOff never shows it.
      html({ text }) {
        ctx.droppedHtml.push(text.trim());
        return "";
      },
    },
  });
  return marked;
}

/**
 * Renders a markdown string the way a LiftOff component would.
 *
 * @param {string} md
 * @param {{ plainFences?: boolean }} [opts]  plainFences: every fence is a plain
 *   code block, as in a lesson description.
 * @returns {{ html: string, fences: string[], droppedHtml: string[] }}
 */
function renderMarkdown(md, opts = {}) {
  const ctx = { plainFences: Boolean(opts.plainFences), fences: [], droppedHtml: [], quotedCallouts: [], images: [] };
  const marked = createRenderer(ctx);
  ctx.renderNested = (body) => marked.parse(body);
  const html = md ? marked.parse(md) : "";
  return { html, fences: ctx.fences, droppedHtml: ctx.droppedHtml, quotedCallouts: ctx.quotedCallouts, images: ctx.images };
}

/** InlineMarkdown.tsx: paragraphs unwrapped, links optional. */
function renderInline(md, { linkless = false } = {}) {
  if (!md) return "";
  const ctx = { plainFences: true, fences: [], droppedHtml: [], quotedCallouts: [], images: [] };
  const marked = createRenderer(ctx);
  marked.use({
    renderer: {
      paragraph({ tokens }) {
        return this.parser.parseInline(tokens);
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        return linkless
          ? `<span class="inline-link">${inner}</span>`
          : `<a class="inline-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
      },
    },
  });
  return marked.parse(md).trim();
}

// --- content-lint (liftoff/src/lib/content-lint.ts) ---

function extractFences(md) {
  const fences = [];
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^(\s*)(`{3,})([\w-]*)/);
    if (!open) continue;
    const ticks = open[2].length;
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const close = lines[j].match(/^\s*(`{3,})\s*$/);
      if (close && close[1].length >= ticks) break;
      body.push(lines[j].replace(new RegExp(`^\\s{0,${open[1].length}}`), ""));
    }
    fences.push({ lang: open[3], body: body.join("\n").trim(), line: i + 1 });
    i = j;
  }
  return fences;
}

const PLAIN = new Set(["", "text", "txt", "plaintext"]);
const PM_API = /\bpm\.(test|expect|response|request|environment|variables|collectionVariables|globals|iterationData|datasets|sendRequest|execution|info)\b/;
const SQL_START = /^\s*(SELECT|WITH|INSERT|UPDATE|DELETE|CREATE)\b/i;
const LINT_URL_LINE = /^(?:(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+)?(?:https?:\/\/|\{\{)\S*$/;

function isJson(body) {
  if (!/^[\[{]/.test(body)) return false;
  try { JSON.parse(body); return true; } catch { return false; }
}

function lintContent(md) {
  const warnings = [];
  const warn = (rule, f, message) => warnings.push({ rule, line: f.line, message });
  for (const f of extractFences(md)) {
    const plain = PLAIN.has(f.lang);
    const lines = f.body.split("\n").filter((l) => l.trim());
    if (plain && isJson(f.body)) warn("json-untagged", f, "Valid JSON in a plain fence. Tag it ```json for the editor view.");
    if (plain && PM_API.test(f.body)) warn("script-untagged", f, "Looks like a Postman script in a plain fence. Tag it ```javascript.");
    if (plain && SQL_START.test(f.body) && /\bFROM\b|;/i.test(f.body)) warn("sql-untagged", f, "Looks like SQL in a plain fence. Tag it ```sql.");
    if (plain && lines.length > 1 && lines.every((l) => LINT_URL_LINE.test(l.trim()))) warn("url-multiple", f, "Several URLs in one fence. Use one fence per URL so each renders as a request bar.");
    if (/^(javascript|js)$/.test(f.lang) && isJson(f.body)) warn("json-as-js", f, "This is JSON, not a script. Tag it ```json.");
    if (/^(json|javascript|js)$/.test(f.lang) && /^\s*#!\s*file:/.test(f.body)) warn("file-wrong-fence", f, "A file the learner saves should use the ```dataset fence.");
    if (f.lang === "csv") warn("csv-fence", f, "Use ```dataset with `#! file: name.csv` so learners get a table and a download button.");
    if (/^(bash|sh|shell|zsh)$/.test(f.lang) && lines.length === 1 && LINT_URL_LINE.test(lines[0].trim())) warn("url-in-shell-fence", f, "A lone URL does not belong in a shell fence. Remove the language so it renders as a request bar.");
  }
  return warnings;
}

module.exports = { esc, renderMarkdown, renderInline, lintContent };
