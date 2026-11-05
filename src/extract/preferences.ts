import type { NormalizedBlock } from "../types";
import { clip, nonEmptyLines } from "../core/content";

// Tightened patterns: require a clear preference construction, not bare keywords.
const PREF_PATTERNS = [
  /\bprefer(?:s|red|ring)?\s+\w/i,
  /\bdon'?t want\b/i,
  /\balways (?:use|do|run|prefer|keep|make|format|write|add|set|put|prefix|start|include|append)\b/i,
  /\bnever (?:use|do|run|push|commit|write|ignore|add|set|put|remove|delete|include|deploy)\b/i,
  /\bplease (?:use|avoid|keep|make|don'?t|do not|format|write)\b/i,
  /\b(?:style|format|language|naming)\s*[:=]\s*\S/i,
];

export const extractPreferences = (blocks: NormalizedBlock[]): string[] => {
  const prefs: string[] = [];
  const seen = new Set<string>();

  for (const b of blocks) {
    if (b.kind !== "user") continue;

    let perBlock = 0;
    for (const line of nonEmptyLines(b.text)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.length < 5) continue;
      if (trimmed.length > 200) continue;
      // Reject questions.
      if (trimmed.endsWith("?") || trimmed.includes("?...")) continue;
      if (!PREF_PATTERNS.some((p) => p.test(trimmed))) continue;

      const clipped = clip(trimmed, 200);
      const key = clipped.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      prefs.push(clipped);

      // Cap per user block to avoid pasting long rule lists as many prefs.
      if (++perBlock >= 1) break;
    }
  }

  return prefs.slice(0, 10);
};

/** Trailing session-global ref a rendered goal line carries: " ..." + "(#12)". */
const GOAL_REF_SUFFIX_RE = /\s*\(#\d+\)$/;
/** The one counted marker a truncated goal timeline appends. */
const GOAL_OMITTED_RE =
  /^\(\+\d+ earlier goal lines not shown(?:; recall range:\[\d+, \d+\])?\)$/;

/**
 * Remove preferences that duplicate goals (case-insensitive, trimmed).
 * Called by `buildSections` so that the two sections do not overlap.
 *
 * 0.1.6 goal lines carry a `(#N)` ref, and a capped timeline appends one
 * counted marker. A ref or the marker would never equal a preference line, so
 * the comparison strips both first and drops the marker (it is not a goal, just
 * navigation). The old keyword path emits neither, so its behavior is unchanged.
 */
export const dedupPreferencesAgainstGoals = (
  prefs: string[],
  goals: string[],
): string[] => {
  const norm = (s: string) => s.trim().replace(GOAL_REF_SUFFIX_RE, "").trim().toLowerCase();
  // The counted marker is navigation, not an item: it is ignored on both sides.
  const isMarker = (s: string) => GOAL_OMITTED_RE.test(s.trim());
  const goalSet = new Set(goals.filter((goal) => !isMarker(goal)).map(norm));
  return prefs.filter((p) => !isMarker(p) && !goalSet.has(norm(p)));
};
