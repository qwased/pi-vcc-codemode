import { describe, expect, it } from "bun:test";
import { allocateBriefBudget } from "../src/core/rank";
import { buildBriefCandidates } from "../src/core/brief";
import { normalizeToolParams, parseToolRequest, type RecallToolParams } from "../src/core/recall-request";
import type { NormalizedBlock } from "../src/types";

/**
 * 0.1.6: both body markers carry a recovery hint a reader can copy verbatim.
 * `scan` requires a query, so the old `scan saved history #a..#b` text was not
 * executable at all; `recall range:[a, b]` parses as a range action.
 *
 * The marker is still navigation, never a claim about success or current state:
 * these assertions cover the parse, not the truth of what was omitted.
 */

const rangeOf = (marker: string): [number, number] | undefined => {
  const match = marker.match(/recall range:\[(\d+), (\d+)\]/);
  return match ? [Number(match[1]), Number(match[2])] : undefined;
};

/** The hint exactly as the marker prints it, passed through the tool's repair seam. */
const requestFor = (marker: string) => {
  const range = rangeOf(marker);
  expect(range).toBeDefined();
  const params = normalizeToolParams({ range: `[${range![0]}, ${range![1]}]` });
  return parseToolRequest(params as RecallToolParams);
};

const markerLines = (text: string): string[] =>
  text.split("\n").filter((line) => line.includes("omitted") && !line.includes("of "));

const textSelection = (count: number) => {
  const blocks: NormalizedBlock[] = Array.from({ length: count }, (_, i) => ({
    kind: "user" as const,
    text: `user ${i} ${"x".repeat(300)}`,
    sourceIndex: 2 + i * 3,
  }));
  return allocateBriefBudget(buildBriefCandidates(blocks), { maxChars: 500 });
};

const codemodeBlocks = (count: number, withGoal = true): NormalizedBlock[] =>
  Array.from({ length: count }, (_, i) => ({
    kind: "tool_call" as const,
    name: "codemode",
    args: {
      code: withGoal
        ? `// goal: step ${i}
await tools.bash({ command: "echo ${i}" });`
        : `await tools.bash({ command: "echo ${i}" });`,
    },
    sourceIndex: 10 + i * 2,
  }));

describe("0.1.6: omission markers are executable", () => {
  it("a user-text marker range parses as a range action, not scan or invalid", () => {
    const selection = textSelection(8);
    expect(selection.kind).toBe("ok");
    const marker = markerLines(selection.text).find((line) => line.startsWith("["));
    expect(marker).toBeDefined();
    expect(marker!).toMatch(/^\[\d+ older user messages omitted; recall range:\[\d+, \d+\]\]$/);
    const request = requestFor(marker!);
    expect(request.action.kind).toBe("range");
    expect(request.ignored).toBeUndefined();
    if (request.action.kind === "range") {
      expect(request.action.range).toEqual(rangeOf(marker!));
      expect(request.action.page).toBe(1);
    }
    // The unexecutable 0.1.5 wording is gone from the new path.
    expect(marker).not.toContain("scan saved history");
  });

  it("a tool marker range parses as a range action and names the intent count", () => {
    const selection = allocateBriefBudget(buildBriefCandidates(codemodeBlocks(14)), { maxChars: 300 });
    expect(selection.kind).toBe("ok");
    const marker = markerLines(selection.text).find((line) => line.includes("tool-call entries omitted"));
    expect(marker).toBeDefined();
    expect(marker!).toMatch(
      /^\* \(\d+ earlier tool-call entries omitted, \d+ with intent; recall range:\[\d+, \d+\]\)$/,
    );
    const request = requestFor(marker!);
    expect(request.action.kind).toBe("range");
    if (request.action.kind === "range") expect(request.action.range).toEqual(rangeOf(marker!));
    expect(marker).not.toContain("scan saved history");
    // Navigation only: no word claims that the omitted step ran or finished.
    expect(marker!).not.toMatch(/done|verified|success|completed|passed/i);
  });

  it("an assistant-text marker uses the same executable shape", () => {
    const blocks: NormalizedBlock[] = Array.from({ length: 8 }, (_, i) => ({
      kind: "assistant" as const,
      text: `assistant ${i} ${"y".repeat(300)}`,
      sourceIndex: 30 + i,
    }));
    const selection = allocateBriefBudget(buildBriefCandidates(blocks), { maxChars: 500 });
    const marker = markerLines(selection.text).find((line) => line.startsWith("["));
    expect(marker!).toMatch(/^\[\d+ older assistant messages omitted; recall range:\[\d+, \d+\]\]$/);
    expect(requestFor(marker!).action.kind).toBe("range");
  });

  it("a tool marker without annotated rows keeps the plain count (no fake intent number)", () => {
    const selection = allocateBriefBudget(buildBriefCandidates(codemodeBlocks(14, false)), { maxChars: 300 });
    expect(selection.kind).toBe("ok");
    const marker = markerLines(selection.text).find((line) => line.includes("tool-call entries omitted"));
    expect(marker!).toContain("omitted");
    expect(marker!).not.toContain("with intent");
    // The range is still usable, so the reader can recover the calls themselves.
    expect(requestFor(marker!).action.kind).toBe("range");
  });

  it("a marker with no numeric range makes no recall claim at all", () => {
    const blocks: NormalizedBlock[] = Array.from({ length: 8 }, (_, i) => ({
      kind: "user" as const,
      text: `no ref ${i} ${"z".repeat(300)}`,
    }));
    const selection = allocateBriefBudget(buildBriefCandidates(blocks), { maxChars: 500 });
    const marker = markerLines(selection.text).find((line) => line.startsWith("["));
    expect(marker!).toMatch(/^\[\d+ older user messages omitted\]$/);
    expect(marker!).not.toContain("recall");
    expect(marker!).not.toContain("scan saved history");
  });
});
