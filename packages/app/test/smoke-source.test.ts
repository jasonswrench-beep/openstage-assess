/**
 * The smoke script (`tools/release/smoke-installed.mjs`) is run against the installer's copy of the app only after a signed build, so a
 * check in it that had gone stale was found only then: 1.0.0 was built and signed, and the script failed it because a blueprint's note
 * had been reworded on purpose ("kind of question is essay", where the script still wanted "type essay"). Nothing was wrong with the app,
 * and the build had to be thrown away. Here the same script runs against the committed files, with this computer's Node, every time the
 * tests run, so a check that no longer matches the app fails here, before anything is tagged. It says nothing about an installer.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

test("every check of the smoke script passes against the committed files", () => {
  const env: NodeJS.ProcessEnv = { ...process.env, OPENASSESS_SMOKE_SOURCE: "1" };
  delete env["NODE_OPTIONS"];
  const done = spawnSync(process.execPath, [join(repo, "tools/release/smoke-installed.mjs")], { cwd: repo, env, encoding: "utf8", timeout: 180_000 });
  const lines = `${done.stdout ?? ""}`.split(/\r?\n/);
  const failed = lines.filter((line) => line.startsWith("FAIL"));
  const passed = lines.filter((line) => line.startsWith("ok")).length;
  assert.deepEqual(failed, [], "these smoke checks fail against the committed app");
  assert.equal(done.status, 0, `the smoke script exited with ${done.status}${done.error ? ` (${done.error.message})` : ""}: ${(done.stderr ?? "").slice(-400)}`);
  assert.ok(passed >= 159, `only ${passed} smoke checks passed; 1.0.0's script had 159`);
});
