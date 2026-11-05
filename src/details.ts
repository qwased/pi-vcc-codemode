import type { CompactionReason } from "./types";
import type { BriefHistoryLimit } from "./core/brief-history";
import type { GoalTimelineDetail } from "./sections";

export interface PiVccCompactionDetails {
  compactor: "pi-vcc";
  version: number;
  sections: string[];
  sourceMessageCount: number;
  previousSummaryUsed: boolean;
  reason?: CompactionReason;
  willRetry?: boolean;
  /** Messages in the effective history the new codemode brief was rebuilt from. */
  briefHistoryMessageCount?: number;
  /** Set when history was cut short (edited checkpoint or a missing node). */
  briefHistoryLimited?: BriefHistoryLimit;
  /**
   * Actual character budget of the new codemode brief (0.1.5). Older records
   * lack it; a reader must report "budget unknown" instead of guessing.
   * `usedChars + reservedChars` equals the summary length for an ok brief.
   */
  briefBudget?: {
    charsPerToken: number;
    /** normalize() blocks of the effective history (not the message count). */
    historyBlockCount: number;
    maxChars: number;
    usedChars: number;
    reservedChars: number;
    /**
     * Additive in 0.1.6: the host's tokensBefore for this compaction and the
     * ceiling the ladder produced from it. Older records lack both; a reader
     * reports "budget unknown" rather than deriving them.
     */
    contextTokens?: number;
    ceilingTokens?: number;
  };
  /**
   * Additive in 0.1.6: how the new-path Session Goal was rebuilt. Present only
   * on records written by 0.1.6+; an older record is reported as "goal timeline
   * unknown", never backfilled from its stored goal lines.
   */
  goalTimeline?: GoalTimelineDetail;
}
