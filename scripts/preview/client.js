/* Module preview: browser-side behaviour. Inlined into the page by page.js. */
(function () {
  "use strict";

  var MOD = JSON.parse(document.getElementById("module-data").textContent);
  var PROGRESS_KEY = "liftoff-preview:" + MOD.id + ":progress";
  var KEY_KEY = "liftoff-preview:api-key";
  var USER_KEY = "liftoff-preview:user";

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function load(storage, key, fallback) {
    try { var v = storage.getItem(key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
  }
  function save(storage, key, value) {
    try { storage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
  }

  // --- State ---

  var saved = load(localStorage, PROGRESS_KEY, { completed: [], context: {} });
  var state = {
    completed: new Set(saved.completed || []),
    context: saved.context || {},
    apiKey: load(sessionStorage, KEY_KEY, ""),
    user: load(sessionStorage, USER_KEY, null),
  };

  function persist() {
    save(localStorage, PROGRESS_KEY, { completed: Array.from(state.completed), context: state.context });
  }

  var allSteps = [];
  MOD.lessons.forEach(function (l) { l.steps.forEach(function (s) { allSteps.push(s); }); });

  // --- Routing: #/ is the overview, #/<lesson-slug>[/<step-id>] a part ---

  function route() {
    var hash = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    var parts = hash.split("/");
    var slug = parts[0];
    var stepId = parts[1];
    var lesson = MOD.lessons.find(function (l) { return l.slug === slug; });
    $$("[data-view]").forEach(function (v) {
      var show = lesson ? v.dataset.slug === lesson.slug : v.dataset.view === "overview";
      v.hidden = !show;
    });
    if (lesson && stepId) {
      var el = document.getElementById(stepId);
      if (el) { el.scrollIntoView({ block: "start" }); return; }
    }
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);

  // --- Progress rendering ---

  function pct(done, total) { return total ? Math.round((done / total) * 100) : 0; }

  function render() {
    var done = allSteps.filter(function (s) { return state.completed.has(s.id); });
    var points = done.reduce(function (sum, s) { return sum + (s.points || 0); }, 0);
    var modulePct = pct(done.length, allSteps.length);
    var complete = allSteps.length > 0 && done.length === allSteps.length;

    $$("[data-points]").forEach(function (el) { el.textContent = points; });
    $$("[data-done-count]").forEach(function (el) { el.textContent = done.length; });
    $$("[data-module-pct]").forEach(function (el) { el.textContent = modulePct + "%"; });
    $$("[data-module-fill]").forEach(function (el) { el.style.width = modulePct + "%"; });

    var next = complete ? null : MOD.lessons.find(function (l) {
      return l.steps.some(function (s) { return !state.completed.has(s.id); });
    });

    // Overview: start button, "you're on", lesson cards.
    var start = $("[data-start-btn]");
    if (start) {
      start.hidden = !next;
      if (next) {
        start.href = "#/" + next.slug;
        $("[data-start-label]", start).textContent = (done.length ? "Continue" : "Start") + " Part " + next.partNumber + ": " + next.title;
      }
    }
    var onPart = $("[data-on-part]");
    if (onPart) onPart.textContent = next && done.length ? " · you're on Part " + next.partNumber + " of " + MOD.lessons.length : "";
    var completeCard = $("[data-module-complete]");
    if (completeCard) completeCard.hidden = !complete;
    var gs = $("[data-getting-started]");
    if (gs) gs.hidden = complete;

    MOD.lessons.forEach(function (lesson) {
      var lessonDone = lesson.steps.filter(function (s) { return state.completed.has(s.id); }).length;
      var total = lesson.steps.length;
      var allDone = lessonDone === total;
      var isNext = next && next.slug === lesson.slug;

      var card = $('[data-lesson-card="' + lesson.slug + '"]');
      if (card) {
        var green = "light-dark(color-mix(in srgb, var(--green) 55%, var(--text-strong)), var(--green))";
        var greenGfx = "light-dark(color-mix(in srgb, var(--green) 75%, var(--text-strong)), var(--green))";
        if (!card.dataset.baseBorder) card.dataset.baseBorder = card.style.borderLeftColor;
        card.style.borderLeftColor = allDone ? greenGfx : card.dataset.baseBorder;
        var pnum = $("[data-pnum]", card);
        if (!pnum.dataset.base) { pnum.dataset.base = pnum.getAttribute("style"); }
        if (allDone) { pnum.textContent = "✓"; pnum.setAttribute("style", "background:color-mix(in srgb, var(--green) 15%, transparent);color:" + green); }
        else { pnum.textContent = "P" + lesson.partNumber; pnum.setAttribute("style", pnum.dataset.base); }
        var kick = $("[data-kick]", card);
        if (!kick.dataset.base) kick.dataset.base = kick.style.color;
        kick.style.color = allDone ? green : kick.dataset.base;
        $("[data-chip-done]", card).hidden = !allDone;
        var chip = $("[data-chip-next]", card);
        chip.hidden = !isNext;
        chip.textContent = done.length ? "You're here" : "Start here";
        $("[data-count]", card).textContent = lessonDone + "/" + total;
        var bar = $("[data-bar]", card);
        if (!bar.dataset.base) bar.dataset.base = bar.style.background;
        bar.style.width = pct(lessonDone, total) + "%";
        bar.style.background = allDone ? greenGfx : bar.dataset.base;
      }

      // Lesson page progress + completion card.
      var view = $('[data-view="lesson"][data-slug="' + lesson.slug + '"]');
      if (view) {
        $("[data-lesson-done]", view).textContent = lessonDone;
        $("[data-lesson-pct]", view).textContent = pct(lessonDone, total) + "%";
        $("[data-lesson-fill]", view).style.width = pct(lessonDone, total) + "%";
        $("[data-lesson-complete]", view).hidden = !allDone;
      }

      // Sidebar rows (one sidebar per lesson page).
      $$('[data-sb-part="' + lesson.slug + '"]').forEach(function (row) {
        $("[data-sb-count]", row).textContent = lessonDone + "/" + total;
        var ring = $("[data-ring]", row);
        var c = 2 * Math.PI * 7;
        ring.setAttribute("stroke-dashoffset", String(c * (1 - (total ? lessonDone / total : 0))));
        if (!ring.dataset.base) ring.dataset.base = ring.style.stroke;
        ring.style.stroke = allDone ? "var(--green)" : ring.dataset.base;
        var kicker = $("[data-sb-kicker]", row);
        if (!kicker.dataset.base) kicker.dataset.base = kicker.style.color;
        kicker.style.color = allDone ? "var(--green)" : kicker.dataset.base;
      });
    });

    $$("[data-sb-step]").forEach(function (el) {
      el.classList.toggle("done", state.completed.has(el.dataset.sbStep));
    });

    // Step cards.
    $$("[data-step]").forEach(function (card) {
      var isDone = state.completed.has(card.dataset.step);
      card.classList.toggle("completed", isDone);
      card.style.borderLeftColor = isDone ? "var(--green)" : "var(--accent)";
      $("[data-step-num]", card).textContent = isDone ? "✓" : card.dataset.displayNumber;
      $("[data-validate-area]", card).hidden = isDone;
      $("[data-done-pill]", card).hidden = !isDone;
      var first = $("[data-first-time]", card);
      if (first) first.hidden = Boolean(state.apiKey);
    });

    // Connection bars.
    $$("[data-conn]").forEach(function (bar) {
      var on = Boolean(state.apiKey && state.user);
      $("[data-conn-off]", bar).hidden = on;
      $("[data-conn-on]", bar).hidden = !on;
      if (on) $("[data-conn-name]", bar).textContent = state.user.name + (state.user.email ? " (" + state.user.email + ")" : "");
    });

    // cli-api-key blocks pick up the connected key (masked on screen).
    $$("[data-api-key-cmd]").forEach(function (block) {
      var tpl = block.dataset.template;
      var has = Boolean(state.apiKey);
      var masked = has ? state.apiKey.slice(0, 8) + "••••••••" + state.apiKey.slice(-4) : null;
      $("[data-cmd-display]", block).textContent = has ? tpl.split("$POSTMAN_API_KEY").join(masked) : tpl;
      $(".copy-btn", block).dataset.copy = has ? tpl.split("$POSTMAN_API_KEY").join(state.apiKey) : tpl;
      $("[data-cmd-note]", block).textContent = has
        ? "Uses the Postman API key already connected to LiftOff. The key is masked here; Copy puts the real command on your clipboard."
        : "Connect your Postman API key in Settings first — then Copy will fill it into this command.";
    });
  }

  // --- API key connection ---

  function connect(form) {
    var input = form.querySelector("input");
    var button = form.querySelector("button");
    var error = form.parentNode.querySelector("[data-conn-error]");
    var key = input.value.trim();
    error.hidden = true;
    if (!key) { error.textContent = "Paste your Postman API key first."; error.hidden = false; return; }
    button.disabled = true;
    button.textContent = "Connecting...";
    fetch("/api/verify-key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey: key }) })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.success) {
          state.apiKey = key;
          state.user = data.user;
          save(sessionStorage, KEY_KEY, key);
          save(sessionStorage, USER_KEY, data.user);
          $$("[data-conn-form] input").forEach(function (i) { i.value = ""; });
          render();
        } else {
          error.textContent = data.message || "Connection failed.";
          error.hidden = false;
        }
      })
      .catch(function () { error.textContent = "Network error. Is the preview server still running?"; error.hidden = false; })
      .then(function () { button.disabled = false; button.textContent = "Connect key →"; });
  }

  // --- Validation ---

  function message(card, ok, text) {
    var slot = $("[data-v-msg]", card);
    slot.innerHTML = "";
    if (!text) return;
    var box = document.createElement("div");
    box.className = "v-msg " + (ok ? "ok" : "err");
    var p = document.createElement("p");
    p.textContent = text;
    box.appendChild(p);
    slot.appendChild(box);
  }

  function validate(card) {
    var button = $("[data-validate]", card);
    var manual = card.dataset.manual === "true";
    if (!manual && !state.apiKey) {
      message(card, false, "Connect your Postman API key first. The form is at the top of this page.");
      var form = $("[data-conn-form] input", card.closest("[data-view]"));
      if (form) { form.scrollIntoView({ block: "center", behavior: "smooth" }); form.focus({ preventScroll: true }); }
      return;
    }
    var inputs = {};
    $$("[data-input-key]", card).forEach(function (i) { inputs[i.dataset.inputKey] = i.value.trim(); });
    var label = button.textContent;
    button.disabled = true;
    button.textContent = manual ? "Completing..." : "Validating...";
    message(card, true, "");
    var context = Object.assign({}, state.context, { userInputs: inputs });
    fetch("/api/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: state.apiKey, stepNumber: Number(card.dataset.stepNumber), context: context }),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.context) { state.context = data.context; delete state.context.userInputs; }
        if (data.success) {
          state.completed.add(card.dataset.step);
          message(card, true, "");
        } else {
          message(card, false, data.message || "Validation failed.");
        }
        persist();
        render();
      })
      .catch(function (e) { message(card, false, "Request failed: " + e.message); })
      .then(function () { button.disabled = false; button.textContent = label; });
  }

  // --- Clipboard + download ---

  function writeClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    return Promise.resolve(fallback());
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
  }

  function editableText(block) {
    return $$(".et-body > span", block).map(function (seg) {
      if (seg.classList.contains("et-token")) {
        var v = $(".et-value", seg);
        return v.textContent.trim() || v.dataset.placeholder;
      }
      return seg.textContent;
    }).join("");
  }

  function editableJson(block) {
    var obj = {};
    $$(".j-row", block).forEach(function (row) {
      if (row.dataset.string === "true") {
        var v = $(".et-value", row);
        obj[row.dataset.key] = v.textContent.trim() || v.dataset.placeholder;
      } else {
        obj[row.dataset.key] = JSON.parse(row.dataset.raw);
      }
    });
    return JSON.stringify(obj, null, 2);
  }

  function copyText(btn) {
    if (btn.classList.contains("from-quote")) {
      var quote = btn.closest(".prompt-quote").querySelector("blockquote");
      var raw = quote.innerText.replace(/^[“”"]+|[“”"]+$/g, "");
      return raw.replace(/^\s*(?:Agent Mode Prompt|Claude Prompt|Prompt):\s*/i, "").trim().replace(/\r?\n+$/, "");
    }
    if (btn.classList.contains("editable-copy")) {
      var text = btn.closest("[data-editable-text]");
      if (text) return editableText(text);
      var json = btn.closest("[data-editable-json]");
      if (json) return editableJson(json);
    }
    return btn.dataset.copy || "";
  }

  function flashCopied(btn) {
    var span = btn.querySelector("span");
    if (btn.classList.contains("copy-btn")) {
      btn.classList.add("copied");
      if (span) span.textContent = "Copied!";
      setTimeout(function () { btn.classList.remove("copied"); if (span) span.textContent = btn.dataset.label; }, 2000);
    } else {
      btn.textContent = "✓ copied";
      setTimeout(function () { btn.textContent = btn.dataset.label; }, 1600);
    }
  }

  function download(btn) {
    var blob = new Blob([btn.dataset.content], { type: "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = btn.dataset.download;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  // --- Overlays (code modal, image zoom) ---

  function openModal(html) {
    var wrap = document.createElement("div");
    wrap.innerHTML = html;
    var node = wrap.firstElementChild;
    document.body.appendChild(node);
    var overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function close() { node.remove(); document.body.style.overflow = overflow; document.removeEventListener("keydown", onKey); }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    node.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]") || e.target === node || e.target.classList.contains("modal-bg")) close();
    });
    return node;
  }

  function escHtml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // --- Event delegation ---

  document.addEventListener("submit", function (e) {
    var form = e.target.closest("[data-conn-form]");
    if (form) { e.preventDefault(); connect(form); }
  });

  document.addEventListener("click", function (e) {
    var t = e.target;
    var el;

    if ((el = t.closest("[data-validate]"))) return validate(el.closest("[data-step]"));
    if ((el = t.closest("[data-undo]"))) {
      state.completed.delete(el.closest("[data-step]").dataset.step);
      persist();
      return render();
    }
    if (t.closest("[data-disconnect]")) {
      state.apiKey = "";
      state.user = null;
      try { sessionStorage.removeItem(KEY_KEY); sessionStorage.removeItem(USER_KEY); } catch (err) { /* ignore */ }
      return render();
    }

    if ((el = t.closest("[data-download]"))) return download(el);
    if ((el = t.closest("[data-copy]"))) {
      e.preventDefault();
      return writeClipboard(copyText(el)).then(function (ok) { if (ok !== false) flashCopied(el); });
    }

    if ((el = t.closest("[data-collapse-toggle]"))) {
      var fig = el.closest("figure");
      var extra = $$("[data-extra]", fig);
      var expand = extra.length && extra[0].hidden;
      extra.forEach(function (x) { x.hidden = !expand; });
      el.textContent = expand ? el.dataset.less : el.dataset.more;
      return;
    }

    if ((el = t.closest("[data-code-modal]"))) {
      var code = el.closest(".codeblock").querySelector("pre").textContent;
      var lines = el.dataset.lines;
      return openModal('<div class="modal" role="dialog" aria-modal="true" aria-label="Code snippet"><div class="modal-bg"></div><div class="modal-card"><div class="modal-head"><span>' + lines + ' lines</span><div class="acts"><button type="button" class="copy-btn inline" data-copy="' + escHtml(code) + '" data-label="Copy"><span>Copy</span></button><button type="button" class="modal-close" data-close>Close</button></div></div><div class="modal-body"><pre>' + escHtml(code) + "</pre></div></div></div>");
    }

    if ((el = t.closest("[data-zoom]"))) {
      return openModal('<div class="zoom" role="dialog" aria-modal="true"><img src="' + escHtml(el.getAttribute("src")) + '" alt="' + escHtml(el.getAttribute("alt") || "") + '"></div>');
    }

    if ((el = t.closest("[data-term-check]"))) {
      var line = el.closest(".t-cmd");
      line.classList.toggle("ran");
      var term = el.closest("[data-terminal]");
      var prog = $("[data-term-progress]", term);
      if (prog) prog.textContent = $$(".t-cmd.ran", term).length + "/" + prog.dataset.total + " run";
      return;
    }

    if ((el = t.closest("[data-ds-view]"))) {
      var ds = el.closest("[data-dataset]");
      $$("[data-ds-view]", ds).forEach(function (b) { b.classList.toggle("on", b === el); });
      $$("[data-ds-pane]", ds).forEach(function (p) { p.hidden = p.dataset.dsPane !== el.dataset.dsView; });
      return;
    }

    if ((el = t.closest("[data-sql-run]"))) {
      var res = $(".sql-result", el.closest("[data-sql]"));
      el.textContent = "running…";
      el.disabled = true;
      setTimeout(function () { res.hidden = false; el.textContent = "↻ run again"; el.disabled = false; }, 450);
      return;
    }

    if ((el = t.closest("[data-sb-toggle]"))) {
      var list = el.closest("li").querySelector(".sb-steps");
      list.hidden = !list.hidden;
      el.classList.toggle("open", !list.hidden);
      return;
    }

    if (t.closest("[data-toggle-theme]")) {
      var next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("liftoff-preview-theme", next); } catch (err) { /* ignore */ }
      return syncToggles();
    }
    if (t.closest("[data-toggle-hints]")) {
      document.body.classList.toggle("show-hints");
      return syncToggles();
    }
    if (t.closest("[data-reset]")) {
      state.completed.clear();
      state.context = {};
      persist();
      $$("[data-v-msg]").forEach(function (m) { m.innerHTML = ""; });
      return render();
    }
    if (t.closest("[data-goto-panel]")) {
      setTimeout(function () { var p = $("[data-preview-panel]"); if (p) p.scrollIntoView({ block: "center" }); }, 0);
    }
  });

  function syncToggles() {
    var theme = $("[data-toggle-theme]");
    if (theme) theme.textContent = document.documentElement.dataset.theme === "light" ? "Dark mode" : "Light mode";
    var hints = $("[data-toggle-hints]");
    if (hints) hints.textContent = document.body.classList.contains("show-hints") ? "Hide validator hints" : "Show validator hints";
  }

  // Editable tokens (EditableTextBlock / EditableJsonBlock behaviour).
  document.addEventListener("focusin", function (e) {
    var v = e.target.closest && e.target.closest(".et-value");
    if (!v) return;
    if (v.classList.contains("is-placeholder")) {
      var range = document.createRange();
      range.selectNodeContents(v);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  });
  document.addEventListener("focusout", function (e) {
    var v = e.target.closest && e.target.closest(".et-value");
    if (!v) return;
    var text = v.textContent.trim();
    if (!text) v.textContent = v.dataset.placeholder;
    v.classList.toggle("is-placeholder", (text || v.dataset.placeholder) === v.dataset.placeholder);
  });
  document.addEventListener("keydown", function (e) {
    var v = e.target.closest && e.target.closest(".et-value");
    if (v && e.key === "Enter") { e.preventDefault(); v.blur(); }
  });
  document.addEventListener("paste", function (e) {
    var v = e.target.closest && e.target.closest(".et-value");
    if (!v) return;
    e.preventDefault();
    var text = (e.clipboardData || window.clipboardData).getData("text/plain").replace(/\r?\n/g, " ");
    document.execCommand("insertText", false, text);
  });

  syncToggles();
  render();
  route();
})();
