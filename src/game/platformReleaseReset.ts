export const shouldResetPlatformOnRelease = (
  wasPlatformReady: boolean,
  isPlatformReady: boolean
): boolean => wasPlatformReady && !isPlatformReady;
