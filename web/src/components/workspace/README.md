# Problem workspace

`/p/<id>` (design: `.planning/design/screens/problem/`). `Workspace.astro` server-renders the
chrome, the statement and the highlighted starter; `mount.ts` turns it into the editor, runner,
timer and attempt recorder. Editor libs live in `src/lib/editor/`.

## Modes

`?mode=` picks the mode: `practice` (default), `drill`, `interview`, `placement`, `checkpoint`.
Parent flows can also call `mountWorkspace(root, { mode, targetSecs, backHref, onReport })`.

|                                                 | practice / drill                                                                                                                                                                                                                                                 | interview                                         | placement / checkpoint                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------- |
| Records                                         | `opened`, `hint_revealed`, `solution_peeked`, `say_aloud_checked`, `timer_restarted`, on Submit `test_run` then `passed` (`elapsed_ms`) or, after a confirm, `gave_up` (`reason: failed_submit`); Give up `gave_up`; leaving an opened unfinished attempt `left` | `opened`, `test_run` on Submit                    | `opened`, `hint_revealed`, `test_run` on Submit         |
| Never records                                   |                                                                                                                                                                                                                                                                  | `passed`, `gave_up`, `left`                       | `passed`, `gave_up`, `left`                             |
| Hints / key idea                                | yes / yes                                                                                                                                                                                                                                                        | hidden                                            | yes / no                                                |
| Solution, Custom input, pause, restart, give up | yes                                                                                                                                                                                                                                                              | no                                                | no                                                      |
| Focus mode, autocomplete                        | off / on                                                                                                                                                                                                                                                         | on / off ("Interview mode")                       | off / on                                                |
| Timer target                                    | problem target                                                                                                                                                                                                                                                   | `targetSecs`, else `interview_rules().round_secs` | problem target                                          |
| Back arrow                                      | `/app`                                                                                                                                                                                                                                                           | `/app`                                            | placement `/onboarding?step=warm-up`, checkpoint `/app` |

In every mode, a Run or Submit with failing tests records `tests_failed` (`via`, `tests`) for an opened, unfinished attempt, with only the tests that hadn't failed yet in that attempt. The mistake profile reads it (`crates/core/src/mistakes.rs`). Run records nothing else, and it never opens an attempt.

## Exam completion contract

After every Run, Submit and hint the workspace reports a `WorkspaceReport`:

```ts
interface WorkspaceReport {
  problem: string;
  attempt: string | null; // events.jsonl attempt id, null before the first recorded action
  mode: Mode;
  event: "run" | "submit" | "hint";
  passed: number;
  total: number;
  green: boolean; // total > 0 && passed === total, for this run
  hints: number; // hints opened in this attempt
  elapsedMs: number; // timer, pauses excluded
  overTarget: boolean;
}
```

It arrives two ways: `opts.onReport(report)` when the parent mounts the workspace itself, and a
bubbling `myleet:workspace-report` `CustomEvent` (detail = the report) on `#workspace`, which a
page script can catch on `document`:

```ts
document.addEventListener("myleet:workspace-report", (e) => {
  const r = (e as CustomEvent<WorkspaceReport>).detail;
  if (r.event === "submit") finishRound(r); // the parent records the outcome
});
```

In exam modes the parent owns the outcome: use the last `submit` report to build
`placementDone` / `checkpointDone` results (`{problem, passed: r.green, hints: r.hints}`), or append
its own `passed` line (`trainer.eventLine({kind: "passed", attempt: r.attempt, mode, data: {elapsed_ms}})`) for an interview round. Practice and drill also emit reports, after the workspace has
recorded the attempt itself.

## Personalization mount points

`mountWorkspace` takes `renderReason(el, ctx)` for the "Why this one" note at the top of the
Problem pane (`[data-reason]`, shown in full; it otherwise shows Today's reason, and the note
stays hidden when there is none). The bar keeps the breadcrumb beside the `[data-pace]`
"Target 25 min. You usually take 19." line. `renderChanges(el, ctx)` fills the
result sheet's "What this changes" block (`[data-changes]`, empty without it). A pass after a
miss earlier the same day is a retry: the clock keeps running from the first attempt, the sheet
says "Passed on a retry", and it leaves out the personal note and "What this changes", because
the skill model still counts that pass as clean.

The page doesn't load `styles/components.css`; the shared dialog and toast styles come from
`styles/overlay.css`, and `#toasts` sits in the workspace so `toast()` from `lib/ui/overlay`
shows here too.
