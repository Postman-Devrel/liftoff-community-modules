#!/usr/bin/env node

/**
 * Interactive preview server for community modules.
 * Renders the module UI and validates steps against the real Postman API.
 *
 * Usage:
 *   node scripts/preview.js modules/my-module-name
 *   npm run preview modules/my-module-name
 */

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const { buildPage } = require("./preview/page");

const PORT = process.env.PORT || 3333;
const POSTMAN_API = "https://api.getpostman.com";

// --- CLI setup ---

function usage() {
  console.log(`
Usage: node scripts/preview.js <module-directory>

Example:
  node scripts/preview.js modules/my-module-name
  npm run preview modules/my-module-name
`);
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0) usage();

const moduleDir = path.resolve(args[0]);
const moduleId = path.basename(moduleDir);
const jsonPath = path.join(moduleDir, "module.json");
const contentPath = path.join(moduleDir, "content.md");

if (!fs.existsSync(jsonPath)) {
  console.error(`✗ No module.json found at ${jsonPath}`);
  console.error("  Run 'npm run generate' first to create it from content.md.");
  process.exit(1);
}

// --- Data loading ---

function readModuleData() {
  const moduleJson = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
  const contentMd = fs.existsSync(contentPath)
    ? fs.readFileSync(contentPath, "utf-8")
    : "";
  return { moduleJson, contentMd };
}

/** content.md numbers steps across the whole module; the step id keeps that number. */
function globalStepNumber(step) {
  const m = String(step.id).match(/step-(\d+)-/);
  return m ? parseInt(m[1], 10) : step.stepNumber;
}

function extractValidationHints(contentMd) {
  const hints = {};
  const lines = contentMd.split("\n");
  let currentStepNum = null;
  let collecting = false;
  let hintLines = [];

  for (const line of lines) {
    const stepMatch = line.match(/^### Step (\d+):/);
    if (stepMatch) {
      if (currentStepNum !== null && hintLines.length > 0) {
        hints[currentStepNum] = hintLines.join(" ").trim();
      }
      currentStepNum = parseInt(stepMatch[1], 10);
      collecting = false;
      hintLines = [];
      continue;
    }

    if (currentStepNum !== null && line.includes("**Validation:**")) {
      const after = line.replace(/.*\*\*Validation:\*\*\s*/, "");
      hintLines = [after];
      collecting = true;
      continue;
    }

    if (collecting && line.trim() !== "" && !line.startsWith("#")) {
      hintLines.push(line.trim());
    } else if (collecting && (line.trim() === "" || line.startsWith("#"))) {
      collecting = false;
    }
  }

  if (currentStepNum !== null && hintLines.length > 0) {
    hints[currentStepNum] = hintLines.join(" ").trim();
  }

  return hints;
}

// --- Postman API helpers ---

function postmanGet(endpoint, apiKey) {
  return new Promise((resolve, reject) => {
    const url = new URL(endpoint, POSTMAN_API);
    const req = https.get(
      url.href,
      { headers: { "x-api-key": apiKey } },
      (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => {
          if (res.statusCode === 401) {
            reject(new Error("Invalid API key. Check your Postman API key and try again."));
            return;
          }
          if (res.statusCode === 429) {
            reject(new Error("Rate limited by the Postman API. Wait a moment and try again."));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(new Error(`Postman API returned non-JSON (status ${res.statusCode})`));
          }
        });
      }
    );
    req.on("error", (e) => reject(new Error(`Network error: ${e.message}`)));
    req.setTimeout(10000, () => {
      req.destroy();
      reject(new Error("Postman API request timed out"));
    });
  });
}

// --- Validation engine ---

async function verifyKey(apiKey) {
  const data = await postmanGet("/me", apiKey);
  const user = data.user || data;
  return {
    success: true,
    user: {
      name: user.fullName || user.username || "Unknown",
      email: user.email || "",
      id: user.id || "",
    },
  };
}

