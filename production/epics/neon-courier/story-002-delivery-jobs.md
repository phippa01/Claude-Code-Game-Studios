# Story 002: Delivery jobs, shift clock and waypoint arrow

> **Epic**: Neon Courier
> **Status**: In Progress
> **Layer**: Core
> **Type**: Logic
> **Estimate**: M
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-10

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

- `Assets/Editor/NeonCityBuilder.cs` — one-click builder (menu Neon Courier > Build Neon City (Full Game)) — creates the drop-off points, beacon and arrow
- `Assets/Scripts/Game/GameTuning.cs` — shift, job, crash, traffic and near-miss values (ScriptableObject; asset `Assets/Data/GameTuning.asset`)
- `Assets/Scripts/Game/ShiftManager.cs` — shift clock, job assignment, time bonus, best score, restart
- `Assets/Scripts/Game/DropOffPoint.cs` — trigger that completes a delivery
- `Assets/Scripts/Game/DeliveryArrow.cs` — arrow over the car pointing at the target
- `Assets/Scripts/Game/CrashDetector.cs` — crash time penalty
- `Assets/Scripts/FX/BeaconPulse.cs` — pulsing amber beacon
- `Assets/Scripts/Car/CarController.cs` — modified: `Locked` flag stops the car at shift end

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
