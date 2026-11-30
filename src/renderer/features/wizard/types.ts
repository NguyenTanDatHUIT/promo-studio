import type { IngestedSourceSummary } from '@shared/ipc-contract';
import type { AspectRatio, AssetRef, BrandKit, Lang } from '@shared/schemas/common';
import type { ProjectInput } from '@shared/schemas/input-brief';
import type { VideoThemeId } from '../../i18n/keys';

export type WizardDuration = 15 | 30 | 60 | 90;

export interface WizardDraft {
  projectId: string | null;
  name: string;
  purpose: ProjectInput['purpose'];
  scriptLanguage: Lang;
  audience: string;
  briefText: string;
  briefSavedText: string;
  sources: IngestedSourceSummary[];
  assets: AssetRef[];
  brand: BrandKit;
  brandWarnings: string[];
  brandAdjusted: boolean;
  formats: AspectRatio[];
  durationSec: WizardDuration;
  tone: ProjectInput['tone'];
  themeId: VideoThemeId;
  offer: ProjectInput['offer'];
  stripPii: boolean;
}

export function createInitialWizardDraft(defaultLang: Lang): WizardDraft {
  return {
    projectId: null,
    name: '',
    purpose: 'product_intro',
    scriptLanguage: defaultLang,
    audience: '',
    briefText: '',
    briefSavedText: '',
    sources: [],
    assets: [],
    brand: {
      primary: '#3B5BDB',
      secondary: '#1E2540',
      accent: '#F59F00',
      background: '#F6F7FB',
    },
    brandWarnings: [],
    brandAdjusted: false,
    formats: ['9:16'],
    durationSec: 30,
    tone: 'friendly',
    themeId: 'midnight-indigo',
    offer: {},
    stripPii: false,
  };
}
