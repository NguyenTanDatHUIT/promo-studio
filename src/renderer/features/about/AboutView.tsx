import { useEffect, useState } from 'react';
import { Card, ErrorBanner } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

export function AboutView() {
  const { t } = useT();
  const appInfo = useAppStore((s) => s.appInfo);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UiErrorInfo | null>(null);
  const [licenseText, setLicenseText] = useState('');
  const [attributionText, setAttributionText] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const res = await ipc.listLicenses();
      if (!active) {
        return;
      }
      if (!res.ok) {
        setError(extractFailure(res));
        setLoading(false);
        return;
      }
      setLicenseText(res.data.text);
      setAttributionText(res.data.attribution);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="stack-lg">
      <h1>{t('nav.about')}</h1>

      <Card title={t('app.name')} subtitle={t('app.tagline')}>
        <div className="stack-xs">
          {appInfo && (
            <>
              <div>{t('about.version', { version: appInfo.version })}</div>
              <div className="field__hint tabular-nums">
                {t('about.runtime', {
                  electron: appInfo.electronVersion,
                  node: appInfo.nodeVersion,
                })}
              </div>
            </>
          )}
        </div>
      </Card>

      {error && <ErrorBanner code={error.code} params={error.params} />}

      <Card title={t('about.licenses')}>
        {loading ? (
          <p className="muted">{t('common.loading')}</p>
        ) : (
          <pre className="license-pre">{licenseText}</pre>
        )}
      </Card>

      {attributionText && (
        <Card title={t('about.attribution')}>
          <pre className="license-pre">{attributionText}</pre>
        </Card>
      )}
    </div>
  );
}
