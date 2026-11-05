# Changelog

All notable changes to `pi-vcc-codemode` are documented in this file.

## [0.1.6] - 2026-11-06

### Added

- **A rebuilt `[Session Goal]` timeline (codemode path).** The section is rebuilt from the effective history on every compaction instead of being merged with the previous summary: the first user block with substantive lines supplies up to 4 head lines, the newest such block up to 2 tail lines, and each line is rendered as `- <text> (#N)`. When those caps drop lines, one counted marker follows: `- (+N earlier goal lines not shown; recall range:[a, b])`. The rule is positional (no keyword table, no language detection), so a Chinese instruction reaches the tail like an English one. The original task can no longer slide out of the header with no marker. The header's 20% share can still trim the section from the end; `details.headerSections.omitted` reports that, and no claim says the newest goal never drops.
- **`details.goalTimeline` and the ladder inputs in `details.briefBudget`.** A codemode compaction now records `{headLines, tailLines, omitted, cited, mode}` and adds `contextTokens`/`ceilingTokens` to `briefBudget`. Records written by older versions have neither and are reported as goal-timeline unknown and budget unknown; nothing is backfilled.

### Changed

- **Unused brief quota is offered to tool rows before the assistant.** The 40/30/30 split, the error/direct reserves, the contraction order and the retry are unchanged; only the borrowing order became user -> tool -> assistant. The tool pool is the only candidate set that grows without bound with the history, so ranking it last dropped the oldest intent on every compaction. In the 26-compaction real replay, intent retention rose from 17.2% to 25.7%, codemode rows per compaction from 15.3 to 23.4, and the assistant's kept text fell from 31,830 to 20,079 characters (772 per compaction) at the same total budget. Additive metrics `quotaToolInitialChars`, `quotaUserFinalChars`, `quotaToolFinalChars` and `quotaAssistantFinalChars` report the limits; `counts` keys and meaning are frozen.
- **Omission markers are executable.** Text and tool markers now print `; recall range:[a, b]`; `scan` requires a query, so the old `; scan saved history #a..#b` could not be run at all. A tool marker whose omitted rows carried `// goal:` adds `, N with intent`. The count is navigation, not proof of success or current state. Marker text is 6 UTF-16 units shorter, which is why one more short row can fit. The legacy `omissionMarker` already used `recall range:[a, b]` and is byte-identical.
- **Deep sessions get a budget ladder.** The ceiling is `min(3000, 2000 + 0.0025 * max(0, tokensBefore - 200000))` tokens: 200K and below is unchanged, 300K gives 2,250, 410K about 2,525, and 600K+ saturates at 3,000. The 1,100-token floor and the 15-per-block slope are unchanged, a missing or zero `tokensBefore` falls back to 2,000, and no `min(ceiling, needed)` refinement is applied. Only sessions above 200K see more budget.
- **The allocator fixture is reviewed against a separate 0.1.6 diff list.** `tests/fixtures/allocator-golden.json` stays byte-identical (same SHA-256); 116 of its 242 records are still reproduced exactly, and the other 126 are covered by the two reviewed diff lists (87 from 0.1.5 plus 58 from 0.1.6, of which 19 moved in both). The 0.1.6 list records the 58 intentional changes (50 touched by the marker text, 12 by the borrow order, 4 by both) with the 0.1.5 output as their baseline; the intent count and the budget ladder change no record, because no golden candidate carries `hint.goal` and every case passes `maxChars` explicitly. The 0.1.6 test fails if the registered set and the actual changed set differ in either direction, and the 0.1.5 test now excludes the successor's records from both sides of its set equality.
- **The audit reports the new shape.** `scripts/codemode-brief-audit.ts` uses the shared budget formula with the session's own `tokensBefore`, and adds per-compaction-ordinal tool rows, goal lines and assistant text lengths, count of `N with intent` annotations, and known/unknown counts for stored `details.goalTimeline`. Aggregates only: no message text is read or written.

### Known issues

- **The non-codemode `[Session Goal]` still caps at 8 lines from the head.** A session that keeps adding goals can silently drop its original one on the upstream path. 0.1.6 deliberately leaves that path byte-identical; the boundary is recorded in README and goes away with the semantic sections.

## [0.1.5] - 2026-10-29

### Added

- **Neutral result navigation.** A final tool line whose paired result is in the effective history now ends with `{result #N}`; an observed error keeps `{error observed; result #N}` (or `{error observed}` with no saved result). No line says success, verified or passed, and a call with no saved result gets no number. The suffix is part of the measured cost in both the short and normal rendering.
- **Bounded direct-tool priority.** The tool quota now has two 20% channels: observed errors keep theirs, and the two most recent non-codemode calls get a second one, so a codemode-heavy pool cannot erase the newest direct read/edit/bash. Unused share returns to the pool; contraction first downgrades normal rows to short, then deletes generic rows, then direct-channel rows, then error rows (lowest score first, ties by ascending order). This is a preference, not a guarantee.
- **Recent-deep assistant text.** Within the newest six non-empty assistant texts, the two newest of at least 256 UTF-16 units keep up to 256 units instead of the 64-unit minimum, with an extra-render allowance of `min(384, quota/4)`. The depth is fixed before the first fold and recomputed per quota, and it is paid by folding older narration inside the same budget. In the 2,000-character control pool the two long reports went from 64/64 to 256/256 while 4–6 short rows were folded. The rule is positional, not keyword based.
- **A provenance line in front of the header.** `Historical headers: user intent and recorded file operations, not current state or a verified diff.` It is part of the 20% header share (not extra budget), absent when there is no header, and never added by the non-codemode path. Old claims such as "uncommitted" are quoted as recorded, never rewritten.
- **`details.briefBudget`** records the actual `charsPerToken`, `historyBlockCount` (normalize blocks, not messages), `maxChars`, `usedChars` and `reservedChars` of a codemode compaction. Older records have no such field and readers report "unknown" rather than backfilling one. `BriefSelection.metrics` / `detail.metrics` and the optional `detail.targets` add per-selection numbers (result navigation, tool channels, per-target depth); `counts` keys and meaning are unchanged.

