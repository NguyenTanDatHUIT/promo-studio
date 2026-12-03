import { useT } from '../i18n';

/** Màn hình khởi động, khớp 1-1 với splash tĩnh trong index.html (CSS nằm ở đó) để chuyển cảnh liền mạch. */
export function Splash() {
  const { t } = useT();
  return (
    <div className="splash" role="status" aria-live="polite">
          <div className="splash__glow splash__glow--a"></div>
          <div className="splash__glow splash__glow--b"></div>
          <div className="splash__stage">
          <div className="splash__pulse"></div>
          <div className="splash__pulse splash__pulse--b"></div>
          <div className="splash__logo" aria-hidden="true">PS</div>
        </div>
          <div className="splash__brand">Promo Studio</div>
          <div className="splash__bar"><span></span></div>
          <div className="splash__text">{t('splash.starting')}</div>
        </div>
  );
}
