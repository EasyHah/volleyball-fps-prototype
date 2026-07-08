# Volleyball FPS Prototype Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an independent Vite + TypeScript + Three.js prototype where a first-person player can serve a volleyball, raise a simplified forearm platform, and tune collision/return behavior.

**Architecture:** Rendering, input, ball physics, contact-surface generation, collision resolution, and debug UI are separate. Ball physics depends only on a `ContactSurface` contract, so the simple arm plane can later be replaced by a skeleton-driven provider.

**Tech Stack:** Vite, TypeScript, Three.js, Vitest, lil-gui.

---

## Shared Defaults

```ts
export const DEFAULT_PARAMS = {
  gravity: -9.8,
  linearDamping: 0.995,
  bounceStrength: 0.85,
  assistCorrection: 0.35,
  liftBias: 1.6,
  surfacePitch: 18,
  surfaceWidth: 1.35,
  surfaceHeight: 0.52,
  serveSpeed: 8.5
};
```

World axes: `+Y` up, `-Z` player forward, `+X` player right.

---

### Task 1: Project Scaffold

**Files:** create `package.json`, `index.html`, `tsconfig.json`, `vite.config.ts`, `src/main.ts`, `src/styles.css`.

- [ ] Create `package.json` with scripts `dev`, `build`, `test`, `test:watch`; dependencies `three`, `lil-gui`; dev dependencies `@types/three`, `typescript`, `vite`, `vitest`.
- [ ] Create `index.html` loading `/src/main.ts`.
- [ ] Create strict `tsconfig.json` with DOM libs, Bundler module resolution, `noEmit`, `strict`, `noUnusedLocals`, `noUnusedParameters`.
- [ ] Create `vite.config.ts` using `import { defineConfig } from 'vitest/config';`, server host `127.0.0.1`, port `5173`, test environment `node`, globals true.
- [ ] Create temporary `src/main.ts` that imports `./styles.css`, checks `#app`, and renders a centered “Volleyball FPS Prototype / Scene scaffold ready.” loading screen.
- [ ] Create `src/styles.css` with full-screen `html/body/#app`, `.loading-screen`, `.game-shell`, `.game-canvas`, `.hud`, `.reticle`, `.pointer-hint`.
- [ ] Run `npm install`; expect `package-lock.json`.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `chore: scaffold volleyball fps prototype`.

---

### Task 2: Contact Types and Vector Helpers

**Files:** create `src/types/contact.ts`, `src/math/vector.ts`.

- [ ] Create `src/types/contact.ts` exporting `ContactSurface`, `CollisionParams`, `CollisionInput`, `CollisionResult`, `DebugState`, `TunableParams`, `ContactSurfaceProvider`. These use `THREE.Vector3` and include fields from the design: `active`, `origin`, `normal`, `right`, `up`, `width`, `height`, `bounceStrength`, `assistCorrection`, `liftBias`, `gravity`, `linearDamping`, `surfacePitch`, `surfaceWidth`, `surfaceHeight`, `serveSpeed`.
- [ ] Create `src/math/vector.ts` exporting `WORLD_UP`, `PLAYER_FORWARD`, `clamp01`, `safeNormalize`, `reflectVector`, `angleBetweenDeg`, `lerpVector`.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: add contact surface types`.

---

### Task 3: Collision Resolver With Tests

**Files:** create `src/physics/CollisionResolver.ts`, `src/physics/CollisionResolver.test.ts`.

- [ ] Write Vitest tests for `resolveBallSurfaceCollision`: hit when segment crosses active surface inside bounds; miss outside rectangle; miss inactive surface; `assistCorrection: 1` steers outgoing velocity exactly to target.
- [ ] Run `npm run test -- CollisionResolver`; expect FAIL before implementation.
- [ ] Implement `resolveBallSurfaceCollision(input: CollisionInput): CollisionResult` using segment-plane crossing with ball radius, bounds projection onto normalized `right/up`, reflection, `liftBias`, `lerp` toward `assistedTargetVelocity`, incidence angle, and penetration correction along normal.
- [ ] Run `npm run test -- CollisionResolver`; expect PASS.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: resolve ball contact surface collisions`.

---

### Task 4: Ball Physics With Tests

**Files:** create `src/physics/BallPhysics.ts`, `src/physics/BallPhysics.test.ts`.

