import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { classifyRelease, fingerprintFile } from "./release-classify.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);

const cases = [
  {
    name: "direct published with shasum match",
    input: { mode: "direct", viewExit: 0, viewShasum: SHA_A, localSha1: SHA_A },
    state: "NPM_PUBLISHED",
  },
  {
    name: "direct published with shasum mismatch blocked",
    input: { mode: "direct", viewExit: 0, viewShasum: SHA_B, localSha1: SHA_A },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "caller-confirmed match is artifact verified",
    input: {
      mode: "direct",
      viewExit: 0,
      viewShasum: SHA_A,
      localSha1: SHA_A,
      artifactVerified: true,
    },
    state: "ARTIFACT_VERIFIED",
  },
  {
    name: "staged success awaits operator 2fa",
    input: {
      mode: "staged",
      viewExit: 1,
      viewErrorCode: "E404",
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "stage",
    },
    state: "AWAITING_OPERATOR_2FA",
  },
  {
    name: "direct submit ok but view still missing is blocked",
    input: {
      mode: "direct",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "publish",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "E409 staged rerun with view 404 and conflict outcome awaits operator",
    input: {
      mode: "staged",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 1,
      submitErrorCode: "E409",
      submitKind: "stage",
      submitOutcome: "conflict",
    },
    state: "AWAITING_OPERATOR_2FA",
  },
  {
    name: "E409-shaped staged rerun without explicit outcome awaits operator",
    input: {
      mode: "staged",
      viewExit: 1,
      viewErrorCode: "E404",
      localSha1: SHA_A,
      submitExit: 1,
      submitErrorCode: "E409",
      submitKind: "stage",
    },
    state: "AWAITING_OPERATOR_2FA",
  },
  {
    name: "staged ok with 5xx view is blocked not awaiting",
    input: {
      mode: "staged",
      viewExit: 503,
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "stage",
      submitOutcome: "ok",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "staged conflict with network view is blocked not awaiting",
    input: {
      mode: "staged",
      viewExit: 1,
      viewErrorCode: "ECONNRESET",
      localSha1: SHA_A,
      submitExit: 1,
      submitErrorCode: "E409",
      submitKind: "stage",
      submitOutcome: "conflict",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "staged ok with auth view is blocked not awaiting",
    input: {
      mode: "staged",
      viewExit: 1,
      viewErrorCode: "E401",
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "stage",
      submitOutcome: "ok",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "staged auth-failed outcome is publication failed",
    input: {
      mode: "staged",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 1,
      submitKind: "stage",
      submitOutcome: "auth-failed",
    },
    state: "PUBLICATION_FAILED",
  },
  {
    name: "staged failed outcome is blocked not awaiting",
    input: {
      mode: "staged",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 1,
      submitKind: "stage",
      submitOutcome: "failed",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "E409 with view 404 and no stage evidence is blocked",
    input: {
      mode: "direct",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 409,
      submitErrorCode: "E409",
      submitKind: "publish",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "E409 alone never outranks published view evidence",
    input: {
      mode: "direct",
      viewExit: 0,
      viewShasum: SHA_A,
      localSha1: SHA_A,
      submitExit: 409,
      submitErrorCode: "E409",
      submitKind: "skipped-existing",
    },
    state: "NPM_PUBLISHED",
  },
  {
    name: "auth submit failure is publication failed",
    input: {
      mode: "direct",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 1,
      submitErrorCode: "E401",
      submitKind: "publish",
    },
    state: "PUBLICATION_FAILED",
  },
  {
    name: "OIDC submit failure is publication failed",
    input: {
      mode: "staged",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 1,
      submitErrorCode: "OIDC",
      submitKind: "stage",
    },
    state: "PUBLICATION_FAILED",
  },
  {
    name: "network view failure is blocked unverified",
    input: {
      mode: "direct",
      viewExit: 1,
      viewErrorCode: "ECONNRESET",
      localSha1: SHA_A,
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "registry 5xx view failure is blocked unverified",
    input: { mode: "direct", viewExit: 503, localSha1: SHA_A },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "skipped-existing with match is published",
    input: {
      mode: "direct",
      viewExit: 0,
      viewShasum: SHA_A,
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "skipped-existing",
    },
    state: "NPM_PUBLISHED",
  },
  {
    name: "skipped-existing with mismatch is blocked",
    input: {
      mode: "direct",
      viewExit: 0,
      viewShasum: SHA_B,
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "skipped-existing",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "skipped-existing but view missing is blocked",
    input: {
      mode: "direct",
      viewExit: 404,
      localSha1: SHA_A,
      submitExit: 0,
      submitKind: "skipped-existing",
    },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "missing view before any submit requests publication",
    input: { mode: "staged", viewExit: 404, localSha1: SHA_A },
    state: "PUBLICATION_REQUESTED",
  },
  {
    name: "built artifact without registry evidence",
    input: { mode: "direct", localSha1: SHA_A },
    state: "ARTIFACT_BUILT",
  },
  {
    name: "no evidence at all is blocked",
    input: { mode: "direct" },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "explicit null view without evidence is blocked",
    input: { mode: "direct", viewExit: null },
    state: "BLOCKED_UNVERIFIED",
  },
  {
    name: "explicit null view with local fingerprint is artifact built",
    input: { mode: "direct", viewExit: null, localSha1: SHA_A },
    state: "ARTIFACT_BUILT",
  },
  {
    name: "published without local shasum cannot verify",
    input: { mode: "direct", viewExit: 0, viewShasum: SHA_A },
    state: "BLOCKED_UNVERIFIED",
  },
];

for (const entry of cases) {
  test(`classifyRelease: ${entry.name}`, () => {
    const result = classifyRelease(entry.input);
    assert.equal(result.state, entry.state);
    assert.equal(typeof result.reason, "string");
    assert.notEqual(result.reason.length, 0);
  });
}

test("classifyRelease is case-insensitive on shasums", () => {
  const result = classifyRelease({
    mode: "direct",
    viewExit: 0,
    viewShasum: SHA_A.toUpperCase(),
    localSha1: SHA_A,
  });
  assert.equal(result.state, "NPM_PUBLISHED");
});

test("classifyRelease rejects an unknown mode as blocked", () => {
  const result = classifyRelease({ mode: "yolo", viewExit: 404, localSha1: SHA_A });
  assert.equal(result.state, "BLOCKED_UNVERIFIED");
});

test("E409 staged rerun with non-zero submit exit awaits operator", () => {
  const result = classifyRelease({
    mode: "staged",
    viewExit: 1,
    viewErrorCode: "E404",
    localSha1: SHA_A,
    submitExit: 1,
    submitKind: "stage",
    submitErrorCode: "E409",
    submitOutcome: "conflict",
  });
  assert.equal(result.state, "AWAITING_OPERATOR_2FA");
  assert.match(result.reason, /E409|conflict/);
});

test("staged submit ok with non-404 view is STATE_INVALID blocked", () => {
  const result = classifyRelease({
    mode: "staged",
    viewExit: 503,
    localSha1: SHA_A,
    submitExit: 0,
    submitKind: "stage",
    submitOutcome: "ok",
  });
  assert.equal(result.state, "BLOCKED_UNVERIFIED");
  assert.match(result.reason, /STATE_INVALID/);
});

test("fingerprintFile hashes a tarball stream", async () => {
  const dir = mkdtempSync(join(tmpdir(), "release-classify-"));
  try {
    const file = join(dir, "sample.tgz");
    writeFileSync(file, "hello release\n");
    const fp = await fingerprintFile(file);
    assert.match(fp.sha1, /^[0-9a-f]{40}$/);
    assert.match(fp.sha512, /^[0-9a-f]{128}$/);
    assert.ok(fp.integrity.startsWith("sha512-"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI classify prints JSON state and reason", () => {
  const dir = mkdtempSync(join(tmpdir(), "release-classify-cli-"));
  try {
    const input = join(dir, "input.json");
    writeFileSync(input, JSON.stringify({ mode: "direct", viewExit: 404, localSha1: SHA_A }));
    const out = execFileSync(process.execPath, [join(HERE, "release-classify.mjs"), "classify", input], {
      encoding: "utf8",
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.state, "PUBLICATION_REQUESTED");
    assert.equal(typeof parsed.reason, "string");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI fingerprint prints sha1 and sha512 JSON", () => {
  const dir = mkdtempSync(join(tmpdir(), "release-classify-fp-"));
  try {
    const file = join(dir, "sample.tgz");
    writeFileSync(file, "hello release\n");
    const out = execFileSync(process.execPath, [join(HERE, "release-classify.mjs"), "fingerprint", file], {
      encoding: "utf8",
    });
    const parsed = JSON.parse(out);
    assert.match(parsed.sha1, /^[0-9a-f]{40}$/);
    assert.match(parsed.sha512, /^[0-9a-f]{128}$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
