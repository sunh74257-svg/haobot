# Haobot Vercel Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish the existing Haobot admin and Telegram client prototype from `prototype` to the existing public Vercel `haobot` project without changing prototype behavior.

**Architecture:** Keep the application in `prototype` and add a Vercel-specific Next.js build path beside the existing Vinext/Codex Sites build. Deploy from `prototype` so Vercel receives the real `package.json`, app routes, and dependencies, then verify the production URL and the admin-to-client navigation.

**Tech Stack:** Next.js 16.2.6, React 19.2.6, TypeScript 5.9.3, Node.js test runner, Vercel.

## Global Constraints

- Reuse the existing Vercel team `vast` project named `haobot`.
- The production site must be publicly accessible without authentication.
- Preserve `.openai/hosting.json` and the existing Vinext build scripts.
- Do not change prototype business behavior, demo fixtures, or visual styling.
- Use `next build --webpack` for Vercel production builds.

---

### Task 1: Add a regression test for Vercel configuration

**Files:**
- Create: `prototype/tests/vercel-config.test.mjs`
- Read: `prototype/package.json`
- Read: `prototype/vercel.json`

**Interfaces:**
- Consumes: JSON content from `prototype/package.json` and `prototype/vercel.json`.
- Produces: A Node test that defines the required Vercel build contract.

- [ ] **Step 1: Write the failing configuration test**

```js
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("Vercel uses the native Next.js webpack build", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("package.json", root), "utf8"),
  );
  const vercelJson = JSON.parse(
    await readFile(new URL("vercel.json", root), "utf8"),
  );

  assert.equal(packageJson.scripts["vercel-build"], "next build --webpack");
  assert.equal(vercelJson.framework, "nextjs");
  assert.equal(vercelJson.buildCommand, "npm run vercel-build");
});
```

- [ ] **Step 2: Run the test and verify the pre-change failure**

Run: `cd prototype && node --test tests/vercel-config.test.mjs`

Expected: FAIL because `vercel.json` does not exist and `vercel-build` is not defined.

### Task 2: Add the minimal Vercel build configuration

**Files:**
- Modify: `prototype/package.json`
- Create: `prototype/vercel.json`
- Test: `prototype/tests/vercel-config.test.mjs`

**Interfaces:**
- Consumes: Existing Next.js app and dependency graph in `prototype`.
- Produces: `npm run vercel-build`, which emits a standard `.next` production build.

- [ ] **Step 1: Add the Vercel build script**

Add this script without changing `dev`, `build`, or `start`:

```json
"vercel-build": "next build --webpack"
```

- [ ] **Step 2: Add the Vercel project configuration**

Create `prototype/vercel.json` with:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "buildCommand": "npm run vercel-build"
}
```

- [ ] **Step 3: Run the targeted regression test**

Run: `cd prototype && node --test tests/vercel-config.test.mjs`

Expected: PASS with 1 test and 0 failures.

- [ ] **Step 4: Run static and production-build verification**

Run: `cd prototype && npm run typecheck && npm run vercel-build`

Expected: TypeScript exits 0 and Next.js reports `/` as a generated static route.

- [ ] **Step 5: Commit the deployability change**

```bash
git add prototype/package.json prototype/vercel.json prototype/tests/vercel-config.test.mjs
git commit -m "fix: make prototype deployable on Vercel"
```

### Task 3: Deploy the verified `prototype` directory to production

**Files:**
- Deploy root: `prototype/`
- Vercel project: `haobot`

**Interfaces:**
- Consumes: The verified `prototype` source tree and the existing Vercel project identifier.
- Produces: A public production deployment URL owned by the `vast` team.

- [ ] **Step 1: Link the deploy root to the existing project**

Use the authenticated Vercel deployment integration with team `vast`, project `haobot`, and local deploy root `prototype`. Do not deploy the repository root.

- [ ] **Step 2: Create a production deployment**

Deploy the linked `prototype` directory to the production target and retain the returned deployment ID and URL for verification.

- [ ] **Step 3: Inspect the deployment result**

Expected: Deployment state is `READY`. If it is `ERROR`, read the build log before changing any configuration.

- [ ] **Step 4: Verify the public homepage**

Fetch the production URL without credentials.

Expected: HTTP 200 and response HTML containing `BOT后台控制`.

- [ ] **Step 5: Verify the client prototype entry**

Open the production page, activate the `客户端原型` control, and verify that the Telegram-style client screen is shown without a console or runtime error.

- [ ] **Step 6: Report the production address**

Return the verified Vercel production URL and note that the existing Codex Sites deployment remains available as a fallback.