- [ ] Write Vitest tests: `integrate` stores `previousPosition` before moving; `serve(speed)` starts from front (`z < -5`) and sends ball toward player (`velocity.z > 0`, `velocity.y > 0`); collision cooldown counts down to zero.
- [ ] Run `npm run test -- BallPhysics`; expect FAIL before implementation.
- [ ] Implement `BallPhysics` with `radius = 0.12`, `position`, `previousPosition`, `velocity`, `speed`, `isCoolingDown`, `reset`, `serve`, `integrate`, `applyCollision`, `startCollisionCooldown`.
- [ ] Run `npm run test -- BallPhysics`; expect PASS.
- [ ] Run `npm run test`; expect PASS.
- [ ] Commit: `feat: add volleyball ball physics`.

---

### Task 5: Input Controller

**Files:** create `src/input/InputController.ts`.

- [ ] Implement `InputSnapshot` with `movement`, `lookDelta`, `platformReady`, `servePressed`, `pointerLocked`.
- [ ] Implement `InputController` with keyboard listeners, pointer lock click, mouse look only when locked, `consumeSnapshot`, `applyLook` clamping pitch to `[-1.1, 1.1]`; WASD maps to normalized X/Z movement, F means platform ready, Space queues serve and prevents default.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: add first person input controller`.

---

### Task 6: Arm Contact Surface

**Files:** create `src/player/ArmContactSurface.ts`.

- [ ] Implement `ArmContactSurface implements ContactSurfaceProvider` with `group`, `surfaceMesh`, two cylinder forearms, a normal helper, `localSurface`, and `worldSurface`.
- [ ] `update(platformReady: boolean, params: TunableParams, anchor: Object3D)` computes local surface origin, normal from `surfacePitch`, right/up axes, width/height, transforms local surface through `anchor.matrixWorld` into world surface, then updates visuals.
- [ ] `getSurface()` returns a clone of the world-space surface, not the local camera-space surface.
- [ ] `flashHit()` briefly increases surface opacity, then restores based on active state.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: add arm contact surface provider`.

---

### Task 7: Debug Panel

**Files:** create `src/debug/DebugPanel.ts`.

- [ ] Export `DEFAULT_PARAMS` matching shared defaults.
- [ ] Implement `DebugPanel` with `readonly params`, `lil-gui` sliders for bounce, assist, lift, plane pitch, plane width, plane height, serve speed, and reset action.
- [ ] Create `.hud` element under parent and `update(state: DebugState)` with controls and state text: platform, last hit, ball speed, incidence, out speed, contact.
- [ ] Implement `dispose()` and reset controller displays.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: add tuning debug panel`.

---

### Task 8: Three.js Scene App

**Files:** create `src/app/SceneApp.ts`, modify `src/main.ts`.

- [ ] Implement `SceneApp` with shell/canvas/reticle/hint, scene, perspective camera, WebGL renderer, clock, `InputController`, `ArmContactSurface`, `BallPhysics`, ball mesh, `DebugPanel`, last-hit debug state.
- [ ] Scene setup includes blue sky background, camera at `(0, 1.55, 0.25)` with `YXZ`, ambient and directional light, green floor, grid, ball mesh, arms attached to camera, camera attached to scene.
- [ ] Game loop consumes input, applies look, moves player within constraints, serves on Space/fall/far, updates arms with camera anchor, integrates ball, resolves collision unless cooldown, updates mesh, HUD, renderer.
- [ ] Collision uses `resolveBallSurfaceCollision` with `arms.getSurface()` and assisted target velocity based on camera forward with slight upward component.
- [ ] Replace `src/main.ts` to instantiate `SceneApp`, start it, and dispose on `beforeunload`.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: assemble playable threejs prototype`.

---

### Task 9: Visual Polish and Usability Pass

**Files:** modify `src/app/SceneApp.ts`, `src/styles.css`.

- [ ] Add a wireframe ball ring mesh slightly larger than ball, add it to scene, copy position and rotate each tick.
- [ ] Replace `.hud` width with `width: min(320px, calc(100vw - 32px));` and add `box-sizing: border-box;`.
- [ ] Run `npm run build`; expect PASS.
- [ ] Commit: `feat: improve prototype feedback visuals`.

---

### Task 10: Verification

**Files:** no code changes expected.

- [ ] Run `npm run test`; expect PASS.
- [ ] Run `npm run build`; expect PASS and `dist/` generated.
- [ ] Start dev server with `npm run dev`; expect localhost URL.
- [ ] Manually verify scene renders with ground, grid, ball, arms; pointer lock works; mouse/WASD work; Space serves; F raises platform; ball crossing platform flashes plane and rebounds; GUI sliders visibly change behavior.
- [ ] If verification required code fixes, commit: `fix: stabilize prototype verification`; otherwise do not create empty commit.

---

## Self-Review

This plan covers the approved spec: independent Vite/TypeScript/Three.js project, first-person scene, simplified arms, single contact plane provider, ball physics, segment-plane collision, debug panel, automated tests, and manual verification. No placeholder tasks remain.
