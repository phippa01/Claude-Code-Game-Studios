# Story 002: Delivery jobs, shift clock and waypoint arrow

> **Epic**: Neon Courier
> **Status**: Ready
> **Layer**: Core
> **Type**: Logic
> **Estimate**: M
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: [set by /dev-story when implementation begins]

## Context

**GDD**: `design/game-brief.md`
**Requirement**: Brief MVP feature 3

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Goal & fail state, First minute, Challenge, Core loop), scoped to this story:*

- [ ] A shift starts in the garage with a running shift clock and a first delivery whose drop-off is about 45 seconds' drive away
- [ ] A holographic arrow or marker always points toward the current drop-off
- [ ] Reaching the drop-off zone completes the delivery: deliveries +1, a time bonus is added to the shift clock, and the next job is assigned at once
- [ ] The shift clock counts down in real time; at 0 the shift ends and driving stops
- [ ] A crash (hitting something above a speed threshold) removes seconds from the clock
- [ ] From about the third delivery, time bonuses shrink and drop-offs are farther away
- [ ] Drop-offs come from a defined list of points, never inside geometry
- [ ] Start time, time bonus, crash penalty, crash speed threshold and the difficulty step live in a tuning asset, with no hardcoded gameplay numbers

---

## Implementation Notes

- Keep the clock and job logic in plain C# classes the MonoBehaviours call, so they can be unit-tested later
- A temporary on-screen readout of time left and deliveries is enough here; the real HUD is Story 006
- Check `docs/engine-reference/unity/` before any Unity API

---

## Out of Scope

- Story 003: the district and its real drop-off points (a few points on the test street are enough here)
- Story 006: the HUD and shift-over screen

---

## Files

- `Assets/Scripts/Delivery/ShiftClock.cs`
- `Assets/Scripts/Delivery/DeliveryManager.cs`
- `Assets/Scripts/Delivery/DeliveryTuning.cs` (ScriptableObject)
- `Assets/Scripts/Delivery/WaypointArrow.cs`
- `Assets/Data/DeliveryTuning.asset`
- `Assets/Tests/EditMode/ShiftClockTests.cs` (optional: tests waived at `qa.level: minimal`)

---

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: tests are waived (advisory).*

**Story Type**: Logic
**Required evidence**:
- Test: waived at qa.level minimal

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: `production/epics/neon-courier/story-001-car-handling.md`
- Unlocks: `production/epics/neon-courier/story-003-city-district.md`, `production/epics/neon-courier/story-004-traffic.md`, `production/epics/neon-courier/story-006-hud-shift-over.md`
