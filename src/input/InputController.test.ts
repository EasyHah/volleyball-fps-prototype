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

const createKeyboardEvent = (type: 'keydown' | 'keyup', code: string): KeyboardEvent => {
  const event = new Event(type, { bubbles: true, cancelable: true }) as KeyboardEvent;

  Object.defineProperty(event, 'code', { value: code });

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

const dispatchKeyboard = (target: EventTarget, type: 'keydown' | 'keyup', code: string): KeyboardEvent => {
  const event = createKeyboardEvent(type, code);

  target.dispatchEvent(event);

  return event;
};

describe('InputController', () => {
  test('normalizes WASD movement and reports platform readiness while F is held', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );

    dispatchKeyboard(targets.document, 'keydown', 'KeyW');
    dispatchKeyboard(targets.document, 'keydown', 'KeyD');
    dispatchKeyboard(targets.document, 'keydown', 'KeyF');

    const snapshot = controller.consumeSnapshot();

    expect(snapshot.movement.length()).toBeCloseTo(1);
    expect(snapshot.movement.x).toBeGreaterThan(0);
    expect(snapshot.movement.z).toBeLessThan(0);
    expect(snapshot.platformReady).toBe(true);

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

  test('applyLook clamps camera pitch', () => {
    const targets = createInputTargets();
    const controller = new InputController(
      targets.element as unknown as HTMLElement,
      targets.document as unknown as Document
    );
    const camera = new PerspectiveCamera();

    controller.applyLook(camera, { x: 0, y: -10_000 });

    expect(camera.rotation.order).toBe('YXZ');
    expect(camera.rotation.x).toBe(1.1);

    controller.applyLook(camera, { x: 0, y: 20_000 });

    expect(camera.rotation.x).toBe(-1.1);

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
