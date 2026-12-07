import { useState } from 'react';
import type { IngestedSourceSummary } from '@shared/ipc-contract';
import type { AssetRef, BrandKit } from '@shared/schemas/common';
import { Button, Card, ErrorBanner, Icon, StatusBadge } from '../../components';
import { useT } from '../../i18n';
import { WIZARD_ASSET_KIND_KEYS } from '../../i18n/keys';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import type { WizardDraft } from './types';

interface PendingBgConfirm {
  assetId: string;
  modelId: string;
  approxSizeMb: number;
}

export interface WizardStepImagesProps {
  draft: WizardDraft;
  onChange: (patch: Partial<WizardDraft>) => void;
  onSourceAdded: (summary: IngestedSourceSummary) => void;
  onAssetUpdated: (asset: AssetRef) => void;
  onAssetRemoved: (assetId: string) => void;
}

export function WizardStepImages({
  draft,
  onChange,
  onSourceAdded,
  onAssetUpdated,
  onAssetRemoved,
}: WizardStepImagesProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { t } = useT();
  const [addingKind, setAddingKind] = useState<'logo' | 'product_image' | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingBgConfirm | null>(null);
  const [bgWarning, setBgWarning] = useState<string | null>(null);
  const [extractingBrand, setExtractingBrand] = useState(false);
  const [actionError, setActionError] = useState<UiErrorInfo | null>(null);

  const projectId = draft.projectId;
  const logoAsset = draft.assets.find((a) => a.kind === 'logo');

  const handlePickImages = async (kind: 'logo' | 'product_image') => {
    if (!projectId) return;
    setActionError(null);
    const extensions =
      kind === 'logo' ? ['png', 'jpg', 'jpeg', 'webp', 'svg'] : ['png', 'jpg', 'jpeg', 'webp'];
    const picked = await ipc.pickFiles({
      title: kind === 'logo' ? t('wizard.logoPick') : t('wizard.imagesPick'),
      filters: [{ name: 'Images', extensions }],
      multi: kind === 'product_image',
    });
    if (!picked.ok) {
      setActionError(extractFailure(picked));
      return;
    }
    if (picked.data.filePaths.length === 0) {
      return;
    }

    setAddingKind(kind);
    for (const filePath of picked.data.filePaths) {
      const res = await ipc.addImage({ projectId, filePath, kind });
      if (!res.ok) {
        setActionError(extractFailure(res));
        break;
      }
      onSourceAdded(res.data);
    }
    setAddingKind(null);
  };

  const handleDeleteAsset = async (assetId: string) => {
    if (!projectId) return;
    setActionError(null);
    setDeletingId(assetId);
    const res = await ipc.removeInput({ projectId, assetId });
    setDeletingId(null);
    if (!res.ok) {
      setActionError(extractFailure(res));
      return;
    }
    onAssetRemoved(assetId);
  };

  const handleRemoveBg = async (assetId: string, confirmDownload = false) => {
    if (!projectId) return;
    setActionError(null);
    setBgWarning(null);
    setRemovingId(assetId);
    const res = await ipc.removeBg({
      projectId,
      assetId,
      confirmDownload,
    });
    setRemovingId(null);

    if (!res.ok) {
      setActionError(extractFailure(res));
      return;
    }

    if (res.data.needsDownloadConfirm) {
      setPendingConfirm({
        assetId,
        modelId: res.data.modelId ?? 'rmbg',
        approxSizeMb: Math.round(res.data.approxSizeMb ?? 40),
      });
      return;
    }

    setPendingConfirm(null);
    if (res.data.warning) {
      setBgWarning(res.data.warning);
    }
    if (res.data.asset) {
      onAssetUpdated(res.data.asset);
    }
  };

  const handleExtractBrand = async () => {
    if (!projectId) return;
    setActionError(null);
    setExtractingBrand(true);
    const res = await ipc.extractBrandKit({
      projectId,
      logoAssetId: logoAsset?.id,
    });
    setExtractingBrand(false);
    if (!res.ok) {
      setActionError(extractFailure(res));
      return;
    }
    onChange({
      brand: res.data.brand,
      brandWarnings: res.data.warnings,
      brandAdjusted: res.data.adjusted,
    });
  };

  const updateColor = (field: keyof Pick<BrandKit, 'primary' | 'secondary' | 'accent' | 'background'>, hex: string) => {
    onChange({
      brand: {
        ...draft.brand,
        [field]: hex,
      },
    });
  };

  const colorFields: Array<{
    key: 'primary' | 'secondary' | 'accent' | 'background';
    label: string;
    value: string;
  }> = [
    { key: 'primary', label: t('wizard.colorPrimary'), value: draft.brand.primary },
    {
      key: 'secondary',
      label: t('wizard.colorSecondary'),
      value: draft.brand.secondary ?? '#1E2540',
    },
    { key: 'accent', label: t('wizard.colorAccent'), value: draft.brand.accent ?? '#F59F00' },
    {
      key: 'background',
      label: t('wizard.colorBackground'),
      value: draft.brand.background ?? '#F6F7FB',
    },
  ];

  return (
    <div className="stack-lg">
      {actionError && <ErrorBanner code={actionError.code} params={actionError.params} />}
      {bgWarning && <ErrorBanner tone="warning" message={bgWarning} />}

      {pendingConfirm && (
        <ErrorBanner
          tone="info"
          message={`${t('wizard.removeBgConfirmTitle')}: ${t('wizard.removeBgConfirmBody', {
            model: pendingConfirm.modelId,
            size: pendingConfirm.approxSizeMb,
          })}`}
          action={
            <div className="row-wrap">
              <Button
                size="sm"
                variant="primary"
                loading={removingId === pendingConfirm.assetId}
                onClick={() => void handleRemoveBg(pendingConfirm.assetId, true)}
              >
                {t('wizard.removeBgConfirmBtn')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setPendingConfirm(null)}
              >
                {t('common.cancel')}
              </Button>
            </div>
          }
        />
      )}

      <Card title={t('wizard.step3')}>
        <div className="stack-lg">
          <div className="row-wrap">
            <Button
              loading={addingKind === 'logo'}
              disabled={!projectId}
              onClick={() => void handlePickImages('logo')}
            >
              <Icon name="folder" size={16} />
              <span>{t('wizard.logoPick')}</span>
            </Button>

            <Button
              loading={addingKind === 'product_image'}
              disabled={!projectId}
              onClick={() => void handlePickImages('product_image')}
            >
              <Icon name="folder" size={16} />
              <span>{t('wizard.imagesPick')}</span>
            </Button>
          </div>

          {draft.assets.length === 0 ? (
            <ErrorBanner
              tone="info"
              message={
                draft.purpose === 'algorithm'
                  ? t('wizard.algo.imagesOptionalHint')
                  : t('wizard.assetsEmpty')
              }
            />
          ) : (
            <div className="stack-sm">
              {draft.assets.map((asset) => {
                const fileName = asset.path.split(/[\\/]/).pop() ?? asset.path;
                return (
                  <div key={asset.id} className="card row-between">
                    <div className="stack-xs">
                      <div className="row-wrap">
                        <strong>{fileName}</strong>
                        <StatusBadge tone="info">
                          {t(WIZARD_ASSET_KIND_KEYS[asset.kind])}
                        </StatusBadge>
                        {asset.hasAlpha && (
                          <StatusBadge tone="success">{t('wizard.assetAlpha')}</StatusBadge>
                        )}
                      </div>
                      {asset.width && asset.height && (
                        <span className="field__hint tabular-nums">
                          {asset.width} × {asset.height} px
                        </span>
                      )}
                    </div>

                    <div className="row-wrap">
                      {asset.kind === 'product_image' && (
                        <Button
                          size="sm"
                          loading={removingId === asset.id}
                          onClick={() => void handleRemoveBg(asset.id, false)}
                        >
                          <Icon name="sparkles" size={15} />
                          <span>
                            {removingId === asset.id
                              ? t('wizard.removingBg')
                              : t('wizard.removeBgBtn')}
                          </span>
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={deletingId === asset.id}
                        onClick={() => void handleDeleteAsset(asset.id)}
                      >
                        {t('wizard.sourceRemove')}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      <Card
        title={t('wizard.brandColors')}
        actions={
          <Button
            size="sm"
            loading={extractingBrand}
            disabled={!projectId}
            onClick={() => void handleExtractBrand()}
          >
            {extractingBrand ? t('wizard.brandExtracting') : t('wizard.brandExtract')}
          </Button>
        }
      >
        <div className="stack-md">
          {draft.brandAdjusted && (
            <ErrorBanner tone="info" message={t('wizard.brandAdjusted')} />
          )}
          {draft.brandWarnings.map((warning, idx) => (
            <ErrorBanner key={idx} tone="warning" message={warning} />
          ))}

          <div className="grid-2">
            {colorFields.map((field) => (
              <div key={field.key} className="field">
                <label htmlFor={`brand-color-${field.key}`} className="field__label">
                  {field.label}
                </label>
                <div className="row">
                  <input
                    id={`brand-color-${field.key}`}
                    type="color"
                    value={field.value}
                    aria-label={field.label}
                    onChange={(event) => updateColor(field.key, event.target.value)}
                  />
                  <span className="mono">{field.value.toUpperCase()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}
