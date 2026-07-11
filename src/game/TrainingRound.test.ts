import { describe, expect, test } from 'vitest';

import { TrainingRound } from './TrainingRound';
import { passingTrainingConfig } from './passingTrainingConfig';

const perfectAttemptFor = (target: { x: number; z: number }) => ({
  landing: target,
  landingVelocity: { x: 0, y: -1, z: 0 },
  platformContact: { x: 0, y: 0 }
});

describe('TrainingRound', () => {
  test('settles once against the active target and clears on the next serve', () => {
    const activeTarget = { x: 1.25, z: -2.5 };
    const round = new TrainingRound(passingTrainingConfig, activeTarget);

    activeTarget.x = 99;
    const firstResult = round.settle(perfectAttemptFor({ x: 1.25, z: -2.5 }));

    expect(firstResult?.grade).toBe('SS');
    expect(round.result).toBe(firstResult);
    expect(round.settle(perfectAttemptFor({ x: 1.25, z: -2.5 }))).toBeNull();

    round.startServe();
    expect(round.result).toBeNull();
  });

  test('uses a replacement target for the next settled result', () => {
    const round = new TrainingRound(passingTrainingConfig, { x: 0.75, z: -3 });
    const activeTarget = { x: 2, z: -2 };

    round.setTarget(activeTarget);
    activeTarget.x = 99;
    expect(round.settle(perfectAttemptFor({ x: 2, z: -2 }))?.grade).toBe('SS');
  });
});
