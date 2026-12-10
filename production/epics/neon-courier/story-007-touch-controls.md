# Story 007: Touch controls for mobile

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
**Requirement**: Brief MVP feature 7

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Controls: "on-screen steering, auto-accelerate, tap to drift"), scoped to this story:*

- [ ] On a touchscreen, on-screen steering controls appear; on a PC without touch they stay hidden
- [ ] On a touchscreen the car accelerates by itself
- [ ] Tapping a drift button drifts the car
- [ ] A boost button spends the boost meter *(the brief names no mobile boost input; provisional)*
- [ ] The touch controls never cover the shift clock, the score or the delivery arrow
- [ ] Checked in Unity's Device Simulator or on a real phone

---

## Implementation Notes

- Input through the Input System package; touch via EnhancedTouch (`docs/engine-reference/unity/modules/input.md`)
- Route to `unity-ui-specialist`
- Check `docs/engine-reference/unity/` before any Unity API

---

## Out of Scope

- Gamepad support (Partial in technical preferences; not a brief feature)
- Tilt steering

---

## Files

- `Assets/Scripts/UI/TouchCarInput.cs` — on-screen steer, drift and boost buttons; auto-accelerate
- `Assets/Editor/NeonCityBuilder.cs` — one-click builder (menu Neon Courier > Build Neon City (Full Game)) — adds touch input to the car

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: automated tests are waived; the retained screenshot is not.*

**Story Type**: UI
**Required evidence**:
- A retained screenshot of the touch controls over the driving view in `production/qa/evidence/`

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: `production/epics/neon-courier/story-001-car-handling.md`, `production/epics/neon-courier/story-006-hud-shift-over.md`
- Unlocks: None
