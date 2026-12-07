import { strict as assert } from "node:assert";
import { test } from "node:test";
import { levelFromMessages, nextVersion, parseVersion } from "./bump-version.mjs";

test("a build bump continues the count", () => {
  assert.equal(nextVersion("0.16.93", "build"), "0.16.94");
  assert.equal(nextVersion("0.16.0-local92", "build"), "0.16.93");
});

test("minor and major bumps reset what follows", () => {
  assert.equal(nextVersion("0.16.94", "minor"), "0.17.0");
  assert.equal(nextVersion("0.17.5", "major"), "1.0.0");
});

test("versions stay inside Android's build number range", () => {
  assert.throws(() => parseVersion("0.100.0"));
  assert.throws(() => nextVersion("0.16.9999", "build"));
  assert.throws(() => parseVersion("0.16"));
});

test("commit messages pick the bump", () => {
  assert.equal(levelFromMessages(["fix: a typo"]), "build");
  assert.equal(levelFromMessages(["feat: tasks #minor"]), "minor");
  assert.equal(levelFromMessages(["one #minor", "two #major"]), "major");
  assert.equal(levelFromMessages(["see issue#minor-thing"]), "build");
});
