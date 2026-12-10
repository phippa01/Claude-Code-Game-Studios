# Story 003: One city district with roads, alleys, ramps and an elevated road

> **Epic**: Neon Courier
> **Status**: In Progress
> **Layer**: Feature
> **Type**: Visual/Feel
> **Estimate**: L
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-10

## Context

**GDD**: `design/game-brief.md`
**Requirement**: Brief MVP feature 2

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Hooks, First minute, Kill condition, Out of scope), scoped to this story:*

- [ ] One district with a garage start point and a boundary the car cannot leave
- [ ] Main roads plus alleys that cut corners, at least one ramp, and one elevated road with ways on and off
- [ ] Every drop-off point has at least two real routes from typical start points (main road vs shortcut); no single route is always obviously best
- [ ] Shortcut entrances are easy to spot while driving
- [ ] The car cannot get stuck on curbs, ramp edges or corners anywhere in the district
- [ ] Story 002's drop-off points are placed around the district
- [ ] Built from modular pieces (placeholder blocks now; Blender models can replace them later)
- [ ] Holds a steady 60 fps on PC (frame budget 16.6 ms)

---

## Implementation Notes

- Placeholder geometry is fine; the neon look is Story 005
- Check `docs/engine-reference/unity/` before any Unity API

---

## Out of Scope

- Story 004: traffic
- Story 005: neon materials, billboards, rain
- More than one district (brief: Out of scope)

---

## Files

- `Assets/Editor/NeonCityBuilder.cs` — one-click builder (menu Neon Courier > Build Neon City (Full Game)) — lays out the whole district: towers, alleys, plazas, jump humps, elevated expressway, garage, boundary walls, skyline
- `Assets/Scripts/FX/Hologram.cs` — scrolling/flickering billboards and spinning plaza statues
- Generated (by the builder, not hand-written): `Assets/Generated/NeonCity/`, `Assets/Scenes/NeonCity.unity`

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: automated tests are waived; the retained screenshot is not.*

**Story Type**: Visual/Feel
**Required evidence**:
- A retained screenshot in `production/qa/evidence/` + sign-off in `production/qa/evidence/story-003-city-district-evidence.md`

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: `production/epics/neon-courier/story-001-car-handling.md`, `production/epics/neon-courier/story-002-delivery-jobs.md`
- Unlocks: `production/epics/neon-courier/story-004-traffic.md`, `production/epics/neon-courier/story-005-neon-look.md`
