// The microphone and the browser's permission for it. A browser asks the person only while the permission is undecided;
// once it was refused the browser stays silent, and the program has to say where to switch it back on.
export type MicState = 'granted' | 'prompt' | 'denied' | 'none' | 'busy' | 'insecure' | 'unknown';

/** What the browser says now, without asking the person anything. */
export async function micState(): Promise<MicState> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'insecure';
  try {
    const p = await navigator.permissions.query({name: 'microphone' as PermissionName});
    return p.state === 'granted' ? 'granted' : p.state === 'denied' ? 'denied' : 'prompt';
  } catch { return 'unknown'; } // a browser that does not tell (Firefox, Safari): asking is the only way to know
}

const fromError = (e: unknown): MicState => {
  const name = (e as {name?: string})?.name ?? '';
  return /NotAllowed|Permission|Security/i.test(name) ? 'denied' : /NotFound|DevicesNotFound|Overconstrained/i.test(name) ? 'none' : /NotReadable|TrackStart|Abort/i.test(name) ? 'busy' : 'denied';
};

/** Opens the microphone: the browser asks the person when the permission is undecided. The stream is the caller's to close. */
export async function openMic(audio: MediaTrackConstraints = {echoCancellation: true, noiseSuppression: true, channelCount: 1}): Promise<{stream: MediaStream} | {state: MicState}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return {state: 'insecure'};
  try { return {stream: await navigator.mediaDevices.getUserMedia({audio, video: false})}; } catch (e) { return {state: fromError(e)}; }
}

/** Asks for the permission and lets the microphone go at once. */
export async function askMic(): Promise<MicState> {
  const r = await openMic();
  if ('state' in r) return r.state;
  r.stream.getTracks().forEach(t => t.stop());
  return 'granted';
}

/** What to tell the person (Russian keys of the interface dictionary); '' when all is well. */
export function micHelp(state: MicState): string {
  return state === 'denied' ? 'Микрофон закрыт в браузере, поэтому он больше не спрашивает разрешение сам. На компьютере: значок слева от адреса сайта → «Микрофон» → «Разрешить». На телефоне: меню браузера → «Настройки сайтов» → «Микрофон» → «Разрешить». Затем нажмите «Проверить снова».'
    : state === 'none' ? 'Микрофон не найден: подключите микрофон или наушники с микрофоном.'
    : state === 'busy' ? 'Микрофон занят другой программой — закройте её и нажмите «Проверить снова».'
    : state === 'insecure' ? 'Микрофон работает только по защищённому адресу (https).'
    : state === 'prompt' ? 'Браузер спросит разрешение на микрофон — нажмите «Разрешить».' : '';
}
