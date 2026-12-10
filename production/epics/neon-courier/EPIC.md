# Epic: Neon Courier

> **Source**: `design/game-brief.md` (workflow `minimal`: no GDD, ADRs or control manifest)
> **Engine**: Unity 6.3 LTS · C#
> **Status**: Stories created

## Goal

Thread a glowing courier car through a rain-slicked neon megacity, racing the clock and
finding your own shortcuts to deliver before time runs out.

## Scope

The brief's Features list:

1. Arcade car handling with drift and boost
2. One city district with main roads, alleys, ramps and an elevated road
3. Delivery jobs with countdown timer and waypoint arrow
4. City traffic to weave through (near-miss boost)
5. Neon night look: wet reflective streets, glow, car light trail
6. On-screen timer and score, plus a "shift over" screen with restart
7. Touch controls for mobile

## Order

The brief's Build order: car handling and one failable timed delivery first, then the
district, traffic, the look, the HUD and shift-over screen, then touch controls.

## Prerequisite

The game's Unity project lives at the repo root (`Assets/`, `Packages/`, `ProjectSettings/`),
created from Unity Hub's **Universal 3D** template on Unity 6.3 LTS. It is separate from any
throwaway project under `prototypes/`.

## Stories

| # | Story | Type | Status | ADR |
|---|-------|------|--------|-----|
| 001 | Arcade car handling with drift and boost | Visual/Feel | Ready | N/A (minimal) |
| 002 | Delivery jobs, shift clock and waypoint arrow | Logic | Ready | N/A (minimal) |
| 003 | One city district with roads, alleys, ramps and an elevated road | Visual/Feel | Ready | N/A (minimal) |
| 004 | City traffic and near-miss boost | Integration | Ready | N/A (minimal) |
| 005 | Neon night look | Visual/Feel | Ready | N/A (minimal) |
| 006 | Timer, score and shift-over screen with restart | UI | Ready | N/A (minimal) |
| 007 | Touch controls for mobile | UI | Ready | N/A (minimal) |
