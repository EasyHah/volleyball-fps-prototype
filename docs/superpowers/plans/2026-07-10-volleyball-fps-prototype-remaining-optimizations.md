# Volleyball FPS Prototype Remaining Optimizations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the remaining high-value prototype work with a verified serve-to-rebound path, adjustable mouse look, a readable volleyball court, and screenshot-based visual calibration.

**Architecture:** Extend the existing production-component integration test, pass sensitivity explicitly through the input boundary, and isolate static court construction in a focused scene module consumed by `SceneApp`. Keep court geometry visual-only and leave the ball lifecycle and collision contracts unchanged.

**Tech Stack:** TypeScript, Three.js 0.168, Vitest 2, lil-gui, Vite 5

---

### Task 1: Verify the Complete Serve-to-Rebound Path

**Files:**
- Modify: `src/player/ArmContactSurface.test.ts`

- [ ] **Step 1: Strengthen the existing integration test**

Rename `catches the default served ball when platform stays active` to `serves, catches, and rebounds the ball through the production physics path`. Store the first hit result, apply it to the ball, and assert the outgoing direction:

```ts
let hit = false;

for (let i = 0; i < 180; i += 1) {
  ball.integrate(1 / 120, params);

  const result = resolveBallSurfaceCollision({
    previousPosition: ball.previousPosition,
    nextPosition: ball.position,
    velocity: ball.velocity,
    radius: ball.radius,
    surface: arms.getSurface(),
    params,
    assistedTargetVelocity: new Vector3(0, 1, -7)
  });

  if (result.hit) {
    ball.applyCollision(result.outgoingVelocity, result.penetrationCorrection);
    hit = true;
    break;
  }
}

expect(hit).toBe(true);
expect(ball.velocity.y).toBeGreaterThan(0);
expect(ball.velocity.z).toBeLessThan(0);
expect(ball.isCoolingDown).toBe(true);
```

- [ ] **Step 2: Run the focused test**

Run: `npm test -- src/player/ArmContactSurface.test.ts`

Expected: PASS. This is a missing regression assertion over behavior already implemented by the current physics changes, so no artificial production failure is required.

- [ ] **Step 3: Commit the regression coverage**

```bash
git add src/player/ArmContactSurface.test.ts
git commit -m "test: cover complete serve rebound path"
```

### Task 2: Make Mouse Sensitivity Adjustable

**Files:**
- Modify: `src/types/contact.ts`
- Modify: `src/debug/DebugPanel.ts`
- Modify: `src/debug/DebugPanel.test.ts`
- Modify: `src/input/InputController.ts`
- Modify: `src/input/InputController.test.ts`
- Modify: `src/app/SceneApp.ts`

- [ ] **Step 1: Write failing parameter and input tests**

In `DebugPanel.test.ts`, require the default:

```ts
expect(DEFAULT_PARAMS.lookSensitivity).toBe(0.002);
```

In `InputController.test.ts`, add:

```ts
test('applyLook uses the supplied mouse sensitivity', () => {
  const targets = createInputTargets();
  const controller = new InputController(
    targets.element as unknown as HTMLElement,
    targets.document as unknown as Document
  );
  const slowCamera = new PerspectiveCamera();
  const fastCamera = new PerspectiveCamera();

  controller.applyLook(slowCamera, { x: 20, y: -10 }, 0.001);
  controller.applyLook(fastCamera, { x: 20, y: -10 }, 0.004);

  expect(slowCamera.rotation.y).toBeCloseTo(-0.02);
  expect(slowCamera.rotation.x).toBeCloseTo(0.01);
  expect(fastCamera.rotation.y).toBeCloseTo(-0.08);
  expect(fastCamera.rotation.x).toBeCloseTo(0.04);

  controller.dispose();
});
```

- [ ] **Step 2: Run the focused tests and verify failure**

Run: `npm test -- src/debug/DebugPanel.test.ts src/input/InputController.test.ts`

Expected: FAIL because `lookSensitivity` and the third `applyLook` argument do not exist.

- [ ] **Step 3: Add the parameter and explicit input boundary**

Add to `TunableParams`:

```ts
lookSensitivity: number;
```

Add to `DEFAULT_PARAMS`:

```ts
lookSensitivity: 0.002,
```

Add to the debug controllers:

```ts
this.gui.add(this.params, 'lookSensitivity', 0.0005, 0.005, 0.0001).name('Look sensitivity'),
```

Replace the hard-coded constant use in `InputController` with:

```ts
applyLook(
  target: Object3D,
  lookDelta: Vector2 | { x: number; y: number },
  sensitivity: number
): void {
  target.rotation.order = 'YXZ';
  target.rotation.y -= lookDelta.x * sensitivity;
  target.rotation.x = Math.min(
    MAX_PITCH,
    Math.max(MIN_PITCH, target.rotation.x - lookDelta.y * sensitivity)
  );
  target.rotation.z = 0;
}
```

Update existing `applyLook` test calls to pass `0.002`, and update `SceneApp.update`:

```ts
this.input.applyLook(this.camera, input.lookDelta, this.debugPanel.params.lookSensitivity);
```

Update the `params` fixture in `ArmContactSurface.test.ts` with `lookSensitivity: 0.002`.

- [ ] **Step 4: Run focused tests and type checking**

Run: `npm test -- src/debug/DebugPanel.test.ts src/input/InputController.test.ts src/player/ArmContactSurface.test.ts`

Expected: PASS.

Run: `npx tsc --noEmit`

Expected: exit 0.

- [ ] **Step 5: Commit adjustable sensitivity**

```bash
git add src/types/contact.ts src/debug/DebugPanel.ts src/debug/DebugPanel.test.ts src/input/InputController.ts src/input/InputController.test.ts src/app/SceneApp.ts src/player/ArmContactSurface.test.ts
git commit -m "feat: make mouse sensitivity adjustable"
```

