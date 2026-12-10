# Story 001: Arcade car handling with drift and boost

> **Epic**: Neon Courier
> **Status**: In Progress
> **Layer**: Core
> **Type**: Visual/Feel
> **Estimate**: L
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-10

## Context

**GDD**: `design/game-brief.md`
**Requirement**: Brief MVP feature 1

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Controls, Hooks, Look, Kill condition), scoped to this story:*

- [ ] W / Up arrow accelerates; S / Down arrow brakes, then reverses; A/D or Left/Right steer
- [ ] Holding Space while turning puts the car into a drift: the rear slides out and the car carries speed through the corner; releasing Space regains grip
- [ ] Shift spends a boost meter for a burst of extra speed; with the meter empty, Shift does nothing; the meter refills slowly over time (near-miss refill arrives in Story 004)
- [ ] A low chase camera stays behind the car and keeps it in view through drifts and at top speed
- [ ] Hitting a wall slows the car without flipping it or sticking it to the wall; the player can always reverse out
- [ ] Every handling value (top speed, acceleration, braking, steering, drift grip, boost strength, boost refill) lives in one tuning asset editable in the Inspector, with no hardcoded gameplay numbers
- [ ] Driven on a single test street with a straight, a sharp corner and a wall
- [ ] Kill-condition check: after at most two tuning rounds, the person who plays it says steering does not feel floaty

---

## Implementation Notes

- Arcade handling, not a simulation: responsiveness over realism
- Input through the Input System package (`docs/engine-reference/unity/modules/input.md`); the legacy Input Manager is deprecated in Unity 6
- Check `docs/engine-reference/unity/` before any Unity API: the pinned version is beyond the model's training data

---

## Out of Scope

- Story 002: delivery jobs, the shift clock, crash time penalty
- Story 004: near-miss boost refill
- Story 005: light trail and neon look
- Story 007: touch controls

---

## Files

- `Assets/Scripts/Car/CarTuning.cs` — created (all handling and camera numbers, ScriptableObject)
- `Assets/Scripts/Car/CarController.cs` — created (Rigidbody arcade handling: drive, brake/reverse, steer, drift, boost, wall scrape, debug label)
- `Assets/Scripts/Car/KeyboardCarInput.cs` — created (Input System keyboard → controller inputs)
- `Assets/Scripts/Car/ChaseCamera.cs` — created (low chase camera, boost FOV kick)
- `Assets/Editor/NeonCourierSetupMenu.cs` — created (menu: Neon Courier > Build Story 001 Test Street; builds tuning asset, materials, TestStreet scene)

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: automated tests are waived; the retained screenshot is not.*

**Story Type**: Visual/Feel
**Required evidence**:
- A retained screenshot in `production/qa/evidence/` + sign-off in `production/qa/evidence/story-001-car-handling-evidence.md`

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: the game's Unity project existing at the repo root (see `EPIC.md`, Prerequisite)
- Unlocks: `production/epics/neon-courier/story-002-delivery-jobs.md`, `production/epics/neon-courier/story-003-city-district.md`, `production/epics/neon-courier/story-007-touch-controls.md`
