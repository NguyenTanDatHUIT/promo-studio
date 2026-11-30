import { useEffect, useState } from 'react';
import { Button, Card, ErrorBanner } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

export function AboutView() {
  const { t, tError } = useT();
  const appInfo = useAppStore((s) => s.appInfo);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const projects = useAppStore((s) => s.projects);
  const addToast = useAppStore((s) => s.addToast);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UiErrorInfo | null>(null);
  const [licenseText, setLicenseText] = useState('');
  const [attributionText, setAttributionText] = useState('');
  const [exportingDiag, setExportingDiag] = useState(false);

  const targetProjectId = activeProjectId ?? projects[0]?.id ?? null;

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const res = await ipc.listLicenses();
      if (!active) return;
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

  const handleExportSupport = async () => {
    if (!targetProjectId) {
      addToast({ tone: 'info', title: t('about.diagnosticsNoProject') });
      return;
    }
    setExportingDiag(true);
    const res = await ipc.exportProject(targetProjectId, { includeVideos: false });
    setExportingDiag(false);
    if (!res.ok) {
      const err = extractFailure(res);
      addToast({ tone: 'error', title: tError(err.code, err.params), description: err.code });
      return;
    }
    addToast({ tone: 'success', title: t('about.diagnosticsDone', { path: res.data.zipPath }) });
  };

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

      <Card title={t('about.support')}>
        <div className="stack-md">
          <p className="muted prose-limit">{t('about.supportText')}</p>
          <div>
            <Button
              variant="secondary"
              loading={exportingDiag}
              onClick={() => void handleExportSupport()}
            >
              {t('about.diagnosticsBtn')}
            </Button>
          </div>
        </div>
      </Card>

      {error && <ErrorBanner code={error.code} params={error.params} />}

      <Card title={t('about.licenses')}>
        {loading ? (
          <p className="muted">{t('common.loading')}</p>
        ) : (
          <pre className="license-pre" tabIndex={0} aria-label={t('about.licenses')}>
            {licenseText}
          </pre>
        )}
      </Card>

      {attributionText && (
        <Card title={t('about.attribution')}>
          <pre className="license-pre" tabIndex={0} aria-label={t('about.attribution')}>
            {attributionText}
          </pre>
        </Card>
      )}
    </div>
  );
}
