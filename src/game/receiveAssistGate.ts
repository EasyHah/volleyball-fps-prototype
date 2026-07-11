import type { ReceiveMode } from './ReceiveModeController';

export const isReceiveAssistActive = (
  receiveMode: ReceiveMode,
  platformHeld: boolean,
  armsReady: boolean
): boolean => receiveMode === 'receive' && platformHeld && armsReady;
