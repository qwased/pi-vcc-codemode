import type { FileOps, NormalizedBlock } from "../types";
import { clip, clipSentence, nonEmptyLines } from "./content";
import type { SectionData } from "../sections";
import { extractGoals, extractGoalTimeline, type GoalTimeline } from "../extract/goals";
import { extractFiles } from "../extract/files";
import { extractPreferences, dedupPreferencesAgainstGoals } from "../extract/preferences";
import { extractCommits, formatCommits } from "../extract/commits";
import { extractTrackedCommands, formatTrackedCommands } from "../extract/tracked-commands";
import { buildBriefSections, stringifyBrief } from "./brief";

export interface BuildSectionsInput {
  blocks: NormalizedBlock[];
  briefBlocks?: NormalizedBlock[];
  /** S3-rendered body; when set it replaces the brief transcript and is not capped again. */
  briefText?: string;
  /** Static header source; effective history when edits exist, otherwise blocks. */
  headerBlocks?: NormalizedBlock[];
  /**
   * Separate source for [Session Goal]. The new codemode path passes the whole
   * effective history so the section is rebuilt, not accumulated from the
   * previous summary.
   */
  goalBlocks?: NormalizedBlock[];
  /** Replace the keyword extraction with the positional head+tail timeline. */
  goalTimeline?: boolean;
  /** Outstanding Context source; defaults to blocks. */
  outstandingBlocks?: NormalizedBlock[];
  /** Hook-provided file activity; authoritative for files touched before this compaction. */
  fileOps?: FileOps;
  /** Command names to record in a [Tracked Commands] section (see
   * PiVccSettings.trackCommands). Empty/omitted = section stays empty. */
  trackCommands?: readonly string[];
}

const BLOCKER_RE =
  /\b(fail(ed|s|ure|ing)?|broken|cannot|can't|won't work|does not work|doesn't work|still (broken|failing|wrong)|blocked|blocker|not (fixed|resolved|working)|crash(es|ed|ing)?)\b/i;

const extractOutstandingContext = (blocks: NormalizedBlock[]): string[] => {
  const items: string[] = [];
  const tail = blocks.slice(-20);

  for (const b of tail) {
    if (b.kind === "assistant" || b.kind === "user") {
      for (const line of nonEmptyLines(b.text)) {
        if (!BLOCKER_RE.test(line)) continue;
        if (line.length < 15) continue;
        // Skip continuation fragments (sub-bullets, parentheticals, dangling clauses)
        if (/^\s*[-*+>]\s/.test(line)) continue;
        if (/^\s*\(/.test(line)) continue;
        // Require sentence-like start: capital letter, code identifier, or quote
        if (!/^\s*["'`*_]?[A-Z`]/.test(line)) continue;
        const clipped = b.kind === "user" ? `[user] ${clipSentence(line, 150)}` : clipSentence(line, 150);
        if (!items.includes(clipped)) items.push(clipped);
        break;
      }
    }
  }

  return items.slice(0, 5);
};

const formatFileActivity = (blocks: NormalizedBlock[], fileOps?: FileOps): string[] => {
  const act = extractFiles(blocks, fileOps);
  // Dedup: if already Modified, drop from Created (file existed before)
  for (const p of act.modified) act.created.delete(p);
  const lines: string[] = [];
  const cap = (set: Set<string>, limit: number) => {
    const arr = [...set];
    if (arr.length <= limit) return arr.join(", ");
    return arr.slice(0, limit).join(", ") + ` (+${arr.length - limit} more)`;
  };
  if (act.modified.size > 0) lines.push(`Modified: ${cap(act.modified, 10)}`);
  if (act.created.size > 0) lines.push(`Created: ${cap(act.created, 10)}`);
  if (act.read.size > 0) lines.push(`Read: ${cap(act.read, 10)}`);
  return lines;
};

/**
 * Render the rebuilt timeline: one ref per line, then at most one counted
 * marker. The marker is navigation ("where to look"), never a claim that the
 * unshown lines were completed or superseded. Its wording is a fixed interface
 * string pinned by tests, including when a tail line was what got capped.
 */
const renderGoalTimeline = (timeline: GoalTimeline): string[] => {
  const lines = timeline.lines.map((line) =>
    line.sourceIndex != null ? `${line.text} (#${line.sourceIndex})` : line.text,
  );
  if (timeline.omitted > 0) {
    lines.push(
      timeline.range
        ? `(+${timeline.omitted} earlier goal lines not shown; recall range:[${timeline.range.min}, ${timeline.range.max}])`
        : `(+${timeline.omitted} earlier goal lines not shown)`,
    );
  }
  return lines;
};

export const buildSections = (input: BuildSectionsInput): SectionData => {
  const { blocks } = input;
  const headerBlocks = input.headerBlocks ?? blocks;
  const goalBlocks = input.goalBlocks ?? headerBlocks;
  const outstandingBlocks = input.outstandingBlocks ?? blocks;
  const briefSections = input.briefText !== undefined ? [] : buildBriefSections(input.briefBlocks ?? blocks);
  const timeline = input.goalTimeline ? extractGoalTimeline(goalBlocks) : undefined;
  const sessionGoal = timeline ? renderGoalTimeline(timeline) : extractGoals(goalBlocks);
  const userPreferences = dedupPreferencesAgainstGoals(
    extractPreferences(headerBlocks),
    sessionGoal,
  );
  return {
    sessionGoal,
    outstandingContext: extractOutstandingContext(outstandingBlocks),
    filesAndChanges: formatFileActivity(headerBlocks, input.fileOps),
    commits: formatCommits(extractCommits(headerBlocks)),
    userPreferences,
    trackedCommands: formatTrackedCommands(extractTrackedCommands(headerBlocks, input.trackCommands ?? [])),
    briefTranscript: input.briefText ?? stringifyBrief(briefSections),
    ...(timeline
      ? {
          goalTimeline: {
            headLines: timeline.headCount,
            tailLines: timeline.tailCount,
            omitted: timeline.omitted,
            cited: timeline.lines.filter((line) => line.sourceIndex != null).length,
            mode: "timeline" as const,
          },
        }
      : {}),
  };
};
