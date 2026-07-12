import { PerspectiveCamera } from 'three';
import { describe, expect, test } from 'vitest';

import { InputController } from './InputController';

interface FakeDocument extends EventTarget {
  pointerLockElement: Element | null;
}

interface FakeElement extends EventTarget {
  requestPointerLock: () => Promise<void> | void;
}

const createInputTargets = (): { document: FakeDocument; element: FakeElement } => {
  const fakeDocument = new EventTarget() as FakeDocument;
  const fakeElement = new EventTarget() as FakeElement;

  fakeDocument.pointerLockElement = null;
  fakeElement.requestPointerLock = () => {
    fakeDocument.pointerLockElement = fakeElement as unknown as Element;
    fakeDocument.dispatchEvent(new Event('pointerlockchange'));
  };

  return { document: fakeDocument, element: fakeElement };
};

const createKeyboardEvent = (type: 'keydown' | 'keyup', code: string, repeat = false): KeyboardEvent => {
  const event = new Event(type, { bubbles: true, cancelable: true }) as KeyboardEvent;

  Object.defineProperties(event, {
    code: { value: code },
    repeat: { value: repeat }
  });

  return event;
};

const createMouseMoveEvent = (movementX: number, movementY: number): MouseEvent => {
  const event = new Event('mousemove') as MouseEvent;

  Object.defineProperties(event, {
    movementX: { value: movementX },
    movementY: { value: movementY }
  });

  return event;
};

const createMouseButtonEvent = (type: 'mousedown' | 'mouseup', button: number): MouseEvent => {
  const event = new Event(type) as MouseEvent;

  Object.defineProperty(event, 'button', { value: button });

  return event;
};

const createWheelEvent = (deltaY: number): WheelEvent => {
  const event = new Event('wheel', { cancelable: true }) as WheelEvent;

  Object.defineProperty(event, 'deltaY', { value: deltaY });

  return event;
};

const dispatchKeyboard = (target: EventTarget, type: 'keydown' | 'keyup', code: string, repeat = false): KeyboardEvent => {
  const event = createKeyboardEvent(type, code, repeat);

  target.dispatchEvent(event);

  return event;
};

describe('InputController', () => {
  test('normalizes WASD movement and reports readiness while left mouse is held and pointer locked', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    dispatchKeyboard(targets.document, 'keydown', 'KeyW');
    dispatchKeyboard(targets.document, 'keydown', 'KeyD');
    targets.element.dispatchEvent(createMouseButtonEvent('mousedown', 0));

    // Movement reports, but arms stay down before the pointer is locked.
    let snapshot = controller.consumeSnapshot();
    expect(snapshot.movement.length()).toBeCloseTo(1);
    expect(snapshot.movement.x).toBeGreaterThan(0);
    expect(snapshot.movement.z).toBeLessThan(0);
    expect(snapshot.platformReady).toBe(false);

    // Once locked, holding the left button brings the arms together.
    targets.element.requestPointerLock();
    snapshot = controller.consumeSnapshot();
    expect(snapshot.platformReady).toBe(true);

    // Releasing drops them again.
    targets.element.dispatchEvent(createMouseButtonEvent('mouseup', 0));
    expect(controller.consumeSnapshot().platformReady).toBe(false);

    controller.dispose();
  });

  test('queues Space as a one-shot serve press and prevents default browser behavior', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    const event = dispatchKeyboard(targets.document, 'keydown', 'Space');

    expect(event.defaultPrevented).toBe(true);
    expect(controller.consumeSnapshot().servePressed).toBe(true);
    expect(controller.consumeSnapshot().servePressed).toBe(false);

    controller.dispose();
  });

  test('ignores repeated Space keydown events until the player presses again', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    dispatchKeyboard(targets.document, 'keydown', 'Space', true);

    expect(controller.consumeSnapshot().servePressed).toBe(false);
    controller.dispose();
  });

  test('queues Escape as a one-shot stop request without preventing default', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    const event = dispatchKeyboard(targets.document, 'keydown', 'Escape');

    expect(event.defaultPrevented).toBe(false);
    expect(controller.consumeSnapshot().stopServePressed).toBe(true);
    expect(controller.consumeSnapshot().stopServePressed).toBe(false);
    controller.dispose();
  });

  test('queues T as a one-shot target adjustment request while pointer locked', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    targets.element.requestPointerLock();
    dispatchKeyboard(targets.document, 'keydown', 'KeyT');

    expect(controller.consumeSnapshot().adjustTargetPressed).toBe(true);
    expect(controller.consumeSnapshot().adjustTargetPressed).toBe(false);
    controller.dispose();
  });

  test('accumulates mouse look only while pointer locked', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    targets.document.dispatchEvent(createMouseMoveEvent(12, -8));
    expect(controller.consumeSnapshot().lookDelta.length()).toBe(0);

    targets.element.requestPointerLock();
    targets.document.dispatchEvent(createMouseMoveEvent(12, -8));

    const snapshot = controller.consumeSnapshot();

    expect(snapshot.pointerLocked).toBe(true);
    expect(snapshot.lookDelta.x).toBe(12);
    expect(snapshot.lookDelta.y).toBe(-8);

    controller.dispose();
  });

  test('accumulates wheel input only while pointer locked and consumes it once', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    targets.document.dispatchEvent(createWheelEvent(30));
    expect(controller.consumeSnapshot().wheelDelta).toBe(0);

    targets.element.requestPointerLock();
    targets.document.dispatchEvent(createWheelEvent(30));
    targets.document.dispatchEvent(createWheelEvent(-10));

    expect(controller.consumeSnapshot().wheelDelta).toBe(20);
    expect(controller.consumeSnapshot().wheelDelta).toBe(0);
    controller.dispose();
  });

  test('clears a held mouse button when pointer lock is lost', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    targets.element.requestPointerLock();
    targets.element.dispatchEvent(createMouseButtonEvent('mousedown', 0));
    expect(controller.consumeSnapshot().platformReady).toBe(true);

    targets.document.pointerLockElement = null;
    targets.document.dispatchEvent(new Event('pointerlockchange'));
    targets.element.requestPointerLock();

    expect(controller.consumeSnapshot().platformReady).toBe(false);

    controller.dispose();
  });

  test('reports a pointer lock exit once after a true-to-false transition', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    targets.element.requestPointerLock();
    expect(controller.consumeSnapshot().pointerLockExited).toBe(false);

    targets.document.pointerLockElement = null;
    targets.document.dispatchEvent(new Event('pointerlockchange'));

    expect(controller.consumeSnapshot().pointerLockExited).toBe(true);
    expect(controller.consumeSnapshot().pointerLockExited).toBe(false);

    controller.dispose();
  });

  test('applyLook clamps camera pitch', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );
    const camera = new PerspectiveCamera();

    controller.applyLook(camera, { x: 0, y: -10_000 }, 0.002);

    expect(camera.rotation.order).toBe('YXZ');
    expect(camera.rotation.x).toBe(1.1);

    controller.applyLook(camera, { x: 0, y: 20_000 }, 0.002);

    expect(camera.rotation.x).toBe(-1.1);

    controller.dispose();
  });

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

  test('ignores pointer lock request failures from unsupported browser contexts', async () => {
    const targets = createInputTargets();
    let requested = false;
    targets.element.requestPointerLock = () => {
      requested = true;
      return Promise.reject(new Error('pointer lock unavailable'));
    };
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    expect(() => targets.element.dispatchEvent(new Event('click'))).not.toThrow();
    await Promise.resolve();

    expect(requested).toBe(true);

    controller.dispose();
  });
});
