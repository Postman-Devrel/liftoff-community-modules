# Contributing a LiftOff module

Thank you for building something for LiftOff learners. This guide covers everything from your first command to seeing your name on the live module. If anything here is unclear, that's our bug: [tell us](../../issues/new?template=stuck.yml).

- [The journey](#the-journey)
- [Pick a module id](#pick-a-module-id)
- [Write content.md](#write-contentmd)
- [Generate module.json](#generate-modulejson)
- [Validators](#validators)
- [Get credit](#get-credit)
- [Open your pull request](#open-your-pull-request)
- [What reviewers look for](#what-reviewers-look-for)
- [After your PR is merged](#after-your-pr-is-merged)
- [Using an AI agent](#using-an-ai-agent)
- [Updating an older pull request](#updating-an-older-pull-request)
- [Fixing common problems](#fixing-common-problems)

## The journey

```
fork → npm run new → write content.md → npm run generate → npm run preview → npm test
     → open PR → bot feedback → maintainer review → merged → staged in LiftOff → live → share your card
```

You only ever edit files in `modules/<your-id>/`, and usually only `content.md`.

**You need:** Node.js 20+, a GitHub account, and a free [Postman account](https://www.postman.com/) to try your own steps.

## Pick a module id

`npm run new` asks for one and checks it's free, both here and in live LiftOff. Ids are kebab-case (`graphql-basics`, `api-security-101`) and become the URL: `quickstarts.postman.com/liftoff/modules/<id>`. The folder name and the id must match.

## Write content.md

This is the only file you have to write. Headings become structure:

```markdown
**AUTHOR:** Jane Doe (@janedoe)
**OUTCOME:** A collection that tests the Coffee API's order flow.

# Testing the Coffee API

Learn to write Postman tests by checking a real order flow against the Coffee API.

## Part 1: Set Up

A one-line summary of the part.

### Step 1: Create a Workspace

A sentence or two on what this step does and why it matters.

1. Exact, numbered instructions…
2. …with the values to type and what the learner should see.

**Validation:** A workspace named "<name> - Coffee Tests" exists and was created by the current user.
```

### Summary lines

The lines above `# Title` feed the module's "at a glance" panel:

| Line | Required | Shown as |
|------|----------|----------|
| `**AUTHOR:** Name (@github-handle)` | ✅ | Your byline and contributor card. One line per co-author |
| `**OUTCOME:** …` | ✅ | "You'll build" |
| `**REQUIRES:** Solo` | | Only for modules that need a paid Postman plan |
| `**PRIVATE**` | | Hides the module from listings (rare for community modules) |

You don't need to estimate how long the module takes: the LiftOff team times it while testing in staging.

The paragraph under `# Title` is the description: one or two plain sentences, at most about 280 characters.

### Steps that work

- **Open with why.** Every step starts with a sentence or two before the instructions.
- **One action per step.** Small steps make validation clear and progress satisfying.
- **Be self-contained.** Learners should never leave the page to work out what to do: give exact names, URLs, full JSON bodies and what success looks like.
- **Number steps across the whole module.** Part 2 continues from Part 1 (Step 3, Step 4…).

### The Validation line

Every step ends with `**Validation:**`, describing what LiftOff should check in the learner's Postman account. If it can't be checked through the Postman API (a CLI command, something in another tool), write `**Validation:** [MANUAL] <what the learner confirms>`. The learner then sees a **Done** button instead of **Validate**.

### Code blocks

LiftOff turns tagged code blocks into rich components. Tag JSON as ` ```json `, scripts as ` ```javascript `, put one URL per untagged block to get a request bar, and use ` ```text-editable ` with `[your name]` for workspace names. `npm test` warns about untagged blocks. The full list is in the [LiftOff reference](docs/liftoff-reference.md#lesson-code-fences--use-the-styled-components).

### Images

Images go in `modules/<id>/images/`, are referenced as `![alt](images/x.png)`, and should be 1024–1536px wide and under 400KB (1MB max).

### The badge is on us

Every LiftOff module has a completion badge that learners earn when they finish. **You don't need to make one.** The LiftOff team designs each module's badge during staging so they all match. Please don't add a `badge.png`: one in your PR won't be used. If you have an idea for it (a symbol, a colour, a joke only your learners will get), mention it in your PR description and we'll take it into account.

## Generate module.json

```bash
npm run generate modules/<id>
```

Run it after every edit to `content.md`. It writes `module.json` and one validator stub per step, keeps your color, icon and any `inputField` or `widget` you added by hand, and never overwrites a validator you've written. Don't edit `module.json` for anything `content.md` describes: it'll be overwritten.

## Validators

Each step has a validator in `validators/` that checks the learner's work through the Postman API. **Writing them is optional.** Your `**Validation:**` lines tell the LiftOff team exactly what to check, and we'll write or finish the validators during staging. If you'd like to write them, each stub shows the shape; `validators/types.ts` has the types, and `npm run preview` lets you try steps against your own Postman account.

## Get credit

Credit comes from the `**AUTHOR:**` lines in `content.md`. Once your module is live you'll get:

- a **"Community module by @you"** byline with your GitHub avatar on the module page,
- your own **contributor share card** at `quickstarts.postman.com/liftoff/share/contributor/<your-handle>`, ready for LinkedIn, X and Bluesky,
- `Co-authored-by` credit on the commits that bring your module into LiftOff,
- a spot in the [community modules list](README.md#community-modules-in-liftoff).

The PR bot checks that the person opening the PR is one of the AUTHORs, so credit can't go missing.

## Open your pull request

1. `npm test` shows no ❌ errors (⚠️ warnings are advice).
2. Your PR only changes `modules/<your-id>/`.

### One module per pull request

Each module is reviewed, staged and credited on its own, so give each its own PR. Changes to tooling or docs go in a separate PR or an issue.

Within a couple of minutes, a bot comment lists every check with the fix for each and updates on every push. You can't break anything by pushing fixes. A maintainer aims to give a first human review **within a week**.

## What reviewers look for

- **It teaches one clear thing.** The outcome sentence is concrete, and the steps build towards it.
- **Steps are complete.** Every step works by following only what's on the page.
- **It's checkable.** Each `**Validation:**` line names something specific in Postman (a workspace name, a request URL, a test) or is honestly `[MANUAL]`.
- **It's accurate.** UI paths and screenshots match today's Postman.
- **It's yours to share.** Original content, MIT-licensed, with no secrets or real API keys.

## After your PR is merged

1. **Merged.** The bot comments with thanks, and your module is copied into LiftOff's staging area automatically.
2. **Staged.** The LiftOff team runs it end to end, finishes the validators, designs your module's badge and adds tests. You get a comment.
3. **Live.** You get a final comment with links to your module and your contributor share card. Go share it! 🚀

## Using an AI agent

AI tools are welcome here. Claude Code, Codex, Copilot, Cursor and similar agents read [AGENTS.md](AGENTS.md), which tells them to:

- only edit your module's folder,
- credit **you** on the AUTHOR line, never the AI,
- avoid inventing Postman UI or API details,
- keep going until `npm test` shows no errors.

A good first prompt:

> Read AGENTS.md. Help me build a LiftOff module about <topic>. My name is <name> and my GitHub handle is <handle>.

You're still the author, so before you open the PR:

- **Run every step yourself** in `npm run preview`. Agents get menu names and API responses wrong more often than you'd think.
- **Tick the AI-assistance box** in the PR template. It just tells reviewers where to look closely.
- **When the PR bot comments**, paste the comment into your agent. Each item says exactly what to change.

## Updating an older pull request

If you opened your PR before the tooling changed, the bot may flag missing credit, step ids and summary lines all at once. They share one fix:

1. **Update your fork.** On GitHub click **Sync fork**, or run `git pull https://github.com/Postman-Devrel/liftoff-community-modules.git main`.
2. **Reinstall:** `npm install`.
3. **Add the summary lines.** Put `**AUTHOR:** Your Name (@your-handle)` and `**OUTCOME:** …` at the top of your `content.md`.
4. **Regenerate and check:** `npm run generate modules/<your-id>`, then `npm test`, then push.

Your validators and content are kept; only `module.json` is rebuilt.

## Fixing common problems

`npm test` prints a fix under every problem. These are the ones people hit most:

| Message | Fix |
|---------|-----|
| *content.md has N steps but module.json has M* | Run `npm run generate modules/<id>` after editing `content.md`. |
| *Nobody is credited for this module yet* | Add `**AUTHOR:** Your Name (@your-handle)` as the first line of `content.md`, then generate. |
| *This PR was opened by @x, but the AUTHOR line credits @y* | Add yourself as an AUTHOR (co-authors are welcome). |
| *Step N has no **Validation:** line* | End the step with `**Validation:** …` or `**Validation:** [MANUAL] …`. |
| *Step id … doesn't start with "<id>-step-"* | You edited ids by hand or used an older generator. Re-run `npm run generate`. |
| *… has a field LiftOff doesn't know* | A typo in `module.json`. Remove the field, or re-generate. |
| *… is already a live LiftOff module* | Pick a new id: rename the folder and re-generate. |
| *… is still the template's example text* | Replace the placeholder sentence with your own. ⚠ warnings for example steps are fine if you meant to keep them. |
| *"No lessons found"* | Headings must be exactly `## Part 1: Title` and `### Step 1: Title`. |
| Preview looks stale | Re-run `npm run generate`, then reload the browser. |

Still stuck? [Open an "I'm stuck" issue](../../issues/new?template=stuck.yml) and paste the `npm test` output. We'll help.
