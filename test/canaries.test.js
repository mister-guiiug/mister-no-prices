import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CANARIES, PAGES } from "../scripts/pages.mjs";
import { controlerCanaries } from "../scripts/canaries.mjs";

describe("les sites canaries", () => {
  it("sont cinq, et tous dans PAGES", () => {
    assert.equal(CANARIES.length, 5);
    for (const site of CANARIES) assert.ok(PAGES[site], site);
  });

  it("passent le contrôle règles + statut", () => {
    const { revision, canaries } = controlerCanaries();
    assert.match(revision, /^\d{4}-\d{2}-\d{2}\.\d+$/);
    assert.deepEqual(canaries, [...CANARIES]);
  });
});
