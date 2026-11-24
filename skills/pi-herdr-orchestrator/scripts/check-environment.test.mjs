import assert from "node:assert/strict";
import test from "node:test";
import { tempHeadroomCheck } from "./check-environment.mjs";

test("temporary filesystem headroom blocks dispatch below ten percent free", () => {
  const check = tempHeadroomCheck("/tmp", () => ({ bavail: 9, blocks: 100, bsize: 1 }));
  assert.equal(check.id, "temp-headroom");
  assert.equal(check.status, "blocked");
  assert.equal(check.free_bytes, 9);
  assert.equal(check.total_bytes, 100);
});

test("temporary filesystem headroom passes at or above ten percent free", () => {
  const check = tempHeadroomCheck("/tmp", () => ({ bavail: 10, blocks: 100, bsize: 1 }));
  assert.equal(check.status, "installed");
  assert.equal(check.free_ratio, 0.1);
});

test("temporary filesystem headroom fails closed when statfs is unavailable", () => {
  const check = tempHeadroomCheck("/tmp", () => {
    throw new Error("statfs failed");
  });
  assert.equal(check.status, "blocked");
  assert.equal(check.error, "statfs failed");
});
