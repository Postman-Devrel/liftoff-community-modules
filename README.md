# LiftOff Community Modules

Build a hands-on learning module for [LiftOff](https://www.postman.com/liftoff/), Postman's learn-by-doing platform, and get credited on every learner's screen.

You write **one markdown file**. The tooling builds everything else, previews it the way learners will see it, and checks it the way reviewers will. When you open a pull request, a bot tells you exactly what (if anything) to change.

## Five-minute start

```bash
# 1. Fork this repo on GitHub, then:
git clone https://github.com/<you>/liftoff-community-modules.git
cd liftoff-community-modules
npm install

# 2. Start a module. It asks for a title and your name/GitHub handle (for credit)
npm run new

# 3. Write modules/<your-id>/content.md, then rebuild and look at it
npm run generate modules/<your-id>
npm run preview modules/<your-id>     # http://localhost:3333

# 4. Check it, then open a pull request
npm test
```

**Using an AI coding agent?** Great. Point it at [AGENTS.md](AGENTS.md) first. It keeps the agent inside your module folder, credits you (not the AI), and works until `npm test` is clean.

That's it. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the full journey, what reviewers look for, and how to fix anything `npm test` reports.

## What happens after you open a PR

| Stage | What you see |
|-------|--------------|
| **Automatic review** | Within a couple of minutes, a bot comment lists every check: ✅ passed, ⚠️ advice, ❌ needs fixing, each with the fix. It updates itself on every push. |
| **Human review** | A LiftOff maintainer reads your content and suggests changes on the PR. |
| **Merged** 🎉 | Your module heads into LiftOff's staging area. The bot comments to say so. |
| **Staged** | The LiftOff team runs it end to end, finishes the validators, designs your module's badge and adds tests. You get a comment when that starts. |
| **Live** 🚀 | It's published with a **"Community module by you"** byline, and you get a link to your own **contributor share card** for LinkedIn, X and Bluesky. |

## Commands

| Command | What it does |
|---------|--------------|
| `npm run new` | Start a module: checks your id is free, adds your credit line, creates the files |
| `npm run generate modules/<id>` | Rebuild `module.json` and validator stubs from `content.md` (run after every edit) |
| `npm run preview modules/<id>` | Preview at http://localhost:3333 that looks like LiftOff (overview, part pages, [styled code fences](docs/authoring-guide.md#tag-your-code-fences)), lists anything to fix, and runs live checks against your Postman account |
| `npm test` | Run every check the PR bot runs, with fixes |

## Repo layout

```
AGENTS.md                 rules for AI agents (CLAUDE.md and Copilot point here)
modules/<your-id>/        your module (the only folder your PR should touch)
  content.md              the one file you write
  module.json             generated from content.md
  validators/             generated stubs (optional to fill in)
  images/                 optional screenshots (the badge is made by the LiftOff team)
module-template/          the starting point npm run new copies
docs/                     authoring guide + LiftOff reference (synced from LiftOff)
schema/, kit/             synced from LiftOff automatically; don't edit
scripts/                  new, generate, preview, validate
```

## Community modules in LiftOff

Modules from this repo that are live in LiftOff, and the people who built them:

<!-- community-modules:start -->
| Module | Built by |
|--------|----------|
| [Dynamic Variables: Generate and Reuse Test Data](https://www.postman.com/liftoff/modules/dynamic-variables/) | [@Redeye04](https://www.postman.com/liftoff/share/contributor/Redeye04/) |
<!-- community-modules:end -->

## Help

Stuck? [Open an "I'm stuck" issue](../../issues/new?template=stuck.yml), comment on your PR, or ask in the [Postman Community Discord](https://discord.gg/postman). No question is too small.

## License

MIT
