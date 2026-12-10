# Story 006: Timer, score and shift-over screen with restart

> **Epic**: Neon Courier
> **Status**: In Progress
> **Layer**: Presentation
> **Type**: UI
> **Estimate**: M
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-10

## Context

**GDD**: `design/game-brief.md`
**Requirement**: Brief MVP feature 6

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Goal & fail state, First minute), scoped to this story:*

- [ ] On screen while driving: time left on the shift clock, deliveries made, and the boost meter
- [ ] When a delivery adds time, the bonus is shown so the player sees time added
- [ ] When the clock reaches 0, a shift-over screen shows deliveries made (the score)
- [ ] Restart on the shift-over screen starts a fresh shift from the garage
- [ ] Restart works by keyboard, mouse click and tap
- [ ] Text is readable on both a PC screen and a phone screen

---

## Implementation Notes

- UI Toolkit is the recommended runtime UI in Unity 6 (`docs/engine-reference/unity/modules/ui.md`); route to `unity-ui-specialist`
- Replaces Story 002's temporary readout
- Check `docs/engine-reference/unity/` before any Unity API

---

## Out of Scope

- Story 007: on-screen touch driving controls
- Menus, settings, high-score saving (no save system in scope)

---

## Files

- `Assets/Scripts/UI/GameHUD.cs` — clock, deliveries, distance, speed, boost bar, pop-ups, Shift Over screen, restart
- `Assets/Editor/NeonCityBuilder.cs` — one-click builder (menu Neon Courier > Build Neon City (Full Game)) — adds the HUD to the scene

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: automated tests are waived; the retained screenshot is not.*

**Story Type**: UI
**Required evidence**:
- A retained screenshot of each screen touched (driving HUD, shift-over screen) in `production/qa/evidence/`

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: `production/epics/neon-courier/story-002-delivery-jobs.md`
- Unlocks: `production/epics/neon-courier/story-007-touch-controls.md`
