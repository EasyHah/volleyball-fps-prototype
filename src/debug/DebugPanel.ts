import GUI, { type Controller } from 'lil-gui';

import type { DebugState, TunableParams } from '../types/contact';

export const DEFAULT_PARAMS: TunableParams = {
  gravity: -9.8,
  linearDamping: 0.9995,
  lookSensitivity: 0.002,
  visualLockStrength: 0.45,
  bounceStrength: 0.85,
  assistCorrection: 0.35,
  surfacePitch: 18,
  surfaceWidth: 1.35,
  surfaceHeight: 0.52,
  serveSpeed: 8.5,
  slowMotionScale: 0.35,
  fullAssistPullStrength: 0.35,
  fullAssistMouseSensitivityScale: 0.6,
  fullAssistResidualErrorScale: 0.65,
  fullAssistManualCorrectionRange: 0.85,
  trajectoryAssistRadius: 1,
  trajectoryTriggerLeadTime: 0.25,
  // SceneApp continues to use this prediction horizon until Task 5.
  trajectoryAssistTime: 0.5,
  trajectorySampleInterval: 1 / 30
};

export const formatDebugNumber = (value: number, digits = 2): string => value.toFixed(digits);

export const formatDebugPoint = (point: DebugState['contactPoint']): string => {
  if (!point) {
    return '-';
  }

  return [
    formatDebugNumber(point.x),
    formatDebugNumber(point.y),
    formatDebugNumber(point.z)
  ].join(', ');
};

export class DebugPanel {
  readonly params: TunableParams = { ...DEFAULT_PARAMS };
  readonly hud: HTMLElement;

  private readonly gui: GUI;
  private readonly controllers: Controller[] = [];

  constructor(parent: HTMLElement) {
    this.hud = document.createElement('section');
    this.hud.className = 'hud';
    parent.append(this.hud);

    this.gui = new GUI({
      title: 'Tuning',
      width: 300
    });

    this.controllers.push(
      this.gui.add(this.params, 'lookSensitivity', 0.0005, 0.005, 0.0001).name('Look sensitivity'),
      this.gui.add(this.params, 'visualLockStrength', 0, 1, 0.01).name('Visual lock strength'),
      this.gui.add(this.params, 'bounceStrength', 0.1, 1.5, 0.01).name('Bounce'),
      this.gui.add(this.params, 'assistCorrection', 0, 1, 0.01).name('Assist'),
      this.gui.add(this.params, 'surfacePitch', -30, 45, 1).name('Plane pitch'),
      this.gui.add(this.params, 'surfaceWidth', 0.5, 2.2, 0.01).name('Plane width'),
      this.gui.add(this.params, 'surfaceHeight', 0.25, 1.1, 0.01).name('Plane height'),
      this.gui.add(this.params, 'serveSpeed', 4, 14, 0.1).name('Serve speed'),
      this.gui.add(this.params, 'slowMotionScale', 0.1, 1, 0.01).name('Slow motion scale'),
      this.gui.add(this.params, 'fullAssistPullStrength', 0, 1, 0.01).name('Full assist pull'),
      this.gui.add(this.params, 'fullAssistMouseSensitivityScale', 0.2, 1, 0.01).name('Full assist mouse'),
      this.gui.add(this.params, 'fullAssistResidualErrorScale', 0, 1.5, 0.01).name('Full assist error'),
      this.gui.add(this.params, 'fullAssistManualCorrectionRange', 0, 1.5, 0.01).name('Full assist correction'),
      this.gui.add(this.params, 'trajectoryAssistRadius', 0.25, 3, 0.05).name('Assist radius'),
      this.gui.add(this.params, 'trajectoryTriggerLeadTime', 0.10, 0.40, 0.01).name('Trigger lead'),
      this.gui.add(this.params, 'trajectorySampleInterval', 1 / 120, 1 / 10, 1 / 120).name('Sample interval'),
      this.gui.add({ reset: () => this.reset() }, 'reset').name('Reset')
    );

    this.update({
      isPlatformReady: false,
      lastHit: false,
      ballSpeed: 0,
      incidenceAngleDeg: null,
      outgoingSpeed: 0,
      contactPoint: null
    });
  }

  update(state: DebugState): void {
    const incidence = state.incidenceAngleDeg === null
      ? '-'
      : `${formatDebugNumber(state.incidenceAngleDeg, 1)} deg`;

    this.hud.innerHTML = `
      <h2>Volleyball Debug</h2>
      <p>Platform: ${state.isPlatformReady ? 'ready' : 'idle'}</p>
      <p>Last hit: ${state.lastHit ? 'yes' : 'no'}</p>
      <p>Ball speed: ${formatDebugNumber(state.ballSpeed)} m/s</p>
      <p>Incidence: ${incidence}</p>
      <p>Return speed: ${formatDebugNumber(state.outgoingSpeed)} m/s</p>
      <p>Contact: ${formatDebugPoint(state.contactPoint)}</p>
    `;
  }

  dispose(): void {
    this.hud.remove();
    this.gui.destroy();
  }

  private reset(): void {
    Object.assign(this.params, DEFAULT_PARAMS);
    this.controllers.forEach((controller) => controller.updateDisplay());
  }
}
