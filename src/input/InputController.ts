import { Object3D, Vector2, Vector3 } from 'three';

export interface InputSnapshot {
  movement: Vector3;
  lookDelta: Vector2;
  platformReady: boolean;
  servePressed: boolean;
  pointerLocked: boolean;
}

const LOOK_SENSITIVITY = 0.002;
const MIN_PITCH = -1.1;
const MAX_PITCH = 1.1;

export class InputController {
  private readonly pressedKeys = new Set<string>();
  private readonly lookDelta = new Vector2();
  private serveQueued = false;
  private pointerLocked = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly ownerDocument: Document = document
  ) {
    this.pointerLocked = this.ownerDocument.pointerLockElement === this.element;
    this.element.addEventListener('click', this.handleClick);
    this.ownerDocument.addEventListener('keydown', this.handleKeyDown);
    this.ownerDocument.addEventListener('keyup', this.handleKeyUp);
    this.ownerDocument.addEventListener('mousemove', this.handleMouseMove);
    this.ownerDocument.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  consumeSnapshot(): InputSnapshot {
    const movement = new Vector3(
      this.keyAxis('KeyD', 'KeyA'),
      0,
      this.keyAxis('KeyS', 'KeyW')
    );

    if (movement.lengthSq() > 1) {
      movement.normalize();
    }

    const snapshot: InputSnapshot = {
      movement,
      lookDelta: this.lookDelta.clone(),
      platformReady: this.pressedKeys.has('KeyF'),
      servePressed: this.serveQueued,
      pointerLocked: this.pointerLocked
    };

    this.lookDelta.set(0, 0);
    this.serveQueued = false;

    return snapshot;
  }

  applyLook(target: Object3D, lookDelta: Vector2 | { x: number; y: number }): void {
    target.rotation.order = 'YXZ';
    target.rotation.y -= lookDelta.x * LOOK_SENSITIVITY;
    target.rotation.x = Math.min(
      MAX_PITCH,
      Math.max(MIN_PITCH, target.rotation.x - lookDelta.y * LOOK_SENSITIVITY)
    );
    target.rotation.z = 0;
  }

  dispose(): void {
    this.element.removeEventListener('click', this.handleClick);
    this.ownerDocument.removeEventListener('keydown', this.handleKeyDown);
    this.ownerDocument.removeEventListener('keyup', this.handleKeyUp);
    this.ownerDocument.removeEventListener('mousemove', this.handleMouseMove);
    this.ownerDocument.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.pressedKeys.clear();
  }

  private keyAxis(positiveCode: string, negativeCode: string): number {
    return Number(this.pressedKeys.has(positiveCode)) - Number(this.pressedKeys.has(negativeCode));
  }

  private readonly handleClick = (): void => {
    if (this.ownerDocument.pointerLockElement !== this.element) {
      void this.element.requestPointerLock()?.catch(() => {
        this.pointerLocked = false;
      });
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      event.preventDefault();
      this.serveQueued = true;
      return;
    }

    this.pressedKeys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.pointerLocked) {
      return;
    }

    this.lookDelta.x += event.movementX;
    this.lookDelta.y += event.movementY;
  };

  private readonly handlePointerLockChange = (): void => {
    this.pointerLocked = this.ownerDocument.pointerLockElement === this.element;
  };
}