### Fixed

- **A truncated code fence no longer swallows the rest of the summary.** Head/tail excerpts close an open fence before the omission marker and reopen it for the tail; a source that never closes its fence is closed at the end; `capBrief`/`capBriefToLineBudget` drop an orphan closer whose opener was cut; the final body and summary assembly carry an invariant guard. `attachRef` no longer appends `(#N)` into a fence's info string. Legacy output without fences is byte-identical to 0.1.4; the only non-codemode change is the orphan-closer fix.

### Changed

- **The frozen allocator fixture is now reviewed against a separate 0.1.5 diff list.** `tests/fixtures/allocator-golden.json` and its generator are untouched (same SHA-256), and 155 of its 242 records still match exactly. The 87 intentional changes (52 from the direct-tool channel, 32 from recent-deep text, 3 from both) are recorded with their baseline, new values, ref differences, fold counts and a reason in `tests/fixtures/allocator-golden-0.1.5.json`; the 0.1.5 test fails if the registered set and the actual changed set differ in either direction.
- **Audit output carries the real budget and the new selection numbers.** `scripts/codemode-brief-audit.ts` reports `briefBudget` per compiled session, pooled result/channel metrics, a depth histogram for the recent-target proxy, and known/unknown counts for stored `briefBudget` records. Aggregates only: no message text is read or written.
- **In the 1,200-character control case the header now fits one section instead of three.** That is the provenance line being charged to the existing 20% share, not a new budget; the full header returns at 2,200.

## [0.1.4] - 2026-10-28

### Changed

- **Codemode goal lines keep their label.** The brief renders `* codemode goal: <text> (#N)`; the code fallback stays `* codemode code: <preview> (#N)`, and a call with no goal and no preview is just `* codemode (#N)`. An unlabeled goal line is not used, because a goal whose text begins with `code:` would be indistinguishable from the preview. `HISTORICAL_NOTE` is unchanged.

### Fixed

- **`details.sections` reports rendered header titles, not body text.** The compaction metadata and the debug snapshot now carry the section titles the final summary actually kept. The new codemode path reads them from its dedicated header, so a title clipped by the 20% header cap is not reported and body tags such as `[user]` never appear; the old path returns the names produced by the merge, so a previous `[Commits]` section survives a window with no new commits. A column-0 `[Commits]` line written inside brief text is no longer read as a header.
- **A whitespace-only assistant text part no longer becomes a brief candidate.** Such a part produced a line containing only ` (#N)`; it is dropped at the candidate layer, so the message keeps its tool calls and no text line. References are now attached to the first non-blank line, so text that starts with a blank line keeps its own formatting and the renderer stops creating an isolated reference line.
- **A stored limited-history note is stripped like the other notes.** `history limited by edited checkpoint; use recall` stayed in a previous summary and could reappear inside a merged brief when a limited new-path summary was later read by the old path.
- **`vcc_recall` says which action actually ran.** When a call carries dropped or unused parameters, the `Ignored:` line now ends with `; action: <label>` taken from the final dispatch (hybrid query, recent entries, entry expansion, entry range, file-content lookup, touched files, literal scan, saved-record read, or none for an invalid request). Actions without a reason no longer render empty parentheses, and `mode:"scan"` is dropped with the correction `use scan:true with query for a literal scan`.

## [0.1.3] - 2026-10-28

### Added

- **Full saved-text scan** — `vcc_recall({ query, scan: true })` (or `/pi-vcc-recall scan:true <query>`) matches the complete saved field view of each message literally and case-insensitively: every tool argument, deep object/array value, nested-call argument and tool result, independent of compaction. It returns up to 20 messages per page with a versioned cursor, continues from a fixed file bound, reports malformed records as incomplete coverage, and does not stop at the default query's 50-hit cap. The default scope stays `lineage`; use `scope:'all'` for the whole session.
- **Paged reading of one record** — `vcc_recall({ read: { index, offset, length } })` (or `/pi-vcc-recall read:N offset:N length:N`) returns the same canonical field view in grapheme-safe windows (default 4000 units, maximum 12000), with `actualStart`/`actualEnd`/`total`/`remaining` and a copyable next call. Verified `toolCallId`-paired results are named; the recall tool's own arguments/results return an empty view to prevent self-echo.

### Changed

