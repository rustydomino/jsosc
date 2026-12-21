# Working on jsosc

jsosc is a browser-based platform for undergraduate neuroscience and
neurophysiology experiments. Keep the instruments simple enough that students
can focus on the physiology. The first planned teaching experiment is an
interactive Goldman–Hodgkin–Katz (GHK) voltage simulator.

## Collaboration

- Discuss architectural changes with the user before implementing them.
- Use ELI5 explanations for architecture discussions. Assume general JavaScript
  knowledge. Start with a familiar example, explain what would change and why
  it matters for jsosc, then cover tradeoffs in plain language. Define any
  necessary jargon.
- Commit only when the user explicitly requests a commit.

## End-of-day wrap-up

Around 11:30 PM in the user's current local time zone, if we're still working
on jsosc, ask once whether the user wants to wrap up. Use the device's local
time so the reminder follows the user when traveling. Skip it if it was
already sent or the user has already wrapped up. Wait for the user's go-ahead.

When the user asks to wrap up, at any time of day:

1. Check the Git branch, working tree and pending changes.
2. Run `node --test` from the repository root and report the result.
3. Update relevant project documentation to reflect the day's work and
   decisions. Leave unrelated files alone.
4. Stop the local demo server if it is running. Verify the command and
   project directory before stopping it, then confirm the port is free.
   Leave unrelated processes alone.
5. Recheck Git status and give a brief summary of what's complete, what
   remains uncommitted, any open issues and the recommended next step.

A wrap-up request alone does not authorize a commit. Wait for explicit approval.

## Design conventions

- Prefer vanilla JavaScript, native ES modules and Web Components. Keep the
  demo runnable from a static web server without a build step.
- Avoid external dependencies unless there is a clear benefit. Explain the
  need and tradeoffs before introducing one.
- Keep physiological models independent of the UI and rendering. The shared
  clock supplies experiment time, models calculate values, and scopes display
  timestamped samples. Keep simulation timing independent of screen refresh.
- Use SI-compatible units and label physical quantities explicitly on controls,
  axes and readouts. Pass timestamps and window durations in seconds. Convert
  to display units such as ms at the UI boundary.

## Verification

- Run `node --test` from the repository root before committing. Report any
  failures or checks that could not run.
- If the only repository changes are documentation-only changes that cannot
  affect runtime behavior, do not run the full regression test suite before
  committing. Documentation-specific checks may still be run when relevant.
  If documentation changes include executable examples, generated files,
  configuration, schemas, or anything consumed by tests or build tooling, run
  the appropriate tests.
- For visual or interaction changes, check the affected behavior in a browser.
  Start the demo server only when needed. Reuse it if already running for
  this project. Otherwise, run `python3 -m http.server 8765 --bind 127.0.0.1`
  from the repository root and open http://127.0.0.1:8765/.
