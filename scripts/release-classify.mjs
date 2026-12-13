#!/usr/bin/env node
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export const RELEASE_STATES = [
  "ARTIFACT_BUILT",
  "PUBLICATION_REQUESTED",
  "NPM_STAGED",
  "AWAITING_OPERATOR_2FA",
  "NPM_PUBLISHED",
  "ARTIFACT_VERIFIED",
  "GITHUB_RELEASE_FINALIZED",
  "RELEASE_COMPLETE",
  "BLOCKED_UNVERIFIED",
  "PUBLICATION_FAILED",
];

const AUTH_CODES = ["E401", "E403", "ENEEDAUTH", "401", "403", "OIDC"];
const NETWORK_CODES = [
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EPIPE",
  "FETCH_ERROR",
  "ERR_NETWORK",
];

function normalizeCode(value) {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase();
}

function codeText(...values) {
  return values.map(normalizeCode).filter((value) => value.length > 0).join(" ");
}

function isAuthEvidence(...values) {
  const text = codeText(...values);
  if (text.length === 0) return false;
  return AUTH_CODES.some((code) => text.includes(code));
}

function isNetworkEvidence(...values) {
  const text = codeText(...values);
  if (text.length === 0) return false;
  if (NETWORK_CODES.some((code) => text.includes(code))) return true;
  const hits = text.match(/\b(\d{3})\b/g) ?? [];
  return hits.some((hit) => Number(hit) >= 500 && Number(hit) <= 599);
}

function isNotFound(viewExit, ...values) {
  if (viewExit === 404) return true;
  const text = codeText(...values);
  return text.includes("E404") || text.includes("NOT_FOUND") || /\b404\b/.test(text);
}

function normalizeShasum(value) {
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase();
}

const SUBMIT_OUTCOMES = ["ok", "conflict", "auth-failed", "failed"];

function hasSubmitEvidence(input) {
  if (input.submitKind === "none") return false;
  if (input.submitOutcome !== undefined && input.submitOutcome !== null && String(input.submitOutcome).trim() !== "") return true;
  if (input.submitKind !== undefined && input.submitKind !== null) return true;
  return input.submitExit !== undefined && input.submitExit !== null;
}

function deriveSubmitOutcome(input, { submitExit, submitKind, submitErrorCode, errorCode }) {
  const raw = typeof input.submitOutcome === "string" ? input.submitOutcome.trim().toLowerCase() : "";
  if (raw !== "") return raw;
  //NOTE: legacy callers without submitOutcome are normalized from exit/code so old JSON still classifies.
  if (submitKind === "none" || submitKind === "skipped-existing") return null;
  if (isAuthEvidence(submitErrorCode, errorCode)) return "auth-failed";
  const e409 = codeText(submitErrorCode, errorCode).includes("E409") || submitExit === 409;
  if (e409 && submitExit !== 0) return "conflict";
  if (submitExit === 0) return "ok";
  if (submitExit !== null) return "failed";
  if (submitErrorCode !== null && submitErrorCode !== undefined && String(submitErrorCode).length > 0) return "failed";
  return null;
}

