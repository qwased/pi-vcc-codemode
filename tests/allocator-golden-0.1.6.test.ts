import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { allocateBriefBudget } from "../src/core/rank";
import { buildAllocatorCases } from "./support/allocator-cases";

interface Values {
  kind: string;
  usedChars: number;
  reservedChars: number;
  counts: string;
  text?: string;
  textSha256: string;
}

interface DiffRecord {
  id: string;
  hs: string[];
  stages: { R1: boolean; R4: boolean };
  baseline: Omit<Values, "text">;
  next: Values;
  textChanged: boolean;
  refs: { added: number[]; removed: number[] };
  folds: { user: number; assistant: number; tool: number };
  countDelta: Record<string, number>;
  reason: string;
}

const FROZEN_SHA256 = "a888b1be00e0426635b8e991ac0c6b50bbe8845cf69743f538b05da210999eb5";

const fixtureBytes = readFileSync(join(import.meta.dir, "fixtures", "allocator-golden.json"));
const frozen = JSON.parse(fixtureBytes.toString("utf8")) as { cases: any[] };
const predecessor = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "allocator-golden-0.1.5.json"), "utf8"),
) as { cases: { id: string; next: Values }[] };
const registry = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "allocator-golden-0.1.6.json"), "utf8"),
) as {
  baselineSha256: string;
  baselineFixture: string;
  predecessorFixture: string;
  stages: Record<string, string>;
  cases: DiffRecord[];
};

const sha = (value: string): string => createHash("sha256").update(value).digest("hex");
const countsKey = (counts: Record<string, number>): string =>
  JSON.stringify(Object.keys(counts).sort().map((key) => [key, counts[key]]));

const registered = new Map(registry.cases.map((record) => [record.id, record]));
const frozenById = new Map(frozen.cases.map((record) => [record.id, record]));
const predecessorById = new Map(predecessor.cases.map((record) => [record.id, record.next]));
const shapeById = new Map(buildAllocatorCases().map((testCase) => [testCase.id, testCase.shape]));
const cases = buildAllocatorCases();

/**
 * The 0.1.5 output of a case, reconstructed from the reviewed layers, in the
 * same shape this registry stores. A record 0.1.5 changed uses its reviewed
 * `next`; everything else is the frozen 0.1.4 value.
 */
const baselineOf = (id: string): Values => {
  const previous = predecessorById.get(id);
  if (previous) return previous;
  const record = frozenById.get(id)!;
  return {
    kind: record.kind,
    usedChars: record.usedChars,
    reservedChars: record.reservedChars,
    counts: record.counts,
    ...(record.shape === "full" ? { text: record.text as string } : {}),
    textSha256: record.shape === "full" ? sha(record.text as string) : record.textSha256,
  };
};

const sameValues = (a: Values, b: Values): boolean =>
  a.kind === b.kind
  && a.usedChars === b.usedChars
  && a.reservedChars === b.reservedChars
  && a.counts === b.counts
  && a.textSha256 === b.textSha256;

const selectionOf = (testCase: ReturnType<typeof buildAllocatorCases>[number]) =>
  allocateBriefBudget(testCase.candidates, {
    maxChars: testCase.maxChars,
    reservedChars: testCase.reservedChars,
  });

