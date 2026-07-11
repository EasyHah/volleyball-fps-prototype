# Reset Platform on Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Return the tray to its centered, horizontal default state every time the player releases the combined-arm input.

**Architecture:** Detect the transition from `platformReady: true` to `false` in `SceneApp`, reset the existing mutable `PlatformControl` object to `DEFAULT_PLATFORM_CONTROL`, and leave `ArmContactSurface` responsible for its existing smooth pose transition back to rest.

**Tech Stack:** TypeScript 5, Three.js 0.168, Vitest 2, Vite 5

---

### Task 1: Define the Release Reset Decision

**Files:**
- Create: `src/game/platformReleaseReset.ts`
- Create: `src/game/platformReleaseReset.test.ts`

- [ ] **Step 1: Write the failing transition test**

```ts
expect(shouldResetPlatformOnRelease(true, false)).toBe(true);
expect(shouldResetPlatformOnRelease(true, true)).toBe(false);
expect(shouldResetPlatformOnRelease(false, false)).toBe(false);
expect(shouldResetPlatformOnRelease(false, true)).toBe(false);
```

- [ ] **Step 2: Run the focused test and verify the missing-module failure**

Run: `npm test -- src/game/platformReleaseReset.test.ts`

Expected: FAIL because the helper does not exist.

- [ ] **Step 3: Implement the pure falling-edge helper**

```ts
export const shouldResetPlatformOnRelease = (
  wasPlatformReady: boolean,
  isPlatformReady: boolean
): boolean => wasPlatformReady && !isPlatformReady;
```

- [ ] **Step 4: Run the focused test and verify pass**

Run: `npm test -- src/game/platformReleaseReset.test.ts`

Expected: PASS.

### Task 2: Reset the Existing Platform Control on Release

**Files:**
- Modify: `src/app/SceneApp.ts`
- Test: `src/game/platformReleaseReset.test.ts`

- [ ] **Step 1: Track platform input across frames**

Add `private wasPlatformReady = false` to `SceneApp`. After consuming input, call `shouldResetPlatformOnRelease(this.wasPlatformReady, input.platformReady)`.

- [ ] **Step 2: Reset all tray degrees of freedom on the falling edge**

When the helper returns true, use `Object.assign(this.platformControl, DEFAULT_PLATFORM_CONTROL)` before arms are updated. This resets lateral position, height, inward roll, and remote-edge pitch while preserving the same mutable control object used by the scene.

- [ ] **Step 3: Save the current input state**

Set `this.wasPlatformReady = input.platformReady` once per update after the edge check. Do not use `arms.isReady`, because its collision hysteresis intentionally lingers after mouse-up.

- [ ] **Step 4: Run focused checks**

Run: `npm test -- src/game/platformReleaseReset.test.ts src/input/InputController.test.ts src/player/ArmContactSurface.test.ts`

Run: `npx tsc --noEmit`

Expected: all tests pass and TypeScript exits zero.

### Task 3: Complete Verification

**Files:**
- No production changes expected

- [ ] **Step 1: Run full verification**

Run: `npm test && npm run build`

Expected: all tests pass and production build succeeds; the existing Three.js chunk warning remains acceptable.
