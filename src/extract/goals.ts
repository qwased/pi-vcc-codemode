import type { NormalizedBlock } from "../types";
import { nonEmptyLines, clip } from "../core/content";
import { collapseSkillLines } from "../core/skill-collapse";

const SCOPE_CHANGE_RE =
  /\b(instead|actually|change of plan|forget that|new task|switch to|now I want|pivot|let'?s do|stop .* and)\b/i;

const TASK_RE =
  /\b(fix|implement|add|create|build|refactor|debug|investigate|update|remove|delete|migrate|deploy|test|write|set up)\b/i;

const NOISE_SHORT_RE = /^(ok|yes|no|sure|yeah|yep|go|hi|hey|thx|thanks|ok\b.*|y|n|k)\s*[.!?]*$/i;

// Reject lines that are clearly not user goals (pasted output, code, paths, tool dumps)
// or meta-prompt boilerplate (command templates like `/issues` that start with "For each issue:"
// followed by numbered "Read the issue in full..." steps).
const NON_GOAL_RE =
  /^\s*[\[│├└─╭╰]|```|^\s*(=[A-Z]+\(|function |const |let |var |import |export |class )|^(https?:|file:|\/[A-Za-z])|\\n|^\s*For each\b|\bin full\b[^\n]*\b(comments|issue|issues|PRs?|linked)\b/;

// Signals that the rest of the user message is a command template (e.g. /issues),
// in which case we should stop collecting goals at the signal line.
const TEMPLATE_SIGNAL_RE =
  /^\s*(For each\b|Do NOT implement\b|Analyze and propose\b|If Task\/context\b|Output:\s*$)/i;

const truncateAtTemplate = (lines: string[]): string[] => {
  const idx = lines.findIndex((l) => TEMPLATE_SIGNAL_RE.test(l));
  return idx >= 0 ? lines.slice(0, idx) : lines;
};

const stripLeadingBullet = (line: string): string =>
  line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").trim();

const MAX_GOAL_CHARS = 200;

const isSubstantiveGoal = (text: string): boolean => {
  const t = text.trim();
  if (t.length <= 5) return false;
  if (t.length > MAX_GOAL_CHARS) return false;
  if (NOISE_SHORT_RE.test(t)) return false;
  if (NON_GOAL_RE.test(t)) return false;
  return true;
};

// Test scope-change / task intent only on the leading portion of a user block
// so that pasted outputs below the actual instruction do not trigger matches.
const LEADING_CHARS = 200;

// ── 0.1.6: positional timeline (head = original task, tail = newest ask) ──

/** Head lines taken from the first user block that carries goal text. */
export const GOAL_TIMELINE_HEAD_LINES = 4;
/** Tail lines taken from the newest such block (positional, language-independent). */
export const GOAL_TIMELINE_TAIL_LINES = 2;

export interface GoalLine {
  text: string;
  /** Session-global #N of the user entry this line came from. */
  sourceIndex?: number;
}

export interface GoalTimeline {
  lines: GoalLine[];
  /** Rendered lines that came from the head block / the tail block. */
  headCount: number;
  tailCount: number;
  /** Substantive goal lines the head/tail caps dropped. */
  omitted: number;
  /** Bounds of the rendered lines' refs; the omitted lines live inside it. */
  range?: { min: number; max: number };
}

const goalLinesOf = (block: NormalizedBlock): string[] => {
  if (block.kind !== "user") return [];
  const rawLines = nonEmptyLines(block.text);
  const truncated = truncateAtTemplate(rawLines);
  return collapseSkillLines(truncated.filter(isSubstantiveGoal))
    .map(stripLeadingBullet)
    .filter((l) => l.length > 5);
};

/**
 * Rebuild [Session Goal] from the effective history on every compaction.
 *
 * The old rule was "this window's extracted goals + the previous summary's
 * goal lines, then keep the last 8": on a session whose goals grow it silently
 * pushed the original task out of the header, and it depended on English verb
 * tables (TASK_RE / SCOPE_CHANGE_RE) to notice a scope change. This one is
 * positional instead: the first user block with substantive lines supplies the
 * original intent (head), the newest such block supplies what was asked last
 * (tail). No keyword inference and no language detection are involved, so a
 * Chinese instruction reaches the tail exactly like an English one.
 *
 * The caller renders each line with its `#N` reference and appends one
 * counted marker when `omitted > 0`. This is an excerpt, not a task contract:
 * it says what was written, never that a goal was met or is still current.
 */
export const extractGoalTimeline = (
  blocks: NormalizedBlock[],
  options: { headLines?: number; tailLines?: number } = {},
): GoalTimeline => {
  const headCap = Math.max(1, options.headLines ?? GOAL_TIMELINE_HEAD_LINES);
  const tailCap = Math.max(0, options.tailLines ?? GOAL_TIMELINE_TAIL_LINES);
  const userBlocks = blocks.filter((block) => block.kind === "user");

  let headAt = -1;
  let headLines: string[] = [];
  for (let i = 0; i < userBlocks.length; i++) {
    const lines = goalLinesOf(userBlocks[i]);
    if (lines.length === 0) continue;
    headAt = i;
    headLines = lines;
    break;
  }
  if (headAt < 0) return { lines: [], headCount: 0, tailCount: 0, omitted: 0 };

  const head = userBlocks[headAt];
  const headKept = headLines.slice(0, headCap);
  const headDropped = headLines.length - headKept.length;
  const out: GoalLine[] = headKept.map((text) => ({
    text: clip(text, MAX_GOAL_CHARS),
    ...(head.sourceIndex != null ? { sourceIndex: head.sourceIndex } : {}),
  }));

  // The tail is a different block only. When the first block is also the
  // newest one, its own extra lines are the omitted set and no line repeats.
  let tailLines: string[] = [];
  let tailBlock: NormalizedBlock | undefined;
  if (tailCap > 0) {
    for (let i = userBlocks.length - 1; i > headAt; i--) {
      const lines = goalLinesOf(userBlocks[i]);
      if (lines.length === 0) continue;
      tailBlock = userBlocks[i];
      tailLines = lines;
      break;
    }
  }
  const tailKept = tailLines.slice(0, tailCap);
  const tailDropped = tailLines.length - tailKept.length;
  for (const text of tailKept) {
    out.push({
      text: clip(text, MAX_GOAL_CHARS),
      ...(tailBlock?.sourceIndex != null ? { sourceIndex: tailBlock.sourceIndex } : {}),
    });
  }

  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let refs = 0;
  for (const line of out) {
    if (line.sourceIndex == null) continue;
    refs++;
    if (line.sourceIndex < min) min = line.sourceIndex;
    if (line.sourceIndex > max) max = line.sourceIndex;
  }

  return {
    lines: out,
    headCount: headKept.length,
    tailCount: tailKept.length,
    omitted: headDropped + tailDropped,
    ...(refs > 0 ? { range: { min, max } } : {}),
  };
};

export const extractGoals = (blocks: NormalizedBlock[]): string[] => {
  const goals: string[] = [];
  let latestScopeChange: string[] | null = null;

  for (const b of blocks) {
    if (b.kind !== "user") continue;
    const rawLines = nonEmptyLines(b.text);
    const truncated = truncateAtTemplate(rawLines);
    const lines = collapseSkillLines(truncated.filter(isSubstantiveGoal))
      .map(stripLeadingBullet)
      .filter((l) => l.length > 5);
    if (lines.length === 0) continue;

    if (goals.length === 0) {
      goals.push(...lines.slice(0, 6));
      continue;
    }

    const leading = b.text.slice(0, LEADING_CHARS);
    if (SCOPE_CHANGE_RE.test(leading)) {
      latestScopeChange = lines.slice(0, 3).map((l) => clip(l, MAX_GOAL_CHARS));
    } else if (TASK_RE.test(leading) && lines[0].length > 15) {
      latestScopeChange = lines.slice(0, 2).map((l) => clip(l, MAX_GOAL_CHARS));
    }
  }

  // Only emit the [Scope change] marker when we actually captured bullets.
  if (latestScopeChange && latestScopeChange.length > 0) {
    goals.push("[Scope change]", ...latestScopeChange);
  }

  return goals.slice(0, 8);
};
