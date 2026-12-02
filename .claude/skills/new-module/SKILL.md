---
name: new-module
description: Start a new LiftOff community module. Use when a contributor wants to create, scaffold or begin a module in this repo. Collects the contributor's real name, GitHub handle, topic and module id, then runs `npm run new`.
---

# Start a new module

This skill only gathers inputs and scaffolds. The rules, content format and
workflow live in `AGENTS.md`; follow it for everything after scaffolding.

## 1. Collect inputs: ask, never guess

You need all four before running anything. If the person already gave one, don't
ask again. Ask for the missing ones in a single message.

1. **Full name**, for the `**AUTHOR:**` line.
2. **GitHub handle**, without the `@`. Don't infer it from git config, the
   remote, an email address or the name. The PR check fails if it's wrong.
   Never use an AI, bot or tool name for either field.
3. **Topic**: what the learner will build or learn, and which API they'll use
   (prefer something you can call and check, like `https://postman-echo.com`).
4. **Module id and title**: propose a lowercase, dash-separated id (for example
   `graphql-basics`, under 60 characters) and a title. Let the person confirm or change them.

If the person hasn't picked a topic yet, help them narrow it to one concrete
outcome: the thing that exists in their Postman account at the end.

## 2. Scaffold

From the repo root, with every flag passed so it never prompts:

```bash
npm install   # only if node_modules is missing
npm run new -- <id> --title "<Title>" --name "<Full Name>" --github <handle>
```

If it reports the id is taken (here or in live LiftOff), go back to the person
for another id. Don't pick one yourself.

## 3. Hand off

- Say what was created under `modules/<id>/`.
- Agree an outline with the person first (parts and steps, one action per step),
  then draft `content.md` and follow `AGENTS.md` from there. Re-run
  `npm run generate modules/<id>` after every change to `content.md`.
- Remind them that before opening a PR they must run
  `npm run preview modules/<id>` and complete every step in a fresh Postman
  workspace. Don't call the module tested until they have.
