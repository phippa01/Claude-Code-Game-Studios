<!-- PROTOTYPE - NOT FOR PRODUCTION -->
<!-- Question: Does revealing a dark world with light feel magical and rewarding on its own? -->
<!-- Date: 2026-12-10 -->

# Lantern Keeper: concept prototype

**Status:** in progress (waiting for the first play in Unity)

## What this tests

> If the player carries a light through darkness that reveals hidden paths and wakes plants,
> exploring will feel magical and rewarding. We'll know it's true if a first-time player keeps
> exploring for **3+ minutes without being told to**, and heads into dark areas on purpose.

**Riskiest assumption:** revealing the world with light is rewarding by itself, with no
enemies, score or story. So that is all this build contains.

## How to run it (Unity 6.3 LTS, on your Mac)

1. **Unity Hub → New project →** pick the **Universal 3D** template (make sure the version at
   the top says 6.3). Name it `LanternKeeper`, save it on your **Desktop**, and click
   **Create project**. Wait for Unity to open.
2. **GitHub Desktop → Fetch origin → Pull** on the branch `claude/laughing-pasteur-406lji`.
3. In **Finder**, open your cloned project folder → `prototypes` → `lantern-keeper-concept`.
   Drag **`LanternKeeperPrototype.cs`** into Unity's **Project** window (bottom of the screen),
   onto the **Assets** folder.
4. Wait a few seconds while Unity reads the file (a small spinner, bottom right).
5. Press **▶ Play** at the top of Unity.

**Controls:** click (or tap) and **hold** where you want the lantern to drift, or use
**WASD / arrow keys**.

The script builds the whole valley itself, so there's nothing to arrange in the scene. This
Unity project is a throwaway test, kept separate from the real game on purpose.

## What to watch for

- Do you **want** to keep going? Note the time when you'd stop if nobody were watching.
- Do you head **toward the faint specks** in the dark on purpose?
- Does a plant waking up feel like a small reward, or does it get old?
- Best of all: let someone who hasn't seen it play, **without explaining anything**. Watch
  silently. Afterwards ask only: *"What was confusing?"*

The **Console** window (Window → General → Console) logs progress, e.g.
`[Lantern] 20/58 plants awake at 2:14`. That's the measurable signal for the test.

## Tweaking while it plays

While playing, click **LanternKeeperPrototype** in the **Hierarchy** window (left). The
**Inspector** (right) shows the tuning knobs: speed, light range, how far the light reveals,
glow strength, fog. Changes made during Play reset when you stop, so note any you like.

## If something goes wrong

- **Red errors in the Console:** copy them (select, then Cmd+C) and paste them to Claude.
- **Error mentioning `UnityEngine.InputSystem`:** open **Window → Package Manager →
  Unity Registry**, search **Input System**, click **Install**, and say **Yes** if Unity asks
  to restart.
- **Everything is pink:** the project isn't using URP. Re-create it with the **Universal 3D**
  template.
- **Nothing happens when you click:** click inside the **Game** view first, then hold.

## Findings

_To be filled in after play (Phase 6 debrief)._