- **Codemode brief allocation is roughly ten times faster on long histories.** Costs are measured once per allocation instead of re-rendering the same excerpt, and folding the oldest range is a linear scan instead of a quadratic rebuild. A 1,800-message / 1,797-candidate codemode compaction now allocates in ~14 ms (was ~141 ms) and compiles in ~21 ms (was ~186 ms) on Bun 1.4.4 / Windows. The brief itself is byte-identical: a 242-case golden fixture and the 1,800-message run compare equal to the previous implementation.
- **The npm package ships less.** `files` now lists `src/**/*.ts` and excludes `*.bak`, and the test-only compact-report builder moved out of `src/` to `tests/support/`, so no production-unreachable module is published. The tarball drops from 68 files / 562,874 bytes to 50 files / 405,047 bytes unpacked, with zero backup files.
- **`expand` is documented as a preview** — long scripts and nested arguments stay clipped; `scan`/`read` are the complete-field access path. The default query keeps its existing relevance search, snippet limits and 2000-unit tool-argument/nested index; those limits are now stated in the tool description.
- **Codemode briefs are now historical navigation, built from effective history.** Each compaction rebuilds the body from the current branch (context edits applied) instead of only rolling the previous brief's tail. A single note says the text is past statements, not current state or proof of success; `#N` points at the saved original. User, assistant and tool lines get independent character budgets (initially 40/30/30), long text keeps a head and tail with an exact omission marker, and only when minimum excerpts do not fit is the oldest continuous range folded. Fixed 16-user/80-block caps and the old 8-line/1,000-character codemode re-cut no longer apply. The brief line is `* codemode intent: ...` or `code: ...`; declared tool names are no longer repeated, `// blocked:` is never rendered, and observed errors only add `{error observed; result #R}`. The single reading note now also says `[Session Goal]` is a condensed excerpt and points to the saved original for constraints.
- **Long sessions reach the effective brief budget ceiling earlier.** `historyBlockCount` now counts the whole effective history, not just the current window, so repeated compaction reaches the 2,000-token ceiling sooner. The 1,100–2,000-token estimate is converted to UTF-16 units and remains a total ceiling; this is a deliberate increase in effective budget for long sessions, not a new setting.
- **Non-codemode sessions keep the upstream brief.** The 8-tool-line/120-line path, direct tool kept set, default query return text and cut selection are unchanged; the new brief is only used when effective history contains codemode records or the raw window had them before edits.

### Fixed

- **No argument-spread reductions in the allocator.** `Math.min(...candidates)` throws `Maximum call stack size exceeded` once a host reaches its argument limit (V8 rejects around 130k), which a very long branch could hit. The cheapest-cost scan, the tool omission order and both omission-marker ranges now use loops; `tests/spread-min-guard.test.ts` pins that the allocator and marker modules contain no `Math.min(...`/`Math.max(...`.
- **Some mid-size codemode sessions could get an empty brief.** The character-budget retry could stall on narrow budget bands, returning `budget-too-small` even though the minimum readable selection fit. The retry now accumulates overshoot against the current body budget; a real-session audit of 15 codemode sessions returned 0 over-budget, 0 note violations and a median ratio of 0.98 after the fix.

### Known issues

- **The compaction metadata can list body text as a section.** `details.sections` is collected with `/^\[(.+?)\]/gm` over the whole summary (`src/hooks/before-compact.ts:862`, `:870`), so lines that start with `[user]`, `[assistant]` or `[omitted ...]` are recorded as section names. The field has no reader and no test; see `docs/reviews/CODEMODE_0.1.3_USER_PERSPECTIVE_REVIEW.md` (D1). Behavior is unchanged from 0.1.2.
- **A message with no text can render as a bare reference.** An assistant message whose text block is empty produces a line that is only ` (#N)` in the brief (`src/core/brief.ts:749-752`). Cosmetic, no data loss; see the same review (D3).

## [0.1.2] - 2026-10-26

### Changed

- **Codemode steps survive the brief's 8-line cap** — after keeping the last 8 tool lines of an assistant segment, codemode lines immediately before them are restored within a 1,000-character allowance. When lines are still dropped, the omission marker names the `vcc_recall` range that holds them, for example `* (2 earlier tool-call entries omitted; recall range:[1, 18])`. Direct tool lines keep upstream behavior; the marker is unchanged when no codemode line was dropped.
- **Brief tool names no longer carry `×N`** — the number was the count of `tools.<name>(` call sites in the source, not execution count, and was easy to misread. Names still appear once, ordered by call-site count.
- **`mode:'touched'` and `#N:path` cover codemode scripts** — nested `write`/`edit` calls are listed at the script result's entry, failed calls show `(write, error)`, and drilling into that entry reads the script's file content. Multiple operations on one path in the same entry are shown as a numbered sequence. When Pi drops nested arguments for size, the output says how many writes it cannot list.
- **`vcc_recall` tool description** now names the size-dropped nested calls as a `touched` blind spot.

### Fixed

- **Prompt rules no longer render as `- - `** — the two codemode rules carried their own list bullet while Pi adds one to every rule.
- **Nested codemode file operations stay in `[Files And Changes]`** — the summary now also extracts `read`/`write`/`edit` operations from the nested record of the messages pi-vcc summarizes, so files are listed even when Pi's own cut keeps a later window. Context-edited results that Pi omitted are still excluded.

### Documentation

