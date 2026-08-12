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

test("repository-root Vercel deployment forwards to the prototype app", async () => {
  const rootConfig = JSON.parse(
    await readFile(new URL("../vercel.json", root), "utf8"),
  );

  assert.equal(rootConfig.framework, "nextjs");
  assert.equal(rootConfig.installCommand, "npm install --prefix prototype");
  assert.equal(rootConfig.buildCommand, "npm run vercel-build --prefix prototype");
  assert.equal(rootConfig.outputDirectory, "prototype/.next");
});
