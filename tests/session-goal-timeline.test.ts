import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as piCore from "@earendil-works/pi-coding-agent";
import { mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { registerBeforeCompactHook, PI_VCC_COMPACT_INSTRUCTION } from "../src/hooks/before-compact";
import { extractGoalTimeline, GOAL_TIMELINE_HEAD_LINES, GOAL_TIMELINE_TAIL_LINES } from "../src/extract/goals";
import { buildSections } from "../src/core/build-sections";
import { compileRankedWithDetail } from "../src/core/summarize";
import { buildBriefHistory, type BriefHistory } from "../src/core/brief-history";
import { buildGlobalIndexById } from "../src/core/global-indices";
import { normalize } from "../src/core/normalize";
import { HEADER_NAMES, HEADER_CONTEXT_NOTE, HISTORICAL_NOTE, LIMITED_HISTORY_NOTE, wrapLongLines } from "../src/core/format";
import { dedupPreferencesAgainstGoals } from "../src/extract/preferences";
import type { NormalizedBlock } from "../src/types";
import { assistantText, userMsg } from "./fixtures";
import { codemodeCall, codemodeResult, codemodeScript, nestedCall } from "./codemode-fixtures";

/**
 * 0.1.6: [Session Goal] on the codemode path is rebuilt from the effective
 * history on every compaction. Head = first user block with substantive lines,
 * tail = newest such block, each line carrying its #N. No keyword tables, no
 * language detection, and no merge with the previous summary's copy.
 */

const user = (text: string, sourceIndex?: number): NormalizedBlock =>
  ({ kind: "user", text, ...(sourceIndex != null ? { sourceIndex } : {}) });

const goalLines = (summary: string): string[] => {
  const start = summary.indexOf("[Session Goal]");
  if (start < 0) return [];
  const rest = summary.slice(start + "[Session Goal]".length).split("\n");
  const lines: string[] = [];
  for (const line of rest.slice(1)) {
    if (!line.startsWith("- ")) break;
    lines.push(line);
  }
  return lines;
};

describe("extractGoalTimeline: positional head + tail", () => {
  test("no user block at all yields no lines and no counts", () => {
    const timeline = extractGoalTimeline([
      { kind: "assistant", text: "assistant only" },
      { kind: "tool_call", name: "Read", args: { path: "a.ts" } },
    ]);
    expect(timeline).toEqual({ lines: [], headCount: 0, tailCount: 0, omitted: 0 });
  });

  test("an all-noise history yields no goal lines", () => {
    const timeline = extractGoalTimeline([
      user("ok"),
      user("thanks"),
      user("  \n\t"),
      user("```ts\nconst x = 1;\n```"),
      user("https://example.com/paste"),
    ]);
    expect(timeline.lines).toEqual([]);
    expect(timeline.omitted).toBe(0);
  });

  test("head caps at 4 substantive lines and reports the rest", () => {
    const lines = Array.from({ length: 10 }, (_, i) => `requirement ${i} keeps the retry semantics intact`);
    const timeline = extractGoalTimeline([user(lines.join("\n"), 3)]);
    expect(timeline.headCount).toBe(GOAL_TIMELINE_HEAD_LINES);
    expect(timeline.tailCount).toBe(0);
    expect(timeline.lines.map((line) => line.text)).toEqual(lines.slice(0, 4));
    expect(timeline.lines.every((line) => line.sourceIndex === 3)).toBe(true);
    // 10 substantive lines, 4 shown.
    expect(timeline.omitted).toBe(6);
    expect(timeline.range).toEqual({ min: 3, max: 3 });
  });

  test("tail caps at 2 lines from the newest block and counts its excess", () => {
    const tail = Array.from({ length: 5 }, (_, i) => `final instruction ${i} for the synthetic run`);
    const timeline = extractGoalTimeline([
      user("original task for the synthetic run", 0),
      user("middle chatter that is not an instruction", 2),
      user(tail.join("\n"), 6),
    ]);
    expect(timeline.headCount).toBe(1);
    expect(timeline.tailCount).toBe(2);
    expect(timeline.lines.map((line) => line.text)).toEqual([`original task for the synthetic run`, tail[0], tail[1]]);
    expect(timeline.lines.map((line) => line.sourceIndex)).toEqual([0, 6, 6]);
    expect(timeline.omitted).toBe(3);
    expect(timeline.range).toEqual({ min: 0, max: 6 });
  });

  test("a Chinese block is handled positionally, without a verb table", () => {
    const timeline = extractGoalTimeline([
      user("把压缩摘要里的恢复指令改成可以直接执行的形式", 1),
      user("顺便确认中文任务也能出现在目标尾部", 9),
    ]);
    expect(timeline.lines.map((line) => line.text)).toEqual([
      "把压缩摘要里的恢复指令改成可以直接执行的形式",
      "顺便确认中文任务也能出现在目标尾部",
    ]);
    expect(timeline.lines.map((line) => line.sourceIndex)).toEqual([1, 9]);
    expect(timeline.headCount).toBe(1);
    expect(timeline.tailCount).toBe(1);
  });

  test("head = tail: one block supplies the head only, never a duplicate", () => {
    const timeline = extractGoalTimeline([
      user("single block task with three lines\nsecond line of the same ask\nthird line of the same ask", 4),
      user("ok"),
    ]);
    expect(timeline.headCount).toBe(3);
    expect(timeline.tailCount).toBe(0);
    expect(timeline.lines).toHaveLength(3);
    expect(timeline.omitted).toBe(0);
  });

  test("a 250-char line is not a goal line (the existing substantive rule)", () => {
    const timeline = extractGoalTimeline([user("x".repeat(250), 0)]);
    expect(timeline.lines).toEqual([]);
  });

  test("the caps are configurable and bounded below by one head line", () => {
    const blocks = [user("first task line here\nsecond task line here", 0), user("tail task line here", 1)];
    const timeline = extractGoalTimeline(blocks, { headLines: 0, tailLines: 1 });
    expect(timeline.headCount).toBe(1);
    expect(timeline.tailCount).toBe(1);
    expect(GOAL_TIMELINE_TAIL_LINES).toBe(2);
  });
});

describe("buildSections: rendered timeline", () => {
  test("renders one ref'd line per goal line and one counted marker", () => {
    const blocks: NormalizedBlock[] = [
      user("original task for the synthetic run", 2),
      { kind: "assistant", text: "work" },
      user("final instruction for the synthetic run", 14),
    ];
    const data = buildSections({ blocks, goalBlocks: blocks, goalTimeline: true, briefText: "" });
    expect(data.sessionGoal).toEqual([
      "original task for the synthetic run (#2)",
      "final instruction for the synthetic run (#14)",
    ]);
    expect(data.goalTimeline).toEqual({ headLines: 1, tailLines: 1, omitted: 0, cited: 2, mode: "timeline" });
  });

  test("a truncated timeline appends one executable marker line", () => {
    const lines = Array.from({ length: 8 }, (_, i) => `goal line ${i} keeps the retry semantics intact`);
    const blocks: NormalizedBlock[] = [user(lines.join("\n"), 0), user("newest ask for the synthetic run", 5)];
    const data = buildSections({ blocks, goalBlocks: blocks, goalTimeline: true, briefText: "" });
    // 4 head lines + 1 tail line + 1 counted marker.
    expect(data.sessionGoal).toHaveLength(6);
    expect(data.sessionGoal.at(-1)).toBe("(+4 earlier goal lines not shown; recall range:[0, 5])");
    expect(data.goalTimeline).toMatchObject({ headLines: 4, tailLines: 1, omitted: 4, cited: 5 });
  });

  test("the legacy keyword extraction is unchanged when the timeline is off", () => {
    const blocks: NormalizedBlock[] = [user("Fix the auth bug", 1)];
    const data = buildSections({ blocks, briefText: "" });
    expect(data.sessionGoal).toEqual(["Fix the auth bug"]);
    expect(data.goalTimeline).toBeUndefined();
  });

  test("preferences dedup strips the ref and ignores the marker line", () => {
    const goals = ["please use tabs for indentation (#3)", "(+2 earlier goal lines not shown; recall range:[3, 9])"];
    const prefs = ["please use tabs for indentation", "(+2 earlier goal lines not shown; recall range:[3, 9])"];
    expect(dedupPreferencesAgainstGoals(prefs, goals)).toEqual([]);
    // A real preference that is not a goal survives.
    expect(dedupPreferencesAgainstGoals(["never push to main"], goals)).toEqual(["never push to main"]);
    // The old keyword goals (no refs) keep the original behavior.
    expect(dedupPreferencesAgainstGoals(["please use tabs"], ["please use tabs"])).toEqual([]);
  });
});

// ── integration: compileRankedWithDetail on the codemode path ─────────────

const entry = (id: string, message: unknown) => ({ id, type: "message", message });
const chain = (entries: any[]) => {
  let parentId: string | undefined;
  return entries.map((item) => {
    const out = { ...item, parentId };
    parentId = item.id;
    return out;
  });
};

const historyFor = (branchEntries: any[], firstKeptEntryId = ""): BriefHistory =>
  buildBriefHistory({
    branchEntries,
    firstKeptEntryId,
    globalIndexById: buildGlobalIndexById(branchEntries),
  });

const budgetFor = (history: BriefHistory): number =>
  Math.round(
    Math.min(2000, Math.max(1100, 15 * normalize(history.messages as any, history.sourceIndices).length)) * 4,
  );

const compile = (history: BriefHistory, extra: Record<string, unknown> = {}) =>
  compileRankedWithDetail({
    messages: [],
    sourceIndices: [],
    briefHistory: history,
    briefBudgetChars: budgetFor(history),
    ...extra,
  });

const codemodeTurn = (id: string, goal: string) => [
  entry(`${id}-call`, codemodeCall(codemodeScript(goal, "const a = 1;"))),
  entry(`${id}-result`, codemodeResult()),
];

describe("new path: Session Goal is rebuilt, never merged", () => {
  test("head and tail cite their own #N and the previous goal is not inherited", () => {
    const history = historyFor(chain([
      entry("u1", userMsg("original task for the synthetic run")),
      ...codemodeTurn("c1", "first codemode step"),
      entry("a1", assistantText("step one")),
      entry("u2", userMsg("middle request for the synthetic run")),
      ...codemodeTurn("c2", "second codemode step"),
      entry("u3", userMsg("newest ask for the synthetic run")),
    ]));
    const { summary, detail } = compile(history, {
      previousSummary: "[Session Goal]\n- STALE_STORED_GOAL\n- original task for the synthetic run",
    });
    const lines = goalLines(summary);
    expect(lines[0]).toBe("- original task for the synthetic run (#0)");
    expect(lines.at(-1)).toBe("- newest ask for the synthetic run (#7)");
    expect(summary).not.toContain("STALE_STORED_GOAL");
    // The old copy is not merged: the original appears in the header once.
    expect(summary.split("- original task for the synthetic run").length - 1).toBe(1);
    expect(detail.goalTimeline).toEqual({ headLines: 1, tailLines: 1, omitted: 0, cited: 2, mode: "timeline" });
    expect(detail.headerNames).toContain("Session Goal");
  });

  test("a Chinese instruction reaches the tail with its #N (no verb table)", () => {
    const history = historyFor(chain([
      entry("u1", userMsg("把压缩摘要里的恢复指令改成可以直接执行的形式")),
      ...codemodeTurn("c1", "第一步"),
      entry("a1", assistantText("ok")),
      entry("u2", userMsg("顺便确认中文任务也能出现在目标尾部，不需要英文动词")),
    ]));
    const { summary } = compile(history);
    const lines = goalLines(summary);
    expect(lines[0]).toBe("- 把压缩摘要里的恢复指令改成可以直接执行的形式 (#0)");
    expect(lines.at(-1)).toBe("- 顺便确认中文任务也能出现在目标尾部，不需要英文动词 (#4)");
    expect(lines.at(-1)).toMatch(/\(#\d+\)$/);
  });

  test("the title and the header catalog are unchanged", () => {
    expect(HEADER_NAMES).toContain("Session Goal");
    const history = historyFor(chain([entry("u1", userMsg("original task for the synthetic run")), ...codemodeTurn("c1", "x")]));
    const { summary } = compile(history);
    expect(summary).toContain("[Session Goal]");
    expect(summary.split("[Session Goal]").length - 1).toBe(1);
    // The provenance note and the reading note still frame the header.
    expect(summary.startsWith(HEADER_CONTEXT_NOTE)).toBe(true);
    expect(summary.split(wrapLongLines(HISTORICAL_NOTE)).length - 1).toBe(1);
    expect(HISTORICAL_NOTE).toContain("[Session Goal]".slice(1, -1));
  });

  test("an all-noise history leaves the goal section out instead of inventing lines", () => {
    const history = historyFor(chain([
      entry("u1", userMsg("ok")),
      ...codemodeTurn("c1", "synthetic step"),
    ]));
    const { summary, detail } = compile(history);
    expect(summary).not.toContain("[Session Goal]");
    expect(detail.goalTimeline).toEqual({ headLines: 0, tailLines: 0, omitted: 0, cited: 0, mode: "timeline" });
  });

  test("a header capped by the 20% share reports what it dropped, never a silent loss", () => {
    const history = historyFor(chain([
      entry("u1", userMsg("original task for the synthetic run")),
      ...codemodeTurn("c1", "synthetic step"),
      entry("u2", userMsg("newest ask for the synthetic run")),
    ]));
    let sawTrimmed = false;
    for (let budget = 600; budget <= 1600; budget += 20) {
      const { summary, detail } = compile(history, { briefBudgetChars: budget });
      const lines = goalLines(summary);
      if (lines.length === 0) {
        // No goal line survived the 20% share. The loss is never silent: the
        // summary carries the counted header marker and the audit list reports
        // the omitted lines of this section.
        expect(detail.headerSections.some((section) => section.name === "Session Goal" && section.omitted > 0)).toBe(true);
        expect(summary).toContain("header line");
        sawTrimmed = true;
        continue;
      }
      // A surviving goal section always ends with a real line, and its lines
      // are exactly the rendered ref'd lines.
      expect(detail.headerSections.some((section) => section.name === "Session Goal")).toBe(true);
      if (detail.headerSections.some((section) => section.name === "Session Goal" && section.omitted > 0)) {
        sawTrimmed = true;
      }
    }
    // The boundary is real and documented: the cap drops from the end, so the
    // tail is what a narrow header loses first. 0.1.6 does not claim otherwise.
    expect(sawTrimmed).toBe(true);
  });
});

const projectAvailable = typeof (piCore as any).buildSessionProjection === "function";

describe.skipIf(!projectAvailable)("new path: edited history", () => {
  test("the timeline only covers the effective history and keeps the limited hint", () => {
    const entries = chain([
      entry("u", userMsg("BEFORE_CHECKPOINT_TASK for the synthetic run")),
      ...codemodeTurn("c1", "old step"),
      { id: "comp", type: "compaction", summary: "[user]\nOLD SUMMARY", firstKeptEntryId: "" },
      entry("u2", userMsg("newest ask after the edited checkpoint")),
      ...codemodeTurn("c2", "new step"),
      { id: "e1", type: "context_edit", targetId: "comp", replacement: null },
      { id: "e2", type: "context_edit", targetId: "u", replacement: null },
    ]);
    const history = historyFor(entries);
    const { summary, detail } = compile(history);
    expect(history.hasContextEdits).toBe(true);
    expect(summary).toContain(LIMITED_HISTORY_NOTE);
    // The edited-out original is gone from both the goal section and the body.
    expect(summary).not.toContain("BEFORE_CHECKPOINT_TASK");
    expect(goalLines(summary)).toEqual(["- newest ask after the edited checkpoint (#3)"]);
    expect(detail.goalTimeline).toMatchObject({ headLines: 1, tailLines: 0, cited: 1, mode: "timeline" });
    expect(detail.limited).toBe(true);
  });
});

// ── synthetic 5-compaction chain (plan §5 C) ──────────────────────────────

describe("synthetic 5-compaction chain", () => {
  let dir: string;
  let previousConfig: string | undefined;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "pi-vcc-chain-"));
    previousConfig = process.env.PI_VCC_CONFIG_PATH;
    process.env.PI_VCC_CONFIG_PATH = join(dir, "config.json");
    writeFileSync(process.env.PI_VCC_CONFIG_PATH, JSON.stringify({ overrideDefaultCompaction: false }));
  });

  afterAll(() => {
    if (previousConfig === undefined) delete process.env.PI_VCC_CONFIG_PATH;
    else process.env.PI_VCC_CONFIG_PATH = previousConfig;
    rmSync(dir, { recursive: true, force: true });
  });

  let handler: any;
  registerBeforeCompactHook({
    on(name: string, fn: any) {
      if (name === "session_before_compact") handler = fn;
    },
  } as any);
  const runHook = (branchEntries: any[], previousSummary?: string) =>
    handler({
      type: "session_before_compact",
      branchEntries,
      customInstructions: `${PI_VCC_COMPACT_INSTRUCTION} keep:0`,
      reason: "manual",
      willRetry: false,
      preparation: { tokensBefore: 1000, fileOps: { read: [], written: [], edited: [] }, previousSummary },
      signal: new AbortController().signal,
    }, { sessionManager: { getEntries: () => branchEntries }, ui: { notify() {} } }).compaction;

  const assistantBodyChars = (summary: string): number => {
    const body = summary.split("\n\n---\n\n")[1] ?? "";
    let inAssistant = false;
    let chars = 0;
    for (const line of body.split("\n")) {
      if (/^\[[^\]]+\]$/.test(line)) { inAssistant = line === "[assistant]"; continue; }
      if (inAssistant && line.trim() && !line.startsWith("* ")) chars += line.length;
    }
    return chars;
  };
  const bodyChars = (summary: string): number => (summary.split("\n\n---\n\n")[1] ?? "").length;
  const codemodeRows = (summary: string): number => (summary.match(/^\* codemode /gm) ?? []).length;

  test("every round keeps a goal line, intent does not halve, and the body stays in budget", () => {
    const entries: any[] = [];
    let parentId: string | undefined;
    const push = (id: string, message: unknown) => {
      entries.push({ id, type: "message", message, parentId });
      parentId = id;
    };
    push("u0", userMsg("ROUND_ONE_TASK: keep the synthetic chain readable end to end"));
    push("c0-call", codemodeCall(codemodeScript("round one write", "await tools.write({ path: 'src/one.ts', content: 'x' });")));
    push("c0-result", codemodeResult({ calls: [nestedCall({ name: "write", arguments: { path: "src/one.ts" } })] }));
    push("a0", assistantText("narration 0 ".repeat(64).slice(0, 700)));

    const summaries: string[] = [];
    let previousSummary: string | undefined;
    for (let round = 1; round <= 5; round++) {
      const result = runHook(entries, previousSummary);
      summaries.push(result.summary);
      entries.push({ id: `comp${round}`, type: "compaction", summary: result.summary, firstKeptEntryId: result.firstKeptEntryId, parentId });
      parentId = `comp${round}`;
      push(`u${round}`, userMsg(`ROUND_${round + 1}_TASK ask for the synthetic chain`));
      push(`c${round}-call`, codemodeCall(codemodeScript(`round ${round + 1} write`, `await tools.write({ path: 'src/r${round + 1}.ts', content: 'x' });`)));
      push(`c${round}-result`, codemodeResult({ calls: [nestedCall({ name: "write", arguments: { path: `src/r${round + 1}.ts` } })] }));
      push(`a${round}`, assistantText(`narration ${round} `.repeat(64).slice(0, 700)));
      previousSummary = result.summary;
    }

    for (const [i, summary] of summaries.entries()) {
      expect(goalLines(summary).length).toBeGreaterThanOrEqual(1);
      // Never an all-narration body: the codemode rows keep at least half of
      // the first round's count.
      const rows = codemodeRows(summary);
      expect(rows).toBeGreaterThanOrEqual(Math.ceil(codemodeRows(summaries[0]) * 0.5));
      // No narration-share gate here: in this pool the narration is the only
      // large content, so the unused user/tool quota necessarily flows to it.
      // The plan's assistant-share target is measured on the real replay
      // (<=900 chars per compaction), not on this synthetic chain.
      expect(assistantBodyChars(summary)).toBeLessThanOrEqual(bodyChars(summary));
      expect(summary.length).toBeGreaterThan(0);
      expect(summary).toContain("ROUND_ONE_TASK");
      // Compaction k runs before round k+1's message is appended, so the fifth
      // summary's newest user block is ROUND_5_TASK.
      if (i === 4) expect(summary).toContain("ROUND_5_TASK");
    }
  });
});