- **README limits and cost notes** now cover the 8-line cap and recall range, nested writes in `touched`, the head-only nested search index, and the session-shape dependence of brief cost. The ambiguous 708/733 comparison is stated without claiming which side was longer.
- **Plan P1 record** now separates visibility, behavior and cost; behavior and total-token measurement remain unmeasured.
- **`scripts/codemode-brief-audit.ts`** — offline audit of local sessions for codemode discard rate, marker coverage, quota tradeoffs, merge pressure and cut differences; writes aggregates to `research/` only.
- **Working notes archived under `docs/`** — planning, review, evaluation and patch records moved to `docs/plans`, `docs/reviews` and `docs/patches`; local absolute paths and session file names were redacted.

## [0.1.1] - 2026-10-25

Documentation and package metadata release. Runtime behavior is unchanged from 0.1.0.

### Changed

- **Repository moved to `qwased/pi-vcc-codemode`** — package metadata, install links and the demo URL now point at the renamed repository.

### Documentation

- **README rewritten for the codemode fork** — explains the codemode compaction blind spot, the before/after difference from upstream, the two-layer gating model, real-session observations and the current limits.
- **npm package contents** — `README.md` and `LICENSE` are now explicit entries in the `files` list, and the benchmark link points at GitHub so it also works from the npm package page.

## [0.1.0] - 2026-10-25

First release of the codemode-aware fork, based on `@sting8k/pi-vcc` 0.10.2.

### Features

- **Codemode-aware summaries and recall** — while the `codemode` tool is active, the extension adds prompt rules: use `vcc_recall` for earlier context when that tool is available, and start each script with a one-line `// goal: ...` in the user's language. The compact brief shows that goal instead of the script head, with the tools the script names. Recall shows a script preview and one line of nested calls (name, arguments, status, error, duration), and nested arguments are searchable. Sessions without codemode records keep the previous rendering, brief and search behavior.

### Changed

- **Requires Pi 1.0 or newer** — the peer range is now `>=1.0.0 <2.0.0`. Pi 0.74–0.99 are no longer supported.

### Removed

- **Automatic post-compaction continue** — Pi 1.0 resumes the run by itself, so the extension no longer sends its own hidden continue message, and the `continueAfterThresholdCompact` setting is gone. An existing config key is ignored. The marker left in older sessions is still filtered out of the model context.

### Fixes

- **Debug snapshots work on Windows** — the `debug` setting now writes `pi-vcc-debug.json` to the OS temp directory instead of `/tmp`, so it also works when the workspace is not on the system drive.

## [0.10.2]

### Fixes

