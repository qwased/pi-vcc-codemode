/**
 * Additive in 0.1.6: how the new-path [Session Goal] was rebuilt. Numbers only;
 * the persisted record (details.goalTimeline) uses the same shape.
 */
export interface GoalTimelineDetail {
  /** Rendered lines from the first user block with goal text (cap 4). */
  headLines: number;
  /** Rendered lines from the newest such block (cap 2). */
  tailLines: number;
  /** Substantive lines the caps dropped; one explicit marker reports them. */
  omitted: number;
  /** Rendered lines that carry a #N reference. */
  cited: number;
  mode: "timeline";
}

export interface SectionData {
  sessionGoal: string[];
  outstandingContext: string[];
  filesAndChanges: string[];
  commits: string[];
  userPreferences: string[];
  /** Populated only when settings.trackCommands is non-empty -- see
   * core/settings.ts. Empty array otherwise, same as any other section
   * with nothing to report. */
  trackedCommands: string[];
  briefTranscript: string;
  /** Present only when the caller asked for the rebuilt timeline. */
  goalTimeline?: GoalTimelineDetail;
}