async function validateStep(apiKey, step, hint, context) {
  if (!hint) {
    return { success: false, message: "No validation hint found for this step. Check your content.md has a **Validation:** block.", context };
  }

  if (step.manual || hint.includes("[MANUAL]")) {
    return { success: true, message: "Marked as done.", context };
  }

  const lowerHint = hint.toLowerCase();

  try {
    // Pattern: workspace exists by name
    const wsNameMatch = hint.match(/workspace\s+(?:named|with\s+(?:the\s+)?name)\s+["']([^"']+)["']/i)
      || hint.match(/workspace\s+(?:named|called)\s+["']([^"']+)["']/i)
      || hint.match(/workspace.*?["']([^"']+)["'].*?exists/i);

    const wsStartsMatch = hint.match(/workspace.*?(?:starts?\s+with|beginning\s+with)\s+["']([^"']+)["']/i);

    if (wsNameMatch || wsStartsMatch) {
      const data = await postmanGet("/workspaces", apiKey);
      const workspaces = data.workspaces || [];
      const searchName = (wsNameMatch ? wsNameMatch[1] : wsStartsMatch[1]).toLowerCase();

      const found = workspaces.find((ws) => {
        const name = ws.name.toLowerCase();
        return wsStartsMatch
          ? name.startsWith(searchName)
          : name.includes(searchName);
      });

      if (found) {
        return {
          success: true,
          message: `Found workspace "${found.name}" (${found.id})`,
          context: { ...context, workspaceId: found.id, workspaceName: found.name },
        };
      }
      return {
        success: false,
        message: `No workspace found matching "${wsNameMatch ? wsNameMatch[1] : wsStartsMatch[1]}". Found ${workspaces.length} workspace(s): ${workspaces.slice(0, 5).map((w) => w.name).join(", ")}${workspaces.length > 5 ? "..." : ""}`,
        context,
      };
    }

    // Pattern: collection exists by name (needs workspaceId from context)
    const colNameMatch = hint.match(/collection\s+(?:named|called)\s+["']([^"']+)["']/i)
      || hint.match(/collection\s+["']([^"']+)["'].*?exists/i)
      || hint.match(/collection.*?["']([^"']+)["']/i);

    if (colNameMatch && !lowerHint.includes("request")) {
      if (!context.workspaceId) {
        return { success: false, message: "Complete the workspace step first — need a workspace ID to check collections.", context };
      }

      const data = await postmanGet(`/workspaces/${context.workspaceId}`, apiKey);
      const ws = data.workspace || {};
      const collections = ws.collections || [];
      const searchName = colNameMatch[1].toLowerCase();

      const found = collections.find((c) => c.name.toLowerCase().includes(searchName));

      if (found) {
        return {
          success: true,
          message: `Found collection "${found.name}" in workspace "${context.workspaceName || context.workspaceId}"`,
          context: { ...context, collectionUid: found.uid, collectionName: found.name },
        };
      }
      return {
        success: false,
        message: `No collection matching "${colNameMatch[1]}" in workspace. Found: ${collections.map((c) => c.name).join(", ") || "(none)"}`,
        context,
      };
    }

    // Pattern: collection contains a request by name
    const reqNameMatch = hint.match(/(?:request|GET|POST|PUT|DELETE|PATCH)\s+(?:named|called)\s+["']([^"']+)["']/i)
      || hint.match(/contains?\s+(?:a\s+)?(?:GET|POST|PUT|DELETE|PATCH)?\s*request.*?["']([^"']+)["']/i)
      || hint.match(/["']([^"']+)["']\s+request/i);

    if (reqNameMatch || (colNameMatch && lowerHint.includes("request"))) {
      if (!context.collectionUid) {
        return { success: false, message: "Complete the collection step first — need a collection to check requests.", context };
      }

      const data = await postmanGet(`/collections/${context.collectionUid}`, apiKey);
      const col = data.collection || {};
      const items = flattenItems(col.item || []);

      if (reqNameMatch) {
        const searchName = reqNameMatch[1].toLowerCase();
        const found = items.find((item) => item.name && item.name.toLowerCase().includes(searchName));

        if (found) {
          const method = found.request ? (found.request.method || "GET") : "?";
          return {
            success: true,
            message: `Found request "${found.name}" (${method}) in collection "${context.collectionName || context.collectionUid}"`,
            context,
          };
        }
        return {
          success: false,
          message: `No request matching "${reqNameMatch[1]}" in collection. Found: ${items.map((i) => i.name).join(", ") || "(none)"}`,
          context,
        };
      }

      return {
        success: true,
        message: `Collection has ${items.length} request(s): ${items.map((i) => i.name).join(", ")}`,
        context,
      };
    }

    // Pattern: environment exists by name
    const envNameMatch = hint.match(/environment\s+(?:named|called)\s+["']([^"']+)["']/i)
      || hint.match(/environment\s+["']([^"']+)["'].*?exists/i);

    if (envNameMatch) {
      if (!context.workspaceId) {
        return { success: false, message: "Complete the workspace step first — need a workspace ID to check environments.", context };
      }

      const data = await postmanGet(`/workspaces/${context.workspaceId}`, apiKey);
      const ws = data.workspace || {};
      const envs = ws.environments || [];
      const searchName = envNameMatch[1].toLowerCase();

      const found = envs.find((e) => e.name.toLowerCase().includes(searchName));

      if (found) {
        return {
          success: true,
          message: `Found environment "${found.name}"`,
          context: { ...context, environmentId: found.id || found.uid },
        };
      }
      return {
        success: false,
        message: `No environment matching "${envNameMatch[1]}" in workspace. Found: ${envs.map((e) => e.name).join(", ") || "(none)"}`,
        context,
      };
    }

    // Pattern: test script / pm.test
    if (lowerHint.includes("pm.test") || lowerHint.includes("test script") || lowerHint.includes("post-response script")) {
      if (!context.collectionUid) {
        return { success: false, message: "Complete the collection step first.", context };
      }

      const data = await postmanGet(`/collections/${context.collectionUid}`, apiKey);
      const col = data.collection || {};
      const items = flattenItems(col.item || []);

      const withTests = items.filter((item) => {
        if (!item.event) return false;
        return item.event.some((e) =>
          e.listen === "test" && e.script && e.script.exec && e.script.exec.some((line) => line.includes("pm.test"))
        );
      });

      if (withTests.length > 0) {
        return {
          success: true,
          message: `Found test scripts in ${withTests.length} request(s): ${withTests.map((i) => i.name).join(", ")}`,
          context,
        };
      }
      return {
        success: false,
        message: "No requests with pm.test scripts found in the collection.",
        context,
      };
    }

    // Pattern: query parameter
    if (lowerHint.includes("query param") || lowerHint.includes("parameter")) {
      if (!context.collectionUid) {
        return { success: false, message: "Complete the collection step first.", context };
      }

      const data = await postmanGet(`/collections/${context.collectionUid}`, apiKey);
      const col = data.collection || {};
      const items = flattenItems(col.item || []);

      const withParams = items.filter((item) => {
        if (!item.request || !item.request.url) return false;
        const url = item.request.url;
        const queries = url.query || [];
        return queries.length > 0;
      });

      if (withParams.length > 0) {
        return {
          success: true,
          message: `Found query parameters in ${withParams.length} request(s): ${withParams.map((i) => i.name).join(", ")}`,
          context,
        };
      }
      return {
        success: false,
        message: "No requests with query parameters found in the collection.",
        context,
      };
    }

    // Pattern: variable / {{variable}}
    if (lowerHint.includes("{{") || (lowerHint.includes("variable") && lowerHint.includes("url"))) {
      if (!context.collectionUid) {
        return { success: false, message: "Complete the collection step first.", context };
      }

      const data = await postmanGet(`/collections/${context.collectionUid}`, apiKey);
      const col = data.collection || {};
      const items = flattenItems(col.item || []);

      const withVars = items.filter((item) => {
        if (!item.request || !item.request.url) return false;
        const raw = typeof item.request.url === "string" ? item.request.url : item.request.url.raw || "";
        return raw.includes("{{");
      });

      if (withVars.length > 0) {
        return {
          success: true,
          message: `Found variable usage in ${withVars.length} request URL(s): ${withVars.map((i) => i.name).join(", ")}`,
          context,
        };
      }
      return {
        success: false,
        message: "No requests using {{variables}} in their URLs.",
        context,
      };
    }

    // Fallback: unrecognized pattern
    return {
      success: false,
      message: `Auto-validation not available for this pattern. Hint: "${hint.slice(0, 120)}${hint.length > 120 ? "..." : ""}"`,
      context,
    };
  } catch (err) {
    return { success: false, message: err.message, context };
  }
}

