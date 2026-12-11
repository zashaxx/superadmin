import assert from "node:assert/strict";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");

test("the platform owns its dependency manifest and lockfile", () => {
  const manifest = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  assert.equal(manifest.name, "resq-admin-panel");
  assert.equal(lock.packages[""].name, manifest.name);
  assert.ok(manifest.dependencies.next);
  for (const command of Object.values(manifest.scripts)) {
    assert.doesNotMatch(command, /\.\.\//);
  }
});

test("source, public assets and contracts are real local files, not symlinks", () => {
  for (const path of [
    "src",
    "public",
    "public/session-coordination.html",
    "contracts/openapi/baseline.json",
  ]) {
    const entry = lstatSync(new URL(path, root));
    assert.equal(entry.isSymbolicLink(), false);
  }
  assert.equal(existsSync(new URL("app", root)), false);
  function check(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      assert.equal(entry.isSymbolicLink(), false, entry.name);
      if (entry.isDirectory()) check(join(directory, entry.name));
    }
  }
  check(fileURLToPath(new URL("src", root)));
});

test("the cross-workspace cookie lock is a local static broker without credentials", () => {
  const html = read("public/session-coordination.html");
  assert.match(html, /resq-console-cookie-v1/);
  assert.match(html, /postMessage/);
  assert.doesNotMatch(html, /(?:accessToken|refreshToken|Authorization):/i);
});

test("only the platform surface is shipped as application routes", () => {
  assert.ok(
    existsSync(new URL("src/app/platform/(authenticated)/page.tsx", root)),
  );
  assert.ok(existsSync(new URL("src/app/platform/login/page.tsx", root)));
  for (const path of ["(hospital)", "login", "onboarding", "diagnostics"]) {
    assert.equal(existsSync(new URL(`src/app/${path}`, root)), false, path);
  }
});

test("live mode is the default and the platform uses its own port", () => {
  assert.match(read(".env.example"), /NEXT_PUBLIC_DEMO_MODE=false/);
  assert.match(JSON.parse(read("package.json")).scripts.dev, /--port 5175/);
  assert.match(read("playwright.config.ts"), /admin\.localhost:5175/);
});
