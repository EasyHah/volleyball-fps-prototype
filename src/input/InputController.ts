import { Object3D, Vector2, Vector3 } from 'three';

export interface InputSnapshot {
  movement: Vector3;
  lookDelta: Vector2;
  wheelDelta: number;
  platformReady: boolean;
  servePressed: boolean;
  stopServePressed: boolean;
  adjustTargetPressed: boolean;
  pointerLocked: boolean;
  pointerLockExited: boolean;
}

const MIN_PITCH = -1.1;
const MAX_PITCH = 1.1;

export class InputController {
  private readonly pressedKeys = new Set<string>();
  private readonly lookDelta = new Vector2();
  private wheelDelta = 0;
  private serveQueued = false;
  private stopServeQueued = false;
  private adjustTargetQueued = false;
  private pointerLocked = false;
  private pointerLockExited = false;
  private pointerLockEnabled = true;
  private gameplayInputEnabled = true;
  private leftMouseDown = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly ownerDocument: Document = document
  ) {
    this.pointerLocked = this.ownerDocument.pointerLockElement === this.element;
    this.element.addEventListener('click', this.handleClick);
    this.element.addEventListener('mousedown', this.handleMouseDown);
    this.element.addEventListener('mouseup', this.handleMouseUp);
    this.ownerDocument.addEventListener('keydown', this.handleKeyDown);
    this.ownerDocument.addEventListener('keyup', this.handleKeyUp);
    this.ownerDocument.addEventListener('mousemove', this.handleMouseMove);
    this.ownerDocument.addEventListener('wheel', this.handleWheel);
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

    // Arms come together only while the left mouse button is held AND the
    // pointer is locked — the pre-lock click is reserved for locking, so it
    // doesn't accidentally raise the arms.
    const snapshot: InputSnapshot = {
      movement,
      lookDelta: this.lookDelta.clone(),
      wheelDelta: this.wheelDelta,
      platformReady: this.leftMouseDown && this.pointerLocked,
      servePressed: this.serveQueued,
      stopServePressed: this.stopServeQueued,
      adjustTargetPressed: this.adjustTargetQueued,
      pointerLocked: this.pointerLocked,
      pointerLockExited: this.pointerLockExited
    };

    this.lookDelta.set(0, 0);
    this.wheelDelta = 0;
    this.serveQueued = false;
    this.stopServeQueued = false;
    this.adjustTargetQueued = false;
    this.pointerLockExited = false;

    return snapshot;
  }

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

  setPointerLockEnabled(enabled: boolean): void {
    this.pointerLockEnabled = enabled;
  }

  setGameplayInputEnabled(enabled: boolean): void {
    this.gameplayInputEnabled = enabled;
    if (!enabled) {
      this.pressedKeys.clear();
      this.lookDelta.set(0, 0);
      this.wheelDelta = 0;
      this.serveQueued = false;
      this.stopServeQueued = false;
      this.adjustTargetQueued = false;
      this.leftMouseDown = false;
    }
  }

  dispose(): void {
    this.element.removeEventListener('click', this.handleClick);
    this.element.removeEventListener('mousedown', this.handleMouseDown);
    this.element.removeEventListener('mouseup', this.handleMouseUp);
    this.ownerDocument.removeEventListener('keydown', this.handleKeyDown);
    this.ownerDocument.removeEventListener('keyup', this.handleKeyUp);
    this.ownerDocument.removeEventListener('mousemove', this.handleMouseMove);
    this.ownerDocument.removeEventListener('wheel', this.handleWheel);
    this.ownerDocument.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.pressedKeys.clear();
    this.wheelDelta = 0;
    this.leftMouseDown = false;
  }

  private keyAxis(positiveCode: string, negativeCode: string): number {
    return Number(this.pressedKeys.has(positiveCode)) - Number(this.pressedKeys.has(negativeCode));
  }

  private readonly handleClick = (): void => {
    if (this.pointerLockEnabled && this.ownerDocument.pointerLockElement !== this.element) {
      void this.element.requestPointerLock()?.catch(() => {
        this.pointerLocked = false;
      });
    }
  };

  private readonly handleMouseDown = (event: MouseEvent): void => {
    if (this.gameplayInputEnabled && event.button === 0) {
      this.leftMouseDown = true;
    }
  };

  private readonly handleMouseUp = (event: MouseEvent): void => {
    if (this.gameplayInputEnabled && event.button === 0) {
      this.leftMouseDown = false;
    }
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.gameplayInputEnabled) {
      return;
    }

    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) {
        this.serveQueued = true;
      }
      return;
    }

    if (event.code === 'Escape') {
      this.stopServeQueued = true;
      return;
    }

    if (event.code === 'KeyT' && !event.repeat) {
      this.adjustTargetQueued = true;
      return;
    }

    this.pressedKeys.add(event.code);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!this.gameplayInputEnabled) {
      return;
    }

    this.pressedKeys.delete(event.code);
  };

  private readonly handleMouseMove = (event: MouseEvent): void => {
    if (!this.gameplayInputEnabled || !this.pointerLocked) {
      return;
    }

    this.lookDelta.x += event.movementX;
    this.lookDelta.y += event.movementY;
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    if (!this.gameplayInputEnabled || !this.pointerLocked) {
      return;
    }

    event.preventDefault();
    this.wheelDelta += event.deltaY;
  };

  private readonly handlePointerLockChange = (): void => {
    const wasPointerLocked = this.pointerLocked;
    this.pointerLocked = this.ownerDocument.pointerLockElement === this.element;
    this.pointerLockExited ||= wasPointerLocked && !this.pointerLocked;
    if (!this.pointerLocked) {
      this.leftMouseDown = false;
    }
  };
}
