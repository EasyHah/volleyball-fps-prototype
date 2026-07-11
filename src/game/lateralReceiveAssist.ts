const MAX_ASSIST_SPEED = 0.45;
const MIN_COURT_X = -4.6;
const MAX_COURT_X = 4.6;

export const applyLateralReceiveAssist = (
  currentX: number,
  ballX: number,
  deltaSeconds: number
): number => {
  const maximumStep = MAX_ASSIST_SPEED * deltaSeconds;
  const delta = ballX - currentX;
  const step = Math.sign(delta) * Math.min(Math.abs(delta), maximumStep);

  return Math.min(MAX_COURT_X, Math.max(MIN_COURT_X, currentX + step));
};
