'use client';

import { useEffect, useRef, useState } from 'react';
import { useInterface } from '../lib/language';

// A small line at the top of the screen while the server installs a new version.
// The front proxy of the hosting answers GET /update-status with {"updating":bool,"version":"..."}; where there is
// no such address (another hosting, local development) nothing is shown. When the version has changed the page is
// reloaded by itself, unless a form is open: then the line offers a button and nothing typed is lost.
const every = 7000;

export function UpdateNotice() {
  const {tr} = useInterface();
  const [updating, setUpdating] = useState(false);
  const [fresh, setFresh] = useState(false);
  const loaded = useRef('');

  useEffect(() => {
    let stopped = false;
    async function check() {
      try {
        const response = await fetch('/update-status', {cache: 'no-store'});
        if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) return;
        const status = await response.json() as {updating?: unknown; version?: unknown};
        if (stopped) return;
        setUpdating(status.updating === true);
        if (typeof status.version !== 'string' || !status.version) return;
        if (!loaded.current) { loaded.current = status.version; return; }
        if (status.version === loaded.current || status.updating === true) return;
        const typing = document.querySelector('.overlay, [role="dialog"], dialog[open], [data-unsaved]') !== null;
        if (typing) setFresh(true); else window.location.reload();
      } catch { /* The server restarts for a few seconds during an update; the next round asks again. */ }
    }
    check();
    const timer = window.setInterval(check, every);
    return () => { stopped = true; window.clearInterval(timer); };
  }, []);

  if (!updating && !fresh) return null;
  return <div className="updatebar" role="status" aria-live="polite">
    <i aria-hidden="true"/>
    {updating
      ? <span>{tr('Идёт обновление системы…')}</span>
      : <><span>{tr('Установлена новая версия')}</span><button type="button" onClick={() => window.location.reload()}>{tr('Обновить страницу')}</button></>}
  </div>;
}
