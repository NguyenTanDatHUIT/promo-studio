import type { LicenseHooksInfo } from '../../shared/ipc-contract';

export function getLicenseHooksInfo(appVersion = '0.1.0'): LicenseHooksInfo {
  const key = process.env.PROMO_STUDIO_LICENSE_KEY?.trim();
  const masked =
    key && key.length >= 8 ? `${key.slice(0, 4)}****${key.slice(-4)}` : undefined;

  return {
    appVersion,
    licenseState: masked ? 'active' : 'placeholder_ready',
    updateChannel: 'external_installer',
    updateCheckSupported: false,
    supportUrl: process.env.PROMO_STUDIO_SUPPORT_URL?.trim() || 'https://promostudio.local/support',
    releaseNotesUrl:
      process.env.PROMO_STUDIO_RELEASE_URL?.trim() || 'https://promostudio.local/releases',
    ...(masked ? { licenseKeyMask: masked } : {}),
  };
}
