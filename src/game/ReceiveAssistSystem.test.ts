import { describe, expect, test } from 'vitest';

import { ReceiveAssistSystem } from './ReceiveAssistSystem';

const bounds = { minX: -4, maxX: 4, minZ: -3, maxZ: 3 };

const createSystem = () => new ReceiveAssistSystem({
  activationLeadSeconds: 0.6,
  maximumMoveSpeed: 5,
  courtBounds: bounds
});

describe('ReceiveAssistSystem', () => {
  test('selects the closest reachable candidate and breaks ties by earlier contact', () => {
    const result = createSystem().update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [
        { timeSeconds: 0.6, playerTarget: { x: -2, z: 0 } },
        { timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } },
        { timeSeconds: 0.4, playerTarget: { x: 1, z: 0 } }
      ]
    });

    expect(result).toEqual({
      phase: 'preparing',
      lockedTarget: { x: 1, z: 0 },
      movementTarget: { x: 1, z: 0 },
      isUnreachable: false,
      requestTrajectoryAssist: true,
      manualAngleLimit: 0.12
    });
  });

  test('stays idle when there are no candidates', () => {
    expect(createSystem().update({
      enabled: true,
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

  test('reports eligible without locking when the selected contact is after the activation lead', () => {
    expect(createSystem().update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.61, playerTarget: { x: 1, z: 0 } }]
    })).toEqual({
      phase: 'eligible',
      lockedTarget: null,
      movementTarget: null,
      isUnreachable: false,
      requestTrajectoryAssist: false,
      manualAngleLimit: 0
    });
  });

  test('clamps a target to court bounds before selecting it', () => {
    const result = createSystem().update({
      enabled: true,
      player: { x: 3.5, z: 0 },
      candidates: [{ timeSeconds: 0.6, playerTarget: { x: 8, z: 0 } }]
    });

    expect(result.lockedTarget).toEqual({ x: 4, z: 0 });
    expect(result.movementTarget).toEqual({ x: 4, z: 0 });
    expect(result.isUnreachable).toBe(false);
  });

  test('uses the nearest desired target and limits movement when every candidate is unreachable', () => {
    const result = createSystem().update({
      enabled: true,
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
      requestTrajectoryAssist: true,
      manualAngleLimit: 0.12
    });
  });

  test('retains a locked target when a later update offers a closer candidate', () => {
    const system = createSystem();
    system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 2, z: 0 } }]
    });

    expect(system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.2, playerTarget: { x: 0.1, z: 0 } }]
    }).lockedTarget).toEqual({ x: 2, z: 0 });
  });

  test('keeps the initial unreachable movement endpoint after the player advances', () => {
    const system = createSystem();
    const locked = system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.2, playerTarget: { x: 3, z: 0 } }]
    });

    expect(system.update({
      enabled: true,
      player: { x: 0.8, z: 0 },
      candidates: [{ timeSeconds: 0.1, playerTarget: { x: 3, z: 0 } }]
    }).movementTarget).toEqual(locked.movementTarget);
  });

  test('reset clears a lock and disables output', () => {
    const system = createSystem();
    system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    });
    system.reset();

    expect(system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: []
    }).phase).toBe('idle');
  });

  test('disabling clears an existing lock', () => {
    const system = createSystem();
    system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    });

    expect(system.update({
      enabled: false,
      player: { x: 0, z: 0 },
      candidates: []
    })).toMatchObject({ phase: 'idle', lockedTarget: null });
  });

  test.each([
    { enabled: true, player: { x: Number.NaN, z: 0 }, candidates: [] },
    { enabled: true, player: { x: 0, z: 0 }, candidates: [{ timeSeconds: Infinity, playerTarget: { x: 0, z: 0 } }] }
  ])('returns a safe idle result for invalid player or candidate input', (input) => {
    expect(createSystem().update(input)).toMatchObject({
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

    expect(system.update({
      enabled: true,
      player: { x: 0, z: 0 },
      candidates: [{ timeSeconds: 0.5, playerTarget: { x: 1, z: 0 } }]
    })).toMatchObject({ phase: 'idle', movementTarget: null, lockedTarget: null });
  });
});