export function classifyRelease(input = {}) {
  const mode = typeof input.mode === "string" ? input.mode.trim().toLowerCase() : "direct";
  if (mode !== "direct" && mode !== "staged") {
    return { state: "BLOCKED_UNVERIFIED", reason: `unknown release mode: ${String(input.mode)}` };
  }
  const localSha1 = normalizeShasum(input.localSha1);
  const viewShasum = normalizeShasum(input.viewShasum);
  const viewExit = typeof input.viewExit === "number" ? input.viewExit : null;
  const submitExit = typeof input.submitExit === "number" ? input.submitExit : null;
  const submitKind = typeof input.submitKind === "string" ? input.submitKind : null;
  const submitErrorCode = input.submitErrorCode ?? input.submitError ?? null;
  const viewErrorCode = input.viewErrorCode ?? input.viewError ?? null;
  const errorCode = input.errorCode ?? null;
  const submitOutcomeRaw = typeof input.submitOutcome === "string" ? input.submitOutcome.trim().toLowerCase() : "";
  if (submitOutcomeRaw !== "" && !SUBMIT_OUTCOMES.includes(submitOutcomeRaw)) {
    return { state: "BLOCKED_UNVERIFIED", reason: `unknown submit outcome: ${String(input.submitOutcome)}` };
  }
  const submitOutcome = deriveSubmitOutcome(input, { submitExit, submitKind, submitErrorCode, errorCode });
  const e409Evidence = codeText(submitErrorCode, errorCode).includes("E409") || submitExit === 409;

  if (viewExit === 0) {
    if (localSha1.length === 0 || viewShasum.length === 0) {
      return {
        state: "BLOCKED_UNVERIFIED",
        reason: "registry view succeeded but a shasum is missing, so the artifact cannot be verified",
      };
    }
    if (viewShasum !== localSha1) {
      return {
        state: "BLOCKED_UNVERIFIED",
        reason: "registry dist.shasum does not match the local tarball sha1",
      };
    }
    if (input.artifactVerified === true) {
      return { state: "ARTIFACT_VERIFIED", reason: "published shasum matches and caller confirmed verification" };
    }
    return { state: "NPM_PUBLISHED", reason: "registry view succeeded and dist.shasum matches local tarball" };
  }

  if (submitOutcome === "auth-failed" || isAuthEvidence(submitErrorCode, errorCode)) {
    return {
      state: "PUBLICATION_FAILED",
      reason: "submit failed with an auth/OIDC error; check trusted publishing and npm-publish environment",
    };
  }

  const stagedSubmit = mode === "staged" && submitKind === "stage";
  const stageOk = stagedSubmit && submitOutcome === "ok";
  const stageConflict = stagedSubmit && submitOutcome === "conflict";
  const view404 = isNotFound(viewExit, viewErrorCode, errorCode);

  if (view404) {
    if (stageOk) {
      return {
        state: "AWAITING_OPERATOR_2FA",
        reason: "package is missing-or-staged and stage submit succeeded; operator 2FA approval pending",
      };
    }
    if (stageConflict) {
      //NOTE: staged rerun E409 means a prior stage already exists; awaiting operator, never proof of publication.
      return {
        state: "AWAITING_OPERATOR_2FA",
        reason: "staged rerun conflict (E409): prior stage already submitted and registry still 404; operator 2FA approval pending, not published",
      };
    }
    if (!hasSubmitEvidence(input)) {
      return {
        state: "PUBLICATION_REQUESTED",
        reason: "package not found on registry and no submit evidence yet",
      };
    }
    if (submitOutcome === "conflict" || e409Evidence) {
      return {
        state: "BLOCKED_UNVERIFIED",
        reason: "E409 alone is not proof: registry still 404 and no staged stage-ok/conflict evidence",
      };
    }
    if (submitKind === "skipped-existing") {
      return {
        state: "BLOCKED_UNVERIFIED",
        reason: "submit was skipped as existing but registry view does not show the package",
      };
    }
    return {
      state: "BLOCKED_UNVERIFIED",
      reason: "direct submit unverified: registry still 404 after bounded poll, never treat as success",
    };
  }

  if (stageOk || stageConflict) {
    return {
      state: "BLOCKED_UNVERIFIED",
      reason: `STATE_INVALID: staged submit outcome is ${submitOutcome} but registry view is not E404 (viewExit=${String(viewExit)}); refusing clean AWAITING_OPERATOR_2FA`,
    };
  }

  if (isNetworkEvidence(viewErrorCode, viewExit, errorCode)) {
    return { state: "BLOCKED_UNVERIFIED", reason: "registry view failed with a network or 5xx error" };
  }
  if (isAuthEvidence(viewErrorCode)) {
    return { state: "BLOCKED_UNVERIFIED", reason: "registry view failed with an auth error; evidence is untrusted" };
  }
  if (isNetworkEvidence(submitErrorCode, submitExit)) {
    return { state: "BLOCKED_UNVERIFIED", reason: "submit failed with a network or 5xx error" };
  }
  if (submitOutcome === "failed") {
    return { state: "PUBLICATION_FAILED", reason: submitExit !== null ? `submit failed with exit ${submitExit}` : "submit failed" };
  }
  if (hasSubmitEvidence(input) && submitExit !== null && submitExit !== 0) {
    return { state: "PUBLICATION_FAILED", reason: `submit failed with exit ${submitExit}` };
  }
  if (!hasSubmitEvidence(input) && viewExit === null) {
    if (localSha1.length > 0) {
      return { state: "ARTIFACT_BUILT", reason: "local tarball fingerprint present and no registry evidence yet" };
    }
    return { state: "BLOCKED_UNVERIFIED", reason: "no local fingerprint and no registry evidence" };
  }
  return { state: "BLOCKED_UNVERIFIED", reason: "insufficient or inconclusive registry evidence" };
}

export async function fingerprintFile(path) {
  const sha1 = createHash("sha1");
  const sha512 = createHash("sha512");
  const stream = createReadStream(path);
  for await (const chunk of stream) {
    sha1.update(chunk);
    sha512.update(chunk);
  }
  const digest512 = sha512.digest();
  return {
    sha1: sha1.digest("hex"),
    sha512: digest512.toString("hex"),
    integrity: `sha512-${digest512.toString("base64")}`,
  };
}

async function main(argv) {
  const [command, arg] = argv;
  if (command === "classify") {
    if (typeof arg !== "string" || arg.length === 0) {
      process.stderr.write("usage: release-classify.mjs classify <input.json>\n");
      process.exitCode = 2;
      return;
    }
    const parsed = JSON.parse(await readFile(arg, "utf8"));
    process.stdout.write(`${JSON.stringify(classifyRelease(parsed))}\n`);
    return;
  }
  if (command === "fingerprint") {
    if (typeof arg !== "string" || arg.length === 0) {
      process.stderr.write("usage: release-classify.mjs fingerprint <tarball>\n");
      process.exitCode = 2;
      return;
    }
    process.stdout.write(`${JSON.stringify(await fingerprintFile(arg))}\n`);
    return;
  }
  process.stderr.write("usage: release-classify.mjs classify <input.json> | fingerprint <tarball>\n");
  process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`release-classify: ${error.message}\n`);
    process.exitCode = 1;
  }
}