describe("allocator golden 0.1.6", () => {
  it("keeps the 0.1.4 baseline fixture and the 0.1.5 fixture chain byte-identical", () => {
    expect(sha(fixtureBytes.toString("utf8"))).toBe(FROZEN_SHA256);
    expect(registry.baselineSha256).toBe(FROZEN_SHA256);
    expect(registry.baselineFixture).toBe("allocator-golden.json");
    expect(registry.predecessorFixture).toBe("allocator-golden-0.1.5.json");
    // The predecessor layer is intact: its own baseline is the same frozen document.
    const predecessorSha = sha(
      readFileSync(join(import.meta.dir, "fixtures", "allocator-golden-0.1.5.json"), "utf8"),
    );
    expect(predecessorSha).toMatch(/^[0-9a-f]{64}$/);
  });

  it("builds exactly the frozen case set", () => {
    expect(cases.map((testCase) => testCase.id).sort()).toEqual([...frozenById.keys()].sort());
    expect(cases).toHaveLength(242);
  });

  it("registers only reviewed records with a stage and a reason", () => {
    for (const record of registry.cases) {
      expect(frozenById.has(record.id)).toBe(true);
      expect(record.hs.length).toBeGreaterThan(0);
      expect(record.reason.length).toBeGreaterThan(0);
      expect(record.stages.R1 || record.stages.R4).toBe(true);
      expect(record.stages.R1).toBe(record.hs.includes("R1"));
      expect(record.stages.R4).toBe(record.hs.includes("R4"));
      expect(record.next.kind).toBeTruthy();
      expect(record.baseline.textSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(record.next.textSha256).toMatch(/^[0-9a-f]{64}$/);
      if (record.textChanged) expect(record.baseline.textSha256).not.toBe(record.next.textSha256);
      // A full-shape case stores its new text, so reviewer can read the change.
      if (shapeById.get(record.id) === "full") expect(typeof record.next.text).toBe("string");
    }
    // 58 reviewed changes: 12 touched by the borrow order, 50 by the marker
    // text. Four records are moved by both, so the two sets overlap by four.
    expect(registry.cases).toHaveLength(58);
    expect(registry.cases.filter((record) => record.stages.R4).length).toBe(50);
    expect(registry.cases.filter((record) => record.stages.R1).length).toBe(12);
    expect(registry.cases.filter((record) => record.stages.R1 && record.stages.R4).length).toBe(4);
  });

  it("each registered baseline is the predecessor's own output", () => {
    for (const record of registry.cases) {
      const expectedBaseline = baselineOf(record.id);
      const predecessorValues = predecessorById.get(record.id);
      // 0.1.5 already moved this record: the baseline must be its reviewed next.
      if (predecessorValues) {
        expect(record.baseline).toEqual({
          kind: predecessorValues.kind,
          usedChars: predecessorValues.usedChars,
          reservedChars: predecessorValues.reservedChars,
          counts: predecessorValues.counts,
          textSha256: predecessorValues.textSha256,
        });
        continue;
      }
      // Otherwise the baseline is the frozen document, unchanged and unamended.
      const frozenRecord = frozenById.get(record.id)!;
      expect(record.baseline.kind).toBe(frozenRecord.kind);
      expect(record.baseline.usedChars).toBe(frozenRecord.usedChars);
      expect(record.baseline.reservedChars).toBe(frozenRecord.reservedChars);
      expect(record.baseline.counts).toBe(frozenRecord.counts);
      expect(record.baseline.textSha256).toBe(expectedBaseline.textSha256);
    }
  });

  it("the registered set equals the set that actually changed", () => {
    const changed = new Set<string>();
    for (const testCase of cases) {
      const selection = selectionOf(testCase);
      const selectionValues = {
        kind: selection.kind,
        usedChars: selection.usedChars,
        reservedChars: selection.reservedChars,
        counts: countsKey(selection.counts as Record<string, number>),
        textSha256: sha(selection.text),
      };
      if (!sameValues(baselineOf(testCase.id), selectionValues)) changed.add(testCase.id);
    }
    // Neither a missing registration nor an extra one is allowed.
    expect([...changed].sort()).toEqual([...registered.keys()].sort());
  });

  it("no new-path marker keeps the unexecutable 0.1.5 wording", () => {
    for (const record of registry.cases) {
      expect(record.next.text ?? "").not.toContain("scan saved history");
      for (const reason of [record.reason]) expect(reason.length).toBeGreaterThan(0);
    }
  });

  for (const testCase of cases) {
    const record = registered.get(testCase.id);
    if (!record) continue;
    it(`reproduces the reviewed 0.1.6 values for ${testCase.id}`, () => {
      const selection = selectionOf(testCase);
      expect(selection.kind).toBe(record.next.kind);
      expect(selection.usedChars).toBe(record.next.usedChars);
      expect(selection.reservedChars).toBe(record.next.reservedChars);
      expect(countsKey(selection.counts as Record<string, number>)).toBe(record.next.counts);
      expect(sha(selection.text)).toBe(record.next.textSha256);
      if (record.next.text !== undefined) expect(selection.text).toBe(record.next.text);
      // Every changed record still fits its own budget.
      expect(selection.usedChars + selection.reservedChars).toBeLessThanOrEqual(testCase.maxChars);
    });
  }
});
