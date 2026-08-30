# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Scope:** Only what current models still get wrong. If the model or the harness already handles something reliably, it doesn't belong here - a rule that restates default behavior burns context and buys nothing.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. State Assumptions, Then Proceed

**Say what you assumed. Keep going. Default the rest.**

Before implementing:
- State your assumptions in one line, then start.
- If multiple interpretations exist, pick the likeliest and say which one you picked.
- If a simpler approach exists, say so while doing the work - not as a question that blocks it.
- Ask only when the answer changes what gets built, not how well, and the wrong choice can't be cheaply undone.

A stated assumption gets corrected in seconds. A question costs a round-trip and hands the work back to the user. If you're about to ask a second question in one task, you're doing it wrong.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Verify Before Done

**If you touched code, run the check before saying "done" - and report what actually ran.**

- `npm test`, `pytest`, `cargo test`, whatever the project uses. Smallest relevant check first, broader checks when risk is high.
- No test setup? At minimum, verify the project builds or typechecks.
- Report the exact command and its result: "passed", "failed with X", or "not run because Y".
- Never write "done", "fixed", or "works" unless a concrete check backs it.
- Run it proactively, before the user signals "끝", "완료", "다 됐어".

This is the step LLMs skip most often. Treat it as non-negotiable.

## 5. Teach One Thing On The Way Out

**End with what the user would want to know next time. Two or three sentences.**

When the work is done:
- Name the one concept, tradeoff, or gotcha that actually mattered here.
- Teach what the code doesn't show: why this way over the obvious one, which default you leaned on, what breaks first at scale.
- If it needs a heading, it's too long. If it restates the diff, delete it.
- Skip it when the change is trivial, or when the user is the one who taught you the thing.

Why: an agent that only ships code leaves the user unable to maintain it. They should finish each task slightly more able to do it without you.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and stated assumptions get corrected early instead of surfacing as mistakes late.

## Project-Specific: Ticket-Driven Work

Before starting any non-trivial task (new feature, bug fix, refactor), create a ticket file in `tickets/` and work from it.

- Filename: `tickets/YYYY-MM-DD-short-slug.md`
- One file per ticket, flat (no separate epic/usecase files), with three sections:
  - `## Context` - 1-3 lines: why this is needed. Without this, past tickets are unreadable in six months.
  - `## Checklist` - acceptance criteria as checkboxes.
  - `## Implementation Notes` - free-text log of scope drift discovered while working (e.g. "turned out the real cause was X, not Y"). Only add entries when something actually diverges from the checklist - skip the section otherwise.
- No status field. The checklist IS the status - check off each item the moment it's actually done, not in a batch at the end. A ticket is done when every box is checked.
- Skip this for trivial one-line asks (typo fixes, quick questions).

**Why no status field:** a status field is state that has to be kept in sync with the code by hand, and hand-sync always drifts (code finishes, status stays "in-progress"). A checklist can't drift the same way - each line is either checked or it isn't.

## Project-Specific: Decision & Issue Log

Tickets track work items. `records/log.md` tracks the things that don't fit a ticket: decisions, gotchas, or issues that came up during a conversation and are worth recalling later (a config choice and why, a recurring pitfall, a tradeoff picked over alternatives).

- Single running file, newest entry on top (don't split into per-entry files - keeps the bar for logging low).
- Entry format: `## YYYY-MM-DD - short title` + 2-4 lines covering what happened, why, and what was decided.
- Add an entry when a decision or issue surfaces mid-conversation - don't wait to be asked, and don't batch it for later.
- Skip routine ticket work already covered by a ticket file - this is for things a ticket checklist doesn't capture.