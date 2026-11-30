# Instructions for AI agents

You are helping a person contribute a learning module to [LiftOff](https://quickstarts.postman.com/liftoff/), Postman's hands-on learning platform. The module is **theirs**: you draft, they decide, and they get the credit. These rules apply to every agent (Claude Code, Codex, Copilot, Cursor and others) working in this repo.

## Hard rules

1. **Only touch `modules/<id>/`.** Never edit `scripts/`, `kit/`, `schema/`, `docs/`, `module-template/`, `test/`, `.github/` or `package*.json`. `kit/` and `schema/` are synced from LiftOff and get overwritten. If the tooling looks wrong, stop and tell the person; don't work around it.
2. **Write `content.md`, generate the rest.** `module.json` and the validator stubs come from `npm run generate modules/<id>`. Don't hand-write `module.json`. The only hand edits allowed there are `inputField` / `inputFields` on a step that asks the learner for a value. Re-run `generate` after every change to `content.md`.
3. **Credit the human, never yourself.** The `**AUTHOR:**` line is the person's real name and GitHub handle: `**AUTHOR:** Jane Doe (@janedoe)`. If you don't know them, **ask**. Never guess a handle, and never use an AI, bot or tool name. The PR check fails if the person opening the PR isn't an AUTHOR.
4. **Don't invent anything a learner will rely on.** That includes Postman menu paths, button labels, API endpoints, request bodies and responses. If you aren't sure the UI looks the way you describe, say so to the person and list it under "Anything reviewers should know" in the PR. Prefer APIs you can call and check, such as `https://postman-echo.com`.
5. **No secrets.** Never put real API keys, tokens, passwords or personal data in any file. Use Postman variables (`{{apiKey}}`) and say where the learner gets their own value.
6. **Leave timing, points and styling alone.** Don't add `estimatedMinutes` or `**MINUTES:**`: the LiftOff team times modules during staging. Every step is worth 10 points. Color and icon are picked by the generator.
7. **Validators are optional.** Leave the generated stubs as they are unless the person asks you to write them. The `**Validation:**` lines tell the LiftOff team what to check. If you do write one, see [Writing a validator](#writing-a-validator).
8. **The person must try it.** Before they open the PR, tell them to run `npm run preview modules/<id>` and follow every step in a fresh Postman workspace. Don't say a module has been tested unless they've done this.
9. **One module per PR**, and fill in the PR template honestly, including the AI-assistance box.

## Workflow

Run these from the repo root. They don't prompt when you pass every flag:

```bash
npm install
npm run new -- <id> --title "<Title>" --name "<Person's name>" --github <their-handle>
# edit modules/<id>/content.md
npm run generate modules/<id>
node scripts/validate.js modules/<id> --json /tmp/liftoff-report.json   # machine-readable findings
npm test                                                                 # human-readable, same checks
```

**Done** means `npm test` reports **0 errors**. Warnings (⚠) are advice; fix them when they're cheap. Each finding in the JSON report has:

- `code`, `level` (`error` / `warning`), `file` and `line`,
- `message` (what's wrong) and `fix` (what to do),
- `docs` (a link to the matching section of CONTRIBUTING.md).

Fix by following `fix`. Don't silence a check.

After the PR is open, a bot posts one comment listing every check and updates it on each push. Read it, fix the ❌ items in `modules/<id>/`, push, and repeat until it shows no ❌.

## content.md format

```markdown
**AUTHOR:** Jane Doe (@janedoe)
**OUTCOME:** One sentence naming the concrete thing that exists at the end.

# Module Title

One or two plain sentences (max ~280 characters): what the learner does and which API they use.

## Part 1: Lesson Title

One sentence on what this part covers.

### Step 1: Step Title

One or two sentences on what this step does and why it matters.

1. Numbered, exact instructions: real menu paths, the values to type.
2. Say what the learner should see when it worked.

**Validation:** What LiftOff should find in the learner's Postman account, e.g. a collection named "Coffee Tests" with a GET request to /coffee.
```

- **Steps are numbered across the whole module.** Part 2 continues at Step 3; it doesn't restart at 1.
- **Every step ends with `**Validation:**`.** Use `**Validation:** [MANUAL] <what the learner confirms>` only when the Postman API genuinely can't check it, for example a CLI command or another tool.
- **Optional header lines:** `**REQUIRES:** Solo` (a paid plan is needed) and `**PRIVATE**`. Don't add other header lines.
- **Code blocks:** tag JSON as ` ```json `, scripts as ` ```javascript `, put one URL per untagged block, and use ` ```text-editable ` with `[your name]` for names learners personalise. Full list: [docs/liftoff-reference.md](docs/liftoff-reference.md).
- **Images** go in `modules/<id>/images/` and are referenced as `images/x.png`.
- **No badge.** Never create or generate a `badge.png`: the LiftOff team designs every module's badge. If the person has an idea for one, put it in the PR description.

## What makes a step good

- **One action.** "Create a collection" and "add a test" are two steps.
- **Self-contained.** A learner who reads only this step can do it: full JSON bodies, exact names, the expected result.
- **Checkable.** The `**Validation:**` line names something specific (a workspace name, a request URL, a test script) that exists only if the learner did the step.
- **Honest.** No filler ("Master…", "Unlock the power of…"), no claims about Postman features you haven't checked.

Look at `module-template/content.md` for a complete example, and [CONTRIBUTING.md](CONTRIBUTING.md#what-reviewers-look-for) for what reviewers check.

## Writing a validator

Only if the person asks. Edit `modules/<id>/validators/<validatorId>.ts` and keep the exported name. Types are in `validators/types.ts`:

```ts
import type { ValidatorFn } from "../types";

export const validateMyModuleCreateCollection: ValidatorFn = async (apiKey, context) => {
  const res = await fetch("https://api.getpostman.com/collections", { headers: { "X-Api-Key": apiKey } });
  if (!res.ok) return { success: false, message: "Couldn't reach the Postman API. Check your API key.", pointsAwarded: 0 };
  const { collections = [] } = (await res.json()) as { collections?: { uid: string; name: string }[] };
  const found = collections.find((c) => c.name === "Coffee Tests");
  if (!found) return { success: false, message: 'No collection named "Coffee Tests" yet. Check the name matches exactly.', pointsAwarded: 0 };
  return { success: true, message: "Found your Coffee Tests collection!", pointsAwarded: 10, context: { myModuleCollectionUid: found.uid } };
};
```

- **Postman API only.** Call `https://api.getpostman.com` with the given `apiKey`, and nothing else.
- **Never log or return the key.**
- **Help on failure.** The message says what was missing and how to fix it; on success return `pointsAwarded: 10`.
- **Pass ids forward.** Save ids later steps need in `context` and read them back as `context.<key>`. Values the learner typed are in `context.userInputs.<key>`.
- **Try it locally.** `npm run preview modules/<id>` lets the person run the steps against their own account.

## When to stop and ask

- **You don't know** the person's name or GitHub handle.
- **A check fails** and its `fix` would mean editing something outside `modules/<id>/`.
- **You can't confirm a fact:** how a Postman screen looks, or what an API returns.
- **The person wants something these rules forbid**, such as a second module in the same PR or real credentials in a file.
