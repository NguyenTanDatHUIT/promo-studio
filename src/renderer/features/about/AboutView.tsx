import { useEffect, useState } from 'react';
import type { LicenseHooksInfo } from '@shared/ipc-contract';
import { Button, Card, DiagnosticsModal, ErrorBanner } from '../../components';
import { useT } from '../../i18n';
import { extractFailure, ipc, type UiErrorInfo } from '../../lib/ipc';
import { useAppStore } from '../../store/appStore';

export function AboutView() {
  const { t } = useT();
  const appInfo = useAppStore((s) => s.appInfo);
  const activeProjectId = useAppStore((s) => s.activeProjectId);
  const projects = useAppStore((s) => s.projects);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<UiErrorInfo | null>(null);
  const [licenseText, setLicenseText] = useState('');
  const [attributionText, setAttributionText] = useState('');
  const [hooksInfo, setHooksInfo] = useState<LicenseHooksInfo | null>(null);
  const [diagOpen, setDiagOpen] = useState(false);

  const targetProjectId = activeProjectId ?? projects[0]?.id ?? null;

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const [licRes, hooksRes] = await Promise.all([
        ipc.listLicenses(),
        ipc.getLicenseHooksInfo(),
      ]);
      if (!active) return;
      if (!licRes.ok) {
        setError(extractFailure(licRes));
        setLoading(false);
        return;
      }
      setLicenseText(licRes.data.text);
      setAttributionText(licRes.data.attribution);
      if (hooksRes.ok) {
        setHooksInfo(hooksRes.data);
      }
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

      {hooksInfo && (
        <Card title={t('about.licenseHookTitle')}>
          <div className="stack-xs">
            <div>{t('about.updateChannel', { channel: hooksInfo.updateChannel })}</div>
            <div>{t('about.licenseState', { state: hooksInfo.licenseState })}</div>
            <div className="field__hint mono">
              {t('about.supportUrl', { url: hooksInfo.supportUrl })}
            </div>
            <div className="field__hint mono">
              {t('about.releaseNotesUrl', { url: hooksInfo.releaseNotesUrl })}
            </div>
          </div>
        </Card>
      )}

      <Card title={t('about.support')}>
        <div className="stack-md">
          <p className="muted prose-limit">{t('about.supportText')}</p>
          <div>
            <Button variant="secondary" onClick={() => setDiagOpen(true)}>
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

      <DiagnosticsModal
        open={diagOpen}
        projectId={targetProjectId}
        onClose={() => setDiagOpen(false)}
      />
    </div>
  );
}