- **Config follows Pi's agent directory** — the default config is `pi-vcc-config.json` in Pi's agent directory: `~/.pi/agent`, unless `PI_CODING_AGENT_DIR` is set or a Pi-based host such as Feynman uses its own. If you set `PI_CODING_AGENT_DIR`, move an existing `~/.pi/agent/pi-vcc-config.json` there. `PI_VCC_CONFIG_PATH` still overrides both. By @Markusli (#53).
- **Tool name no longer doubled in the system prompt** — Pi puts the tool name before each tool's prompt line, so `vcc_recall`'s line read `vcc_recall: vcc_recall: …`. By @g-marconet (#52).

## [0.10.1]

### Fixes

- **Messages Pi hid from the model stay out of the summary** — since Pi 0.87.0 a failed attempt that Pi retries, or a cut-off reply before overflow recovery, is kept in the session but marked hidden from the model (`context_edit`). pi-vcc read the raw history and put those turns back into the summary; it now uses Pi's own view of the context when a session has such edits. Sessions without them are unchanged. By @mvdbos (#49).

## [0.10.0]

### Features

- **`vcc_recall` reads a range** — `range: [from, to]` returns entries `#from..#to` in order, 20 per page, so the agent can read what happened around a summary ref like `(#1253)` without guessing search terms or expanding each entry in full. Idea and first version by @Renno231 (#20).
- **`expand` of a tool call includes its result** — the result is matched by tool call id and clipped at 4,000 chars, with the `expand` that reads all of it.
- **Off-path fallback** — when the current conversation path has nothing for a query, range, expand or `#N:path`, recall answers from edited or retried branches and says so on the first line. Before, it answered "No matches" or "Cannot expand" unless the agent knew to retry with `scope: "all"`.
- **Next-step lines** — search results end with a ready `range`/`expand` around the first hit, and `mode: "touched"` with a ready `#N:path` call. A range past the end is read up to the last entry.
- **Forgiving arguments** — mistakes with only one possible meaning are repaired before pi validates the call: `"459"` or `"#459"` for a number, a single index for `expand` or `range`, `"10-20"` or a reversed range, `"ALL"`, and `mode: "all"` meant as `scope: "all"` (which pi used to reject). Anything else unusable is named on an `Ignored:` line.
- **Search skips the turn in progress** — the agent's own question no longer comes back as the first result, and no longer hides an answer that only exists on an edited or retried branch from the fallback.
- **No more silently dropped params** — when a call sets a param its action cannot use (e.g. `query` next to `expand`), the output names it on the first line. Default values such as `page: 1` are not reported.

### Changed

- **Clearer `vcc_recall` description** — lists the actions that each take a whole call (query, range, expand, touched, `#N:path`) apart from the params that work with all of them (page, scope), and says where `#N` comes from.

### Performance

- **Keyword search about 2x faster on large sessions** — each query term is compiled once instead of once per message, with identical results. A long query on a 17k-message session had hit the 3 s search limit under load.

### Internal

- `vcc_recall` and `/pi-vcc-recall` share one pipeline (`src/core/recall-request.ts`, `src/core/recall-run.ts`): one place picks the action, scope is applied once, and the command no longer copies the tool's search and paging code. Replaying 1,086 real recall calls gives byte-identical output apart from the new note.

### Fixes

- **The recall note no longer stacks up** — since 0.3.14 the closing "Use `vcc_recall` …" note was wrapped across two lines, so the next compaction did not recognise it, kept it inside the transcript and added another: one more note per compaction (a third of the summaries in the maintainer's own sessions carried 2 to 4). Every copy is now removed before merging, which also cleans summaries written by older versions, and the freed lines go back to the transcript.
- **`/pi-vcc` on a short session explains itself** — Pi refuses to compact while the whole session fits in the recent part it always keeps (`compaction.keepRecentTokens`), before any extension runs. pi-vcc now says that, as a warning, instead of "Compaction failed: Nothing to compact (session too small)".

## [0.9.0]

### Features

- **`trackCommands` setting and `[Tracked Commands]` section** — list the commands you want remembered across compactions (e.g. `["ssh", "kubectl", "docker"]`, `["psql", "terraform"]`, or a prefix like `"gh pr"`) and the summary keeps their invocations from `bash` tool calls: the 10 most recently used per command, each as written up to the next unquoted shell separator. Sees through `sudo`/`env`/`VAR=` prefixes and into an `ssh host '<command>'` remote command. Fills the gap for sessions where the commands are the record, such as ops work that never edits a file or touches git. Off by default (`[]`), no change for existing configs.

### Docs

- **Shorter README** — repetition removed, the example summary now matches real output, and the size/latency figures were remeasured over 1,884 real sessions (97.6% median size reduction, 1 ms median compaction).

### Internal

- Extracted `mergeFileLines`'s category-parse-merge-render logic into generic, reusable `mergeCategorizedLines`/`formatCategorizedLines` helpers (no behavior change to `[Files And Changes]`), now shared with `[Tracked Commands]`'s merge logic.

## [0.8.3]

### Fixes

- **Summary items cut off on the next compaction** — the stored summary wraps long lines at 120 characters, and merging it into the next summary only read each item's first line. The rest was dropped: the tail of a long `[Session Goal]` item, and whole files from `[Files And Changes]` (e.g. 7 of 8 long paths) once a later compaction also changed files. Wrapped lines are now rejoined before merging.

## [0.8.2]

### Fixes

- **Commit subjects from heredoc messages** — the summary's commits section showed the heredoc opener (`$(cat <<'EOF'`) instead of the real subject for `git commit -m "$(cat <<'EOF' ... EOF)"`, the form coding agents use for multi-line messages. The subject is now read from the heredoc body; an empty or unparsable heredoc is skipped rather than recorded as garbage. (#38, thanks @renyddd)
- **Compaction that did nothing** — Pi 1.0 stores the system prompt as a `role: "system"` session entry. When it was the only thing before the kept tail, pi-vcc summarized nothing: it stored an empty summary, kept every message, and the next turn compacted again. Such a cut now falls back to summarizing everything. Emptiness is judged the way the summarizer sees the prefix, so `custom_message` entries still count as content unless listed in `skipCustomTypes`. The token-budget re-cut gets the same guard. (#40, thanks @mvdbos; #43)

### Chores

- **Smaller npm package** — `package.json` now has a `files` whitelist (`index.ts`, `src/`, `CHANGELOG.md`; npm adds `README.md`, `LICENSE`, `package.json`). The tarball no longer ships `demo.gif` (16.4 MB), `tests/`, `benchmarks/`, `scripts/`, `.github/` or `bun.lock`. The README demo image now uses an absolute GitHub URL so it still renders on npmjs.com.

## [0.8.1]

### Fixes

- **Pi 1.0 compatibility** — peer range widened to `>=0.74.0 <2.0.0`. Pi 1.0 persists the prompt/tool loadout as `role: "system"` session messages; `vcc_recall` / `/vcc-recall` no longer list them as empty `assistant` entries. They keep their `#N` slot so existing refs stay stable, and `#N:file` drill-down now resolves by index instead of array position. Compaction itself was already unaffected.

## [0.8.0]

### Features

- **`skipForProviders` setting** — list of provider ids for which pi-vcc defers compaction entirely, so a provider-specific or remote compaction extension can take over. Matched case-insensitively against `ctx.model.provider` on every compaction (a `/model` switch mid-session is respected); explicit `/pi-vcc` always runs; an undefined model never skips. Needed because `session_before_compact` is last-result-wins by extension load order, so there was no way for users to pick the compactor deterministically. (fixes #27)
- **`skipCustomTypes` setting** — list of `customType` values whose `custom_message` entries are dropped from the summarizer input. Aimed at per-turn boilerplate injected by other extensions (skill cards, guidance blocks) that is regenerated every turn. Exact, case-sensitive match. Only the summary input is filtered: cut selection, token calibration, `firstKeptEntryId` and kept-turn counts are unchanged. Deliberately keyed on `customType` rather than `display: false`, which is a TUI-visibility flag that extensions also use for durable content. (refs #23)

### Fixes

- **Stale stats toast and spurious auto-continue on another extension's compaction.** `session_compact` only checked `event.fromExtension`, so when a different extension produced the compaction pi-vcc still showed its own stats toast with numbers from its last run and could queue its auto-continue. The handler now checks the persisted `compactionEntry.details.compactor === "pi-vcc"` stamp, which is also correct when another extension's `session_before_compact` result wins via load order.

## [0.7.3]

### Fixes

- **Compaction summaries now emit session-global `#N` refs (the recall index space).** Summaries previously numbered the selected compaction window from zero, while `vcc_recall` resolves `#N` against every `type == "message"` entry in the session file. From the second compaction on — and on any session containing abandoned branches — emitted `(#N)` refs retrieved unrelated operations or failed lineage checks. The hook now maps each selected entry id to its global index via a shared counting rule (`src/core/global-indices.ts`, used by both recall and the summary path) and threads per-message indices through `compile`/`compileRanked`; unresolvable positions (custom messages, branch summaries, ambiguous ids, or no index map at all) render no ref instead of a wrong one. Summary details version bumped to `2` to mark the new ref scheme. Ported from k0valik/pi-blackhole commit `f82e07a` — thanks @k0valik for the report and reference fix. Known limitations: summaries minted before this fix keep their window-relative refs until they roll off the brief budget, and branched sessions (`/tree`) write a new file where copied refs point at the old file's index space (unchanged from before).

### Other

- **Added MIT license** — `LICENSE` file plus `"license": "MIT"` in `package.json` (fixes #31).
- **Added CI** — a minimal GitHub Actions test workflow (`bun test` on pull requests and master pushes) with supply-chain hygiene: `pull_request` trigger (never `pull_request_target`), `contents: read` token scope, commit-SHA-pinned actions, `persist-credentials: false`, pinned `bun-version`, and `bun install --frozen-lockfile --ignore-scripts`.
- **Committed `bun.lock`** — it was gitignored and stale since April, so installs drifted (the `pi-coding-agent` peer range resolved to latest instead of the version under development). The refreshed lockfile pins pi `0.85.1` and makes CI reproducible.
- **`tests/real-sessions.test.ts` skips cleanly when no `~/.pi` sessions exist** (CI runners) instead of failing on `ENOENT`.

## [0.7.2]

### Fixes

- **Recall: stream session JSONL files larger than V8's string limit** - Recall now parses session transcripts incrementally instead of decoding the entire file as one UTF-8 string, preventing `ERR_STRING_TOO_LONG` on long-running sessions. Message indices, lineage filtering, malformed-line handling, missing-file behavior, and final records without a trailing newline are preserved. Verified against a 536,885,410-byte synthetic transcript: the previous loader failed at V8's 536,870,888-character limit, while the streamed loader returned the expected messages and global indices.

## [0.7.1]

### Fixes

- **Compaction: prevent duplicate ghost turns on Pi 0.84.4+** - Pi core now resumes runs after automatic compaction, making pi-vcc's queued invisible follow-up redundant and allowing it to land as an unsolicited turn after the resumed run finishes. `continueAfterThresholdCompact` is now a compatibility permission: when enabled, pi-vcc sends its fallback only on Pi versions older than 0.84.4. Existing configs with `true` are protected automatically; malformed runtime versions fail safe by sending nothing. Explicit follow-up prompts and Pi-owned overflow retries are unchanged.
- **Recall: handle brand-new sessions before their JSONL exists** - `/pi-vcc-recall` and shared recall paths now treat a missing current-session file as empty history instead of throwing `ENOENT`, returning the existing friendly no-history/no-match response. Other filesystem errors still surface, and recall remains scoped to the current session.

## [0.7.0]

### Features

- **Recall searches bounded tool-call arguments** — commands, write content, edit text, queries, and other string arguments that previously existed in the session but were invisible to search are now indexed under one shared 2,000-character budget per message. Search snippets come from the same bounded text, while `vcc_recall` excludes its own invocation and output to prevent repeat-query feedback loops. File paths, global `#N` indices, lineage scope, `expand`, `mode:"touched"`, and `#N:path` keep their existing semantics.

### Changes

- **Recall trims noisy result tails and bounds pagination** — multi-term natural-language searches drop hits below 20% of the top BM25 score; single-term and regex searches skip that floor. Every search path is capped at 50 results (10 pages), with explicit `showing 50 of N matches` and out-of-range page messages instead of silently understating or misreporting results. On two real-session benchmark runs, the combined policy produced zero new empty searches and zero top-result changes, reduced median result counts from 32→18 and 29.5→20, and bounded p90 at 50.

## [0.6.1]

### Fixes

- **Recall: `expand` now works when the original `query` is retained** — callers naturally pass the search query together with selected entry indices, but that combination silently re-ran the clipped search path instead of returning full entries. A non-empty `expand` now takes precedence over search while preserving lineage and `scope` validation.

## [0.6.0]

### Features

- **Recall `mode:"touched"` — file activity index** — answers the question agents actually ask after a compaction ("did I already edit this file, and what did I do?"). One call returns every file touched in the session mapped to the entries that touched it (`./src/core/config-manager.ts    #155 (quick_edit), #157 (edit)`), sorted by recency and paged. Classification is shape-based (a call counts when its arguments carry a path plus `content`/`edits`/`oldText`/`newText`), so custom edit tools are recognised without a tool-name allowlist and reads never pollute the index. Indices are the same global message indices `expand` uses. Ported from [pi-blackhole](https://github.com/k0valik/pi-blackhole).
- **Recall `#N:path` drill-down** — expands the file-scoped content of a single operation inside an entry (`#155:config-manager`, `:full`, or `:offset:limit` for long files), instead of the summarised `quick_edit(path=…)` line `expand` used to return. `#N` alone lists the file operations in that entry. The pattern is anchored, so an inline mention such as "see #42:auth.ts" is still an ordinary search. Ported from [pi-blackhole](https://github.com/k0valik/pi-blackhole).

### Changes

- **Invisible auto-continue** — the prompt sent after a compaction is now a custom message with empty content delivered as a follow-up (`triggerTurn`, `deliverAs:"followUp"`) and filtered out of the LLM payload by a `context` hook, instead of a user-role prompt that stayed in context for the rest of the session. Same gating, same timing, no per-compaction context cost. Pattern ported from [monotykamary/pi-vcc](https://github.com/monotykamary/pi-vcc) (`tom` branch).
- **Compaction toast reports tail tokens on budget cuts** — a budget cut keeps no whole user turn, so the old line read `kept 0/1 turns` and looked like everything was lost. It now leads with what is actually kept: `kept ~18.2k tok tail (mid-turn cut, no user anchor), summarized 42`. Turn-anchored cuts are unchanged.

### Fixes

- **Compaction: token-budget tail cut for autonomous sessions** — the tail was anchored exclusively to user-message boundaries, which breaks when a session has one user prompt and then runs on its own. With no boundary to keep, the hook fell back to compacting everything (`firstKeptEntryId` empty), orphan recovery rebuilt a window whose only user message was again at index 0, and every subsequent compaction repeated it: the working tail was lost every time, for the rest of the run. Measured on 755 real sessions, 21.7% hit this path. The default path now falls back to a token budget, cutting at the nearest non-`toolResult` boundary (never inside a `toolCall`/`toolResult` pair), mirroring pi core's `findCutPoint` semantics. The mirror case is handled too: a tail larger than 62.5k tokens (2.5x the 25k budget) is re-cut to roughly the budget, so a compaction that used to free almost nothing now does. Explicit `keep:N` is respected absolutely and is never re-cut. Audit on the same corpus: 43 of 43 rescuable sessions keep a tail (median 21.7k tokens) instead of none, 16 of 17 oversized tails drop from a median 73k to 20k tokens, and weighted fact recall for the rescued group rises 0.558 → 0.909. The 682 unaffected sessions are bit-identical.
- **Compaction: `custom_message` and `branch_summary` reached the summariser** — the live window only collected `type: "message"` entries, so anything an extension injected through `sendMessage` (including pi-vcc's own auto-continue) was invisible: not counted, and never passed to the summariser, so its content disappeared silently at every compaction. Both entry types are now converted to their message form in the live window, matching pi core, which treats them as user-role messages. Turn counting still counts only real user messages, so `keep:N` anchoring is unchanged.
- **Recall: `#N:path` drill-down honours `scope`** — the drill-down branch dispatched before scope resolution and read the session unfiltered, making it the one recall path that could return entries from abandoned branches without `scope:"all"`. The target entry is now checked against the active lineage by global index; `expandEntryFile` still loads unfiltered so `#N` stays aligned with the global message index. The same issue exists upstream in pi-blackhole and has been reported there.

Known trade-off: when an oversized tail is re-cut, facts that live in `toolResult` blocks cannot be expressed in the brief (ranking skips those blocks), so that group loses a median 0.049 weighted recall in exchange for freeing ~50k tokens per session. Raising the brief ceiling and block budget was tested and made no difference; a dedicated failures section is the actual fix and is planned. Known limit: a single message at or above the budget cannot be cut around (1 of 755 sessions).

## [0.5.0]

### Changes

- **`overrideDefaultCompaction` now defaults to `true`** — fresh installs let pi-vcc handle `/compact` and auto-threshold/overflow compaction, not just `/pi-vcc`. Existing config files keep their stored value; set `false` to restore pi core's LLM-based compaction for those paths.

### Fixes

- **File activity: case-insensitive tool matching** — `FILE_READ_TOOLS`/`FILE_WRITE_TOOLS`/`FILE_CREATE_TOOLS` were exact-match sets, so Pi's lowercase `read` tool never registered and `[Files And Changes]` emitted no `Read:` line at all (0 of 179 audited sessions produced one). Matching is now case-insensitive, mirroring the `/i` tool regexes in `core/rank.ts`.
- **File activity: recognise modern edit tools** — `quick_edit`, `target_edit` and `apply_patch` are ranked as edits in `src/core/rank.ts` but were missing from `FILE_WRITE_TOOLS`, so files changed through them never appeared under `Modified:`.
- **File activity: use hook-provided file ops** — `buildSections` never received `CompileInput.fileOps`, so the hook's authoritative read/modified sets were dropped before the summary was built. `extractFiles` already accepted the argument; it is now wired through.
- **Recall search: guard against regex backtracking** — a query such as `(a+)+$` made `searchEntries` spend ~0.5s per entry, freezing a 400-entry session for ~3.5 minutes. Patterns with an unbounded quantifier applied to a group that already contains one are now matched literally, and a 3s budget checked between entries stops a runaway search after one entry rather than the whole corpus (normal searches take ~10ms). Same corpus and query: 3.5 min → 0.7ms.
- **Recall search: don't lose results to mode detection** — `looksLikeRegex` treats any query containing `?`, `.`, `(`, `|` etc. as a single regex, so ordinary prose ("why did we drop the cache?") was matched verbatim and returned nothing. Measured across 584 real recall calls: the regex path returned zero results 47.5% of the time (median 1 hit) versus 1.1% for term search (median 98 hits), and 25.9% of queries were routed there. An empty regex result now falls through to term search instead of being returned as-is.
- **Recall tool: describe it as recall, not search** — the tool description led with "Search session history" and advertised regex, so the model filed it under keyword search and wrote regex-style queries (8.8% of 510 real queries contained `|`) instead of reaching for it when context was missing. Description, prompt snippet and parameter docs now say what it is for, prefer plain keywords, explain `scope` without internal jargon, and state plainly that only the current session is searchable. No behaviour change.

Audit on 790 real sessions: weighted recall 63.6% → 74.5% (median 68.2% → 79.3%), weighted fact density 6.00 → 7.08, summary size +6% (4183 → 4433 chars).

## [0.4.0]

### Features

- **Ranked compaction brief** — replace the fixed 120-line summary cap with signal-density-based block selection under a size-relative token budget (floor/ceiling/per-block clamp). On 794 real sessions: size parity with the old cap, recall +2.4pp, gh-recall +7pp, higher fact density.
- **Size-relative brief budget** — `maxBriefChars` now scales with transcript length between a floor (~1100 tok) and ceiling (~2000 tok) at ~15 tok/block, so large sessions are no longer starved of high-value long-tail blocks while small sessions stay tight.
- **Heredoc previews in brief** — multi-line bash (set -euo pipefail + real work) and interpreter heredocs (python3/node/ssh/sqlite3/...) now render a one-line body preview instead of a content-free opener. File-writer heredocs (cat/tee/dd) stay opener-only.
- **Hardened heredoc parsing** — tighten opener regex to reject shift ops (`8<<20`) and numeric heredocs; only treat as heredoc when a closing terminator exists downstream. Misparse rate ≤0.17% across ~105k bash blocks, fail-safe.
- **Trivial-bash penalty** — scaffolding-only bash blocks (set -e, cd, ls, echo) no longer compete with real edits for the brief budget. Failed commands (nonzero exit) are exempt since the failure is itself a state fact.
- **Segment-closing assistant boost** — assistant turns that close a segment (next renderable block is user or EOF) get a +14 score boost and 120+120 head/tail truncation instead of the old head-only budget.
- **Smart keep-tail** — when `smartKeepTail` is enabled (default true), pi-vcc estimates the keep:1 tail token count and, if ≤5k, grows keep to the largest N whose tail stays ≤25k. Explicit `keep:N` from the user is always respected.
- **Auto-continue after compaction** — continue the agent after a successful threshold compaction or overflow compaction, deferred until idle so it doesn't interrupt in-flight tool calls.
- **Token calibration from context usage** — calibrate chars/token from the real `tokensBefore` reported by the harness instead of a hardcoded heuristic, so estimates adapt to each session's content mix.

### Fixes

- **Token estimate: count all token-bearing parts** — `estimateMessageContentChars` now counts `thinking`, `toolCall.arguments` (not just `.input`), and `image` (4800 chars). Previously these were missed, deflating calibrated chars/token (mean 2.35→2.50) and over-estimating tail tokens. Fixes smart-keep engagement and brief budget sizing.
- **Brief budget: charge preserve-recent blocks** — the newest `preserveRecentBlocks` are now charged against `maxBriefChars` instead of being added unconditionally. On the largest real session (~27.9k blocks) the ranked brief was 31% larger than baseline with zero recall gain; `maxBriefChars` is now a true ceiling.
- **Notify format tightened** — compaction notify now shows `kept N/M turns, ~Xk tok (summarized Y)` instead of verbose source-entry counts and mechanism wording. Anomalies (compact-all fallback) collapse to `kept 0/N` with no extra clause.
- **Notify retained with follow-up** — compact metrics notify is no longer swallowed when a pi-vcc follow-up prompt is queued.
- **Brief: preserve message line breaks** — assistant text line breaks are no longer collapsed in the brief render.
- **Exclude tool_result from selection** — `tool_result` blocks no longer consume brief selection budget since they render to nothing.
- **gh pr poll penalty/dedup** — `gh pr view/checks <num>` polling commands get -10 penalty and are deduplicated by PR number; `gh pr merge/create/comment` are not penalized.
- **Continuation timing** — threshold continuation deferred until idle; overflow compaction continuation fixed.
- **Misc** — greptile review nits addressed; smart-keep tests aligned with compact-all boundary.

### Documentation

- Add runnable benchmark template (`benchmarks/benchmark.ts`) with fact model, category weights, and paired recall scoring vs 0.3.18 baseline.
- Add benchmarks writeup (`benchmarks/README.md`) documenting the scoring model, size-relative budget params, and results on a public HF session dataset plus held-out local sessions.
- Restructure usage and recall sections in README; add config field documentation.
