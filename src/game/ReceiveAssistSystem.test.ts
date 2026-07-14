import { describe, expect, test } from 'vitest';

import { ReceiveAssistSystem } from './ReceiveAssistSystem';

const bounds = { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };
const activeAssist = { enabled: true, bulletTimeActive: true, captureExtent: 0 };
const preBulletAssist = { enabled: true, bulletTimeActive: false, captureExtent: 0 };

const createSystem = () => new ReceiveAssistSystem({
  activationLeadSeconds: 0.6,
  maximumMoveSpeed: 5,
  courtBounds: bounds
});

const createStartedSystem = () => {
  const system = createSystem();
  system.startBall();
  return system;
};

describe('ReceiveAssistSystem', () => {
  test('selects the closest reachable candidate and breaks ties by earlier contact', () => {
    const result = createStartedSystem().update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [
        { timeSeconds: 0.6, playerTarget: { x: -2, z: 0 } },
        { timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } },
        { timeSeconds: 0.4, playerTarget: { x: 0, z: 1 } }
      ]
    });

    expect(result).toEqual({
      phase: 'preparing',
      lockedTarget: { x: 0, z: 1 },
      movementTarget: { x: 0, z: 1 },
      isUnreachable: false,
      requestTrajectoryAssist: false,
      manualAngleLimit: 0.12
    });
  });

  test('stays idle when there are no candidates', () => {
    expect(createStartedSystem().update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: []
    })).toEqual({
      phase: 'idle',
      lockedTarget: null,
      movementTarget: null,
      isUnreachable: false,
      requestTrajectoryAssist: false,
      manualAngleLimit: 0
    });
  });

  test('stays idle before bullet time even when a reachable candidate exists', () => {
    expect(createStartedSystem().update({
      ...preBulletAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 1.2, playerTarget: { x: 1, z: 0 } }]
    })).toEqual({
      phase: 'idle',
      lockedTarget: null,
      movementTarget: null,
      isUnreachable: false,
      requestTrajectoryAssist: false,
      manualAngleLimit: 0
    });
  });

  test('enters preparing only after bullet time is active', () => {
    expect(createStartedSystem().update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 1.2, playerTarget: { x: 1, z: 0 } }]
    })).toEqual({
      phase: 'preparing',
      lockedTarget: { x: 1, z: 0 },
      movementTarget: { x: 1, z: 0 },
      isUnreachable: false,
      requestTrajectoryAssist: false,
      manualAngleLimit: 0.12
    });
  });

  test('treats platform capture extent as reachable after bullet time starts', () => {
    expect(createStartedSystem().update({
      ...activeAssist,
      captureExtent: 0.25,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2.7, z: 0 } }]
    })).toMatchObject({
      phase: 'preparing',
      isUnreachable: false
    });
  });

  test('does not expose a pre-bullet movement target through a temporary prediction gap', () => {
    const system = createStartedSystem();
    system.update({
      ...preBulletAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.7, playerTarget: { x: 1, z: 0 } }]
    });

    expect(system.update({
      ...preBulletAssist,
      player: { x: 0, z: 0 },
      candidates: [],
      deltaSeconds: 0.11
    })).toMatchObject({ phase: 'idle', lockedTarget: null, movementTarget: null });
  });

  test('keeps an out-of-court target unreachable and moves only to the court boundary', () => {
    const result = createStartedSystem().update({
      ...activeAssist,
      player: { x: 3.5, z: 0 },
      candidates: [{ timeSeconds: 0.6, playerTarget: { x: 8, z: 0 } }]
    });

    expect(result.lockedTarget).toEqual({ x: 8, z: 0 });
    expect(result.movementTarget).toEqual({ x: 4, z: 0 });
    expect(result.isUnreachable).toBe(true);
  });

  test('uses the nearest desired target and limits movement when every candidate is unreachable', () => {
    const result = createStartedSystem().update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [
        { timeSeconds: 0.2, playerTarget: { x: 3, z: 0 } },
        { timeSeconds: 0.4, playerTarget: { x: 4, z: 0 } }
      ]
    });

    expect(result).toEqual({
      phase: 'preparing',
      lockedTarget: { x: 3, z: 0 },
      movementTarget: { x: 1, z: 0 },
      isUnreachable: true,
      requestTrajectoryAssist: false,
      manualAngleLimit: 0.12
    });
  });

  test('prefers a reachable candidate over a closer unreachable candidate', () => {
    expect(createStartedSystem().update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [
        { timeSeconds: 0.1, playerTarget: { x: 0.75, z: 0 } },
        { timeSeconds: 0.6, playerTarget: { x: 2, z: 0 } }
      ]
    })).toMatchObject({
      lockedTarget: { x: 2, z: 0 },
      isUnreachable: false
    });
  });

  test('retains a locked target when a later update offers a closer candidate', () => {
    const system = createStartedSystem();
    system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2, z: 0 } }]
    });

    expect(system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.2, playerTarget: { x: 0.1, z: 0 } }]
    }).lockedTarget).toEqual({ x: 2, z: 0 });
  });

  test('keeps the initial unreachable movement endpoint after the player advances', () => {
    const system = createStartedSystem();
    const locked = system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.2, playerTarget: { x: 3, z: 0 } }]
    });

    expect(system.update({
      ...activeAssist,
      player: { x: 0.8, z: 0 },
      candidates: [{ timeSeconds: 0.1, playerTarget: { x: 3, z: 0 } }]
    }).movementTarget).toEqual(locked.movementTarget);
  });

  test('reset clears a lock and disables output', () => {
    const system = createStartedSystem();
    system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    });
    system.reset();

    expect(system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: []
    }).phase).toBe('idle');
  });

  test('disabling clears an existing lock', () => {
    const system = createStartedSystem();
    system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    });

    expect(system.update({
      enabled: false,
      bulletTimeActive: true,
      captureExtent: 0,
      player: { x: 0, z: 0 },
      candidates: []
    })).toMatchObject({ phase: 'idle', lockedTarget: null });
  });

  test.each([
    { ...activeAssist, player: { x: Number.NaN, z: 0 }, candidates: [] },
    { ...activeAssist, player: { x: 0, z: 0 }, candidates: [{ timeSeconds: Infinity, playerTarget: { x: 0, z: 0 } }] },
    { ...activeAssist, captureExtent: Number.NaN, player: { x: 0, z: 0 }, candidates: [] }
  ])('returns a safe idle result for invalid player or candidate input', (input) => {
    expect(createStartedSystem().update(input)).toMatchObject({
      phase: 'idle',
      movementTarget: null,
      lockedTarget: null
    });
  });

  test('returns a safe idle result for invalid configuration', () => {
    const system = new ReceiveAssistSystem({
      activationLeadSeconds: Number.NaN,
      maximumMoveSpeed: 5,
      courtBounds: bounds
    });
    system.startBall();

    expect(system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    })).toMatchObject({ phase: 'idle', movementTarget: null, lockedTarget: null });
  });

  test('locks exactly on the activation boundary and treats exact range as reachable', () => {
    expect(createStartedSystem().update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.6, playerTarget: { x: 3, z: 0 } }]
    })).toMatchObject({
      phase: 'preparing',
      lockedTarget: { x: 3, z: 0 },
      isUnreachable: false
    });
  });

  test('keeps a lock when the next prediction temporarily has no candidates', () => {
    const system = createStartedSystem();
    system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    });

    expect(system.update({ ...activeAssist, player: { x: 0, z: 0 }, candidates: [] }))
      .toMatchObject({ phase: 'preparing', lockedTarget: { x: 1, z: 0 } });
  });

  test('does not relock the outgoing ball after the receive ends, but a new ball can lock', () => {
    const system = createStartedSystem();
    const update = {
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    };
    expect(system.update(update).phase).toBe('preparing');

    system.endBall();
    expect(system.update(update)).toMatchObject({ phase: 'idle', lockedTarget: null });

    system.startBall();
    expect(system.update(update).phase).toBe('preparing');
  });

  test('invalid input clears an existing lock for the active ball', () => {
    const system = createStartedSystem();
    system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    });

    expect(system.update({
      ...activeAssist,
      player: { x: Number.NaN, z: 0 },
      candidates: []
    })).toMatchObject({ phase: 'idle', lockedTarget: null });
    expect(system.update({
      ...activeAssist,
      player: { x: 0, z: 0 },
      candidates: []
    }).phase).toBe('idle');
  });
});