function flattenItems(items) {
  const result = [];
  for (const item of items) {
    if (item.item) {
      result.push(...flattenItems(item.item));
    } else {
      result.push(item);
    }
  }
  return result;
}

// --- HTTP helpers ---

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function jsonResponse(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(JSON.stringify(data));
}

// --- HTML builder ---

function buildHtml() {
  const { moduleJson, contentMd } = readModuleData();
  const hints = extractValidationHints(contentMd);
  const hasBadge = fs.existsSync(path.join(moduleDir, "badge.png"));
  const imageExists = (name) =>
    [path.join(moduleDir, "images", name), path.join(moduleDir, name)].some((f) => fs.existsSync(f));
  return buildPage(moduleJson, contentMd, hints, { hasBadge, imageExists });
}

// --- Static files: badge.png and lesson images ---

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml" };

function serveModuleFile(res, fileName) {
  // Images live in <module>/images/ (as in LiftOff) or next to content.md.
  const safe = path.basename(decodeURIComponent(fileName));
  const candidates = [path.join(moduleDir, "images", safe), path.join(moduleDir, safe)];
  const file = candidates.find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
  const type = MIME[path.extname(safe).toLowerCase()];
  if (!file || !type) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
}

// --- HTTP server ---

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" });
    res.end();
    return;
  }

  if (req.url === "/" || req.url === "/index.html") {
    let html;
    try {
      html = buildHtml();
    } catch (e) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`Could not render the preview: ${e.message}\n\nCheck module.json is valid JSON, then reload.`);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }

  if (req.method === "GET" && req.url.startsWith("/images/")) {
    serveModuleFile(res, req.url.slice("/images/".length).split("?")[0]);
    return;
  }

  if (req.method === "GET" && req.url.split("?")[0] === "/badge.png") {
    serveModuleFile(res, "badge.png");
    return;
  }

  if (req.url === "/api/module" && req.method === "GET") {
    const { moduleJson } = readModuleData();
    jsonResponse(res, 200, moduleJson);
    return;
  }

  if (req.url === "/api/verify-key" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const result = await verifyKey(body.apiKey);
      jsonResponse(res, 200, result);
    } catch (e) {
      jsonResponse(res, 200, { success: false, message: e.message });
    }
    return;
  }

  if (req.url === "/api/validate" && req.method === "POST") {
    try {
      const body = await readBody(req);
      const { moduleJson, contentMd } = readModuleData();
      const hints = extractValidationHints(contentMd);

      const stepNumber = body.stepNumber;
      const hint = hints[stepNumber] || "";

      let step = null;
      for (const lesson of moduleJson.lessons) {
        for (const s of lesson.steps) {
          if (globalStepNumber(s) === stepNumber) { step = s; break; }
        }
        if (step) break;
      }

      if (!step) {
        jsonResponse(res, 200, { success: false, message: "Step not found in module.json" });
        return;
      }

      const result = await validateStep(body.apiKey, step, hint, body.context || {});
      jsonResponse(res, 200, result);
    } catch (e) {
      jsonResponse(res, 200, { success: false, message: e.message });
    }
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`
  \u{1F680} LiftOff Module Preview
  ─────────────────────────
  Module:  ${moduleId}
  URL:     http://localhost:${PORT}

  Enter your Postman API key in the browser to validate steps
  against the real Postman API. Edit files and reload to see changes.
  Press Ctrl+C to stop.
`);
});
