# Tanks for the Cover

Identify the mode from the request and [README](README.md). For «Трофейная оборона», use
[its rules](experiments/tank-roguelite/README.md) and edit `experiments/tank-roguelite/src/`.
Preserve the standalone offline HTML. Rebuild affected bundles with `npm run build:roguelite`
and `npm run build:roguelite -- --playtest`. Classic (`classic.html`) and the 3D experiment
have separate rules, sources and checks. Run `npm test` for final local verification of changes.

## Choosing project skills

At intake and when the task changes stage, select the smallest matching set by the
requested outcome. Read only the selected `.agents/skills/<name>/SKILL.md` from this
checkout. Use the path directly if the session does not list a skill. Skip all six for
unrelated work such as CI, publishing, tooling or mechanical refactors.

| When | Skill | Responsibility |
| --- | --- | --- |
| Design a rule, enemy or arena | `stress-testing-game-concepts` | Find trivial strategies and meaningful tactical choices |
| Design or implement the battlefield | `directing-game-visuals` | Distinguish units, terrain, routes and persistent states |
| Design or implement controls | `game-ui-frontend` | HUD, menus, prompts, focus and action consequences |
| Tune feedback over time | `maximizing-game-feel` | Shot, hit and reward cues, animation and sound |
| Measure playable rules | `evaluating-gameplay-balance` | Compare tactics, costs, wave difficulty and progression |
| Verify player-facing changes or run requested QA | `game-playtest` | Observe actual browser play and report reproducible issues |

For mixed work, separate responsibilities. Evaluating a mine's **price** belongs to balance,
its **purchase preview** to UI, its **armed silhouette** to visuals and its **detonation
feedback** to feel. Applying a settled number alone needs no balance study.
Verify the changed interaction in the browser once it is playable.
Do not expand an advice-only task into implementation or a full playtest.

When Take the Baton is active, use these skills within its existing stages. Carry the
agreed behavior, evidence and open questions into the existing handoff. Keep independent
diff review separate. Skills confer no authority to change scope or publish.
