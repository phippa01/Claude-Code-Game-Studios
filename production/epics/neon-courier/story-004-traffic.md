# Story 004: City traffic and near-miss boost

> **Epic**: Neon Courier
> **Status**: In Progress
> **Layer**: Feature
> **Type**: Integration
> **Estimate**: M
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-10

## Context

**GDD**: `design/game-brief.md`
**Requirement**: Brief MVP feature 4 (Your systems: city traffic · in the slice)

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Hooks, Challenge, Core loop), scoped to this story:*

- [ ] Traffic cars drive the main roads in lanes, following the road's direction and turning at junctions
- [ ] Traffic gets denser from about the third delivery
- [ ] Hitting a traffic car counts as a crash: the car slows and Story 002's time penalty applies
- [ ] Passing very close to a traffic car without touching it is a near-miss: it adds boost to the meter, with a visible cue
- [ ] Traffic never spawns in the camera's view or on top of the player
- [ ] Traffic stays on main roads, so alleys stay open as shortcuts
- [ ] Density, near-miss distance and boost gained live in a tuning asset
- [ ] 60 fps holds on PC at the highest traffic density

---

## Implementation Notes

- Simple lane-following waypoints, not full AI pathfinding
- Check `docs/engine-reference/unity/` before any Unity API

---

## Out of Scope

- Police drones and rival couriers (brief: Out of scope)
- Story 005: traffic headlights and neon styling

---

## Files

- `Assets/Editor/NeonCityBuilder.cs` — one-click builder (menu Neon Courier > Build Neon City (Full Game)) — creates the traffic car templates
- `Assets/Scripts/Traffic/TrafficSystem.cs` — spawns, routes and despawns traffic on the road grid
- `Assets/Scripts/Traffic/TrafficCar.cs` — lane driving, junction turns, avoidance
- `Assets/Scripts/Traffic/NearMissDetector.cs` — near-miss boost reward
- `Assets/Scripts/Game/CrashDetector.cs` — traffic hit penalty and speed loss

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: tests are waived (advisory).*

**Story Type**: Integration
**Required evidence**:
- Test: waived at qa.level minimal

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: `production/epics/neon-courier/story-001-car-handling.md`, `production/epics/neon-courier/story-002-delivery-jobs.md`, `production/epics/neon-courier/story-003-city-district.md`
- Unlocks: None
