// Use discriminated unions for exhaustive ok/error narrowing; tsc
// validates types and these tests validate behavior.
import { describe, it, expect } from "vite-plus/test";

import type { WorkerResponse } from "../../src/lib/contracts/types.ts";

function describeResult(res: WorkerResponse): string {
  if (res.ok) return `ok:${res.status}`;
  return `err:${res.status}`;
}

describe("WorkerResponse", () => {
  it("narrows the ok branch and carries status/json", () => {
    expect(describeResult({ ok: true, status: 200, text: "{}", json: {} })).toBe("ok:200");
  });

  it("narrows the err branch instead of faking success", () => {
    expect(describeResult({ ok: false, status: 401, text: "unauthorized" })).toBe("err:401");
  });
});