### Task 3: Add a Readable Volleyball Court Environment

**Files:**
- Create: `src/scene/CourtEnvironment.ts`
- Create: `src/scene/CourtEnvironment.test.ts`
- Modify: `src/app/SceneApp.ts`

- [ ] **Step 1: Write a failing structural scene test**

Create `CourtEnvironment.test.ts`:

```ts
import { HemisphereLight, LineSegments, Mesh } from 'three';
import { describe, expect, test } from 'vitest';

import { createCourtEnvironment } from './CourtEnvironment';

describe('createCourtEnvironment', () => {
  test('contains named floor, boundary lines, net, and hemisphere light', () => {
    const environment = createCourtEnvironment();

    expect(environment.name).toBe('CourtEnvironment');
    expect(environment.getObjectByName('CourtFloor')).toBeInstanceOf(Mesh);
    expect(environment.getObjectByName('CourtBoundaryLines')).toBeInstanceOf(LineSegments);
    expect(environment.getObjectByName('VolleyballNet')).toBeTruthy();
    expect(environment.getObjectByName('CourtHemisphereLight')).toBeInstanceOf(HemisphereLight);
  });

  test('keeps visual geometry out of collision concerns', () => {
    const environment = createCourtEnvironment();

    expect(environment.userData.collidable).toBe(false);
    expect(environment.getObjectByName('VolleyballNet')?.userData.collidable).toBe(false);
  });
});
```

- [ ] **Step 2: Run the scene test and verify failure**

Run: `npm test -- src/scene/CourtEnvironment.test.ts`

Expected: FAIL because `CourtEnvironment.ts` does not exist.

- [ ] **Step 3: Implement the static environment factory**

Create `CourtEnvironment.ts` exporting `createCourtEnvironment(): Group`. It must:

- Create a `Group` named `CourtEnvironment` with `userData.collidable = false`.
- Move the existing 12 by 18 green `CourtFloor` and `CourtGrid` from `SceneApp` into the group at world center `z = -4`.
- Add `HemisphereLight(0x87ceeb, 0x3f6f45, 0.42)` named `CourtHemisphereLight`.
- Add white `LineSegments` named `CourtBoundaryLines`, positioned at `y = 0.018`, covering a 9 by 18 metre outer rectangle, center line at `z = -4`, and attack lines at `z = -1` and `z = -7`.
- Add a `Group` named `VolleyballNet`, `userData.collidable = false`, centered at `z = -4`. Use two dark posts at `x = +/-4.75`, a white top tape at `y = 2.43`, and a translucent white net plane spanning 9 metres wide and 1 metre high.
- Keep all materials matte or translucent and avoid emissive effects.

Representative factory boundary:

```ts
export const createCourtEnvironment = (): Group => {
  const environment = new Group();
  environment.name = 'CourtEnvironment';
  environment.userData.collidable = false;

  environment.add(
    createFloor(),
    createCourtLines(),
    createNet(),
    createHemisphereLight()
  );

  return environment;
};
```

- [ ] **Step 4: Replace inline floor and grid setup in `SceneApp`**

Remove the unused `GridHelper` and `PlaneGeometry` imports, import the factory, and add its result to the scene:

```ts
import { createCourtEnvironment } from '../scene/CourtEnvironment';

const environment = createCourtEnvironment();
this.scene.add(this.camera, ambientLight, sunLight, environment, this.ballMesh, this.ballRingMesh);
```

- [ ] **Step 5: Run scene and full unit tests**

Run: `npm test -- src/scene/CourtEnvironment.test.ts`

Expected: PASS with 2 tests.

Run: `npm test`

Expected: all test files pass.

- [ ] **Step 6: Commit the court environment**

```bash
git add src/scene/CourtEnvironment.ts src/scene/CourtEnvironment.test.ts src/app/SceneApp.ts
git commit -m "feat: add volleyball court environment"
```

### Task 4: Build and Visually Calibrate

**Files:**
- Modify if calibration requires it: `src/scene/CourtEnvironment.ts`
- Modify if calibration requires it: `src/player/ArmContactSurface.ts`
- Modify if responsive overlap requires it: `src/styles.css`

- [ ] **Step 1: Run complete automated verification**

Run: `npm test`

Expected: all test files pass.

Run: `npm run build`

Expected: TypeScript and Vite build succeed. The documented Three.js chunk-size warning may remain.

- [ ] **Step 2: Start the development server**

Run: `npm run dev -- --host 127.0.0.1`

Expected: Vite reports a local URL. Keep the server running through visual verification.

- [ ] **Step 3: Inspect desktop and mobile rendering**

Capture and inspect at least `1440x900` and `390x844`. Confirm:

- The first viewport clearly reads as a volleyball court.
- Net and boundary lines provide depth without blocking the served ball.
- Resting arms remain splayed and held arms converge around the tray.
- The tray aligns with the forearms and remains visually subordinate.
- HUD, pointer hint, reticle, and debug panel do not overlap incoherently.
- All text fits its containers.

- [ ] **Step 4: Make only evidence-driven calibration edits**

If screenshots show problems, adjust court dimensions/material opacity, arm pose constants, light intensity, or responsive CSS. Do not change collision rules, ball lifecycle, or add excluded polish features.

- [ ] **Step 5: Re-run verification after calibration**

Run: `npm test && npm run build`

Expected: all tests and build pass with only the accepted chunk-size warning.

- [ ] **Step 6: Commit calibration changes if any**

```bash
git add src/scene/CourtEnvironment.ts src/player/ArmContactSurface.ts src/styles.css
git commit -m "fix: calibrate court and first person visuals"
```
