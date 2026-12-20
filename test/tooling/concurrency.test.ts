// @vitest-environment node
import { expect, it } from "vite-plus/test";

import { mapConcurrent } from "../../data/concurrency.ts";

it("bounds concurrent work while retaining the input order", async () => {
  let active = 0;
  let maximum = 0;
  const result = await mapConcurrent([3, 2, 1, 0], 2, async (value) => {
    active++;
    maximum = Math.max(maximum, active);
    await new Promise<void>((resolve) => setTimeout(resolve, value));
    active--;
    return value * 2;
  });
  expect(result).toEqual([6, 4, 2, 0]);
  expect(maximum).toBe(2);
});

it("propagates read failures rather than silently dropping items", async () => {
  await expect(
    mapConcurrent([1], 2, async () => {
      throw new Error("unreadable");
    }),
  ).rejects.toThrow("unreadable");
});
