import type { EnvCheckItem } from '@shared/ipc-contract';
import { Button, Icon, StatusBadge } from '../../components';
import { formatDateTime, useT, type I18nKey } from '../../i18n';
import { useAppStore } from '../../store/appStore';

const ITEM_KEY_MAP: Record<EnvCheckItem['id'], I18nKey> = {
  cli: 'env.item.cli',
  engine: 'env.item.engine',
  voice: 'env.item.voice',
  disk_space: 'env.item.disk_space',
  projects_dir: 'env.item.projects_dir',
};

export interface EnvCheckPanelProps {
  onNavigateSettingsAi?: () => void;
  onNavigateSettingsStorage?: () => void;
}

export function EnvCheckPanel({
  onNavigateSettingsAi,
  onNavigateSettingsStorage,
}: EnvCheckPanelProps) {
  const { t, lang } = useT();
  const envReport = useAppStore((s) => s.envReport);
  const checkingEnv = useAppStore((s) => s.checkingEnv);
  const checkEnv = useAppStore((s) => s.checkEnv);
  const detectClis = useAppStore((s) => s.detectClis);

  const renderAction = (item: EnvCheckItem) => {
    if (item.status === 'pass' || !item.action || item.action === 'none') {
      return null;
    }
    if (item.action === 'install_cli') {
      return (
        <Button
          size="sm"
          onClick={() => {
            if (onNavigateSettingsAi) {
              onNavigateSettingsAi();
            } else {
              void detectClis(true);
            }
          }}
        >
          {t('onboarding.s2.rescan')}
        </Button>
      );
    }
    if (item.action === 'change_setting' && onNavigateSettingsStorage) {
      return (
        <Button size="sm" onClick={onNavigateSettingsStorage}>
          {t('settings.storage.change')}
        </Button>
      );
    }
    return null;
  };

  return (
    <div className="stack-md">
      <div className="row-between">
        <div>
          <strong>{t('env.title')}</strong>
          <div className="field__hint tabular-nums">
            {envReport
              ? t('env.lastChecked', { time: formatDateTime(lang, envReport.checkedAt) })
              : t('env.neverChecked')}
          </div>
        </div>
        <Button
          size="sm"
          loading={checkingEnv}
          onClick={() => {
            void checkEnv();
          }}
        >
          <Icon name="refresh" size={15} />
          <span>{checkingEnv ? t('env.checking') : t('env.checkNow')}</span>
        </Button>
      </div>

      {envReport && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t('common.status')}</th>
                <th>{t('env.title')}</th>
                <th aria-label={t('common.details')} />
              </tr>
            </thead>
            <tbody>
              {envReport.items.map((item) => {
                const tone =
                  item.status === 'pass'
                    ? 'success'
                    : item.status === 'warn'
                      ? 'warning'
                      : 'danger';
                const statusLabel =
                  item.status === 'pass'
                    ? t('env.status.pass')
                    : item.status === 'warn'
                      ? t('env.status.warn')
                      : t('env.status.fail');

                return (
                  <tr key={item.id}>
                    <td>
                      <StatusBadge tone={tone}>{statusLabel}</StatusBadge>
                    </td>
                    <td>
                      <div>{t(ITEM_KEY_MAP[item.id])}</div>
                      {item.detail && <div className="field__hint mono">{item.detail}</div>}
                    </td>
                    <td>{renderAction(item)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
