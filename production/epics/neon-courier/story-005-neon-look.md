# Story 005: Neon night look

> **Epic**: Neon Courier
> **Status**: In Progress
> **Layer**: Presentation
> **Type**: Visual/Feel
> **Estimate**: M
> **Build step**: core
> **Manifest Version**: N/A (minimal — no control manifest)
> **Last Updated**: 2026-12-10

## Context

**GDD**: `design/game-brief.md`
**Requirement**: Brief MVP feature 5

**ADR Governing Implementation**: N/A (minimal — no ADRs)
**ADR Decision Summary**: N/A (minimal — no ADRs)
**ADR Version**: N/A (minimal — no ADRs)

**Engine**: Unity 6.3 LTS | **Risk**: HIGH
**Engine Notes**: none (no ADR engine-compatibility analysis at minimal)

**Control Manifest Rules (this layer)**: N/A (minimal — no control manifest)

---

## Acceptance Criteria

*From `design/game-brief.md` (Pitch, Look and references), scoped to this story:*

- [ ] Night-time district; wet streets visibly reflect the neon
- [ ] Palette roles hold: pink and cyan for the city's neon, amber only for delivery markers and drop-offs
- [ ] Holographic billboards on buildings
- [ ] Glow (bloom) on neon, car lights and delivery markers
- [ ] The car leaves a glowing light trail that stretches at speed and while boosting
- [ ] Light rain falls
- [ ] Road edges, traffic and the delivery arrow stay clearly readable at night
- [ ] 60 fps holds on PC with every effect on; effects can be turned down for mobile

---

## Implementation Notes

- URP (project rendering setting); post-processing through a Volume (`docs/engine-reference/unity/modules/rendering.md`)
- Additional lights are limited per object in URP: prefer emissive materials and bloom over many real lights
- Route rendering and shader work to `unity-shader-specialist`
- Check `docs/engine-reference/unity/` before any Unity API

---

## Out of Scope

- Music (brief: Out of scope)
- Final Blender art: placeholder shapes with neon materials are enough

---

## Files

- `Assets/Editor/NeonCityBuilder.cs` — one-click builder (menu Neon Courier > Build Neon City (Full Game)) — materials, procedural textures, fog, post-processing profile, baked reflection probes, car lights
- `Assets/Scripts/FX/CarVisuals.cs` — body lean, wheels, light trails, underglow, brake lights
- `Assets/Scripts/FX/CameraFX.cs` — crash shake, boost warp
- `Assets/Scripts/FX/RainFX.cs` — rain
- `Assets/Scripts/FX/Hologram.cs` — holographic billboards
- `Assets/Scripts/FX/GameAudio.cs` — synthesized engine, rain and boost sound
- `Assets/Scripts/FX/SfxPlayer.cs` — synthesized event sounds

## QA Test Cases

*N/A — no qa-lead specs at this tier; implement against the Acceptance Criteria above*

---

## Test Evidence

*Governed by `qa.level: minimal`: automated tests are waived; the retained screenshot is not.*

**Story Type**: Visual/Feel
**Required evidence**:
- A retained screenshot in `production/qa/evidence/` + sign-off in `production/qa/evidence/story-005-neon-look-evidence.md`

**Status**: [ ] Not yet created

---

## Dependencies

- Depends on: `production/epics/neon-courier/story-003-city-district.md`
- Unlocks: None
