'use client';

/**
 * A small Verto client (FreeSWITCH mod_verto: JSON-RPC 2.0 over a WebSocket + WebRTC) — the protocol onlinePBX's WebRTC
 * endpoint speaks (wss://<pbx>:8082; it answers SIP with «Invalid Request»). Login is «<extension user>@<pbx domain>»
 * with the extension's WebRTC password (onlinePBX user/get.json fields=webrtc).
 * The SDP is sent when ICE gathering is complete (no trickle).
 */

type Json = Record<string, unknown>;
type Fn = (...a: unknown[]) => void;
const ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
/** The last messages with the PBX (without SDP), kept for troubleshooting: window.__vertoLog in the browser console. */
function trace(dir: string, m: Json) {
  const w = window as unknown as { __vertoLog?: string[] };
  const copy = JSON.parse(JSON.stringify(m)) as Json;
  const p = copy.params as Json | undefined;
  if (p?.sdp) p.sdp = '<sdp>';
  if (p?.passwd) p.passwd = '***';
  const r = copy.result as Json | undefined;
  if (r?.sdp) r.sdp = '<sdp>';
  (w.__vertoLog ??= []).push(`${new Date().toTimeString().slice(0, 8)} ${dir} ${JSON.stringify(copy).slice(0, 600)}`);
  if (w.__vertoLog.length > 200) w.__vertoLog.shift();
}
/**
 * The voice codec order and settings sent to the PBX: Opus first with in-band FEC (a lost packet is rebuilt from the
 * next one, so a bad network gives a softer voice instead of a «robot»), mono, no DTX; G.711 (PCMA, PCMU) stay as the
 * fallback the PBX may still choose.
 */
function tuneSdp(sdp: string): string {
  const lines = sdp.split(/\r?\n/);
  const opus = lines.map((l) => /^a=rtpmap:(\d+) opus\/48000/i.exec(l)?.[1]).find(Boolean);
  const out = lines.map((l) => {
    if (l.startsWith('m=audio ')) {
      const p = l.split(' ');
      const head = p.slice(0, 3);
      const pts = p.slice(3);
      const first = [opus, '8', '0'].filter((x): x is string => !!x && pts.includes(x));
      return [...head, ...first, ...pts.filter((x) => !first.includes(x))].join(' ');
    }
    if (opus && l.startsWith(`a=fmtp:${opus} `)) {
      const kv = new Map(
        l
          .slice(`a=fmtp:${opus} `.length)
          .split(';')
          .map((x) => x.trim().split('='))
          .filter((x) => x[0]) as [string, string][],
      );
      kv.set('useinbandfec', '1');
      kv.set('usedtx', '0');
      kv.set('stereo', '0');
      kv.set('sprop-stereo', '0');
      kv.set('maxaveragebitrate', '40000');
      return `a=fmtp:${opus} ${[...kv].map(([k, v]) => `${k}=${v}`).join(';')}`;
    }
    return l;
  });
  // Opus without its own fmtp line: one is added after its rtpmap
  if (opus && !out.some((l) => l.startsWith(`a=fmtp:${opus} `))) {
    const i = out.findIndex((l) => l.startsWith(`a=rtpmap:${opus} `));
    out.splice(i + 1, 0, `a=fmtp:${opus} minptime=10;useinbandfec=1;usedtx=0;stereo=0;sprop-stereo=0;maxaveragebitrate=40000`);
  }
  return out.join('\r\n');
}

/** The codec of an SDP's audio line as the other side ordered it (the first payload). */
function codecOf(sdp: string | undefined): string {
  if (!sdp) return '';
  const m = /^m=audio \d+ \S+ (\d+)/m.exec(sdp);
  const pt = m?.[1];
  const r = pt ? new RegExp(`^a=rtpmap:${pt} ([^/\\s]+)`, 'mi').exec(sdp) : null;
  return r?.[1] ?? (pt === '0' ? 'PCMU' : pt === '8' ? 'PCMA' : '');
}

/** The quality of the call: lost incoming packets in % (since the previous look), jitter and round trip in ms. */
export type CallQuality = { loss: number; jitter: number; rtt: number; codec: string };

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

class Emitter {
  private h = new Map<string, Fn[]>();
  on(ev: string, fn: Fn) {
    this.h.set(ev, [...(this.h.get(ev) ?? []), fn]);
    return this;
  }
  protected emit(ev: string, ...a: unknown[]) {
    for (const fn of this.h.get(ev) ?? []) fn(...a);
  }
}

/** Waits until the browser has gathered its ICE candidates (at most 2 s), so the SDP carries them. */
function iceDone(pc: RTCPeerConnection) {
  return new Promise<void>((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, 2000);
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && (clearTimeout(t), res()));
  });
}

/**
 * One call. Events: 'accepted' (the other side answered / we answered), 'hold', 'unhold', 'ended' (cause).
 */
export class VertoCall extends Emitter {
  pc: RTCPeerConnection;
  private stream: MediaStream | null = null;
  ended = false;
  constructor(
    private client: VertoClient,
    readonly callID: string,
    readonly dir: 'in' | 'out',
    readonly number: string,
    readonly name: string,
    private remoteSdp?: string,
  ) {
    super();
    this.pc = new RTCPeerConnection({ iceServers: ICE });
  }
  private dialog(extra: Json = {}) {
    return { callID: this.callID, destination_number: this.number, remote_caller_id_number: this.number, remote_caller_id_name: this.name || this.number, caller_id_name: this.client.name, caller_id_number: this.client.ext, useStereo: false, useVideo: false, screenShare: false, ...extra };
  }
  private async mic() {
    // the browser's voice processing: echo of the speakers, background noise, the level of the voice
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    this.stream.getTracks().forEach((t) => this.pc.addTrack(t, this.stream!));
  }
  /** Outgoing: offer → verto.invite; the answer comes as verto.media / verto.answer. */
  async start() {
    await this.mic();
    const offer = await this.pc.createOffer({ offerToReceiveAudio: true });
    await this.pc.setLocalDescription({ type: 'offer', sdp: tuneSdp(offer.sdp ?? '') });
    await iceDone(this.pc);
    await this.client.request('verto.invite', { sdp: this.pc.localDescription!.sdp, dialogParams: this.dialog() });
  }
  /** Incoming: answers with the microphone. */
  async answer() {
    if (!this.remoteSdp) return;
    await this.mic();
    await this.pc.setRemoteDescription({ type: 'offer', sdp: this.remoteSdp });
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription({ type: 'answer', sdp: tuneSdp(answer.sdp ?? '') });
    this.codec = codecOf(this.pc.localDescription?.sdp);
    this.measure();
    await iceDone(this.pc);
    await this.client.request('verto.answer', { sdp: this.pc.localDescription!.sdp, dialogParams: this.dialog() });
    this.emit('accepted');
  }
  /** The other side's SDP (verto.media = early media / ringback, verto.answer = answered). */
  async remote(sdp: string | undefined, answered: boolean) {
    if (sdp && this.pc.signalingState === 'have-local-offer') {
      await this.pc.setRemoteDescription({ type: 'answer', sdp });
      this.codec = codecOf(sdp);
      this.measure();
    }
    if (answered) this.emit('accepted');
  }
  codec = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  private last = { lost: 0, recv: 0 };
  /** Every 3 s: lost incoming packets, jitter and the round trip; emitted as 'quality' (CallQuality) and kept in the trace. */
  private measure() {
    if (this.timer) return;
    let n = 0;
    this.timer = setInterval(async () => {
      if (this.ended) return;
      try {
        const st = await this.pc.getStats();
        let lost = 0;
        let recv = 0;
        let jitter = 0;
        let rtt = 0;
        st.forEach((r) => {
          if (r.type === 'inbound-rtp' && r.kind === 'audio') {
            lost = r.packetsLost ?? 0;
            recv = r.packetsReceived ?? 0;
            jitter = Math.round((r.jitter ?? 0) * 1000);
          }
          if (r.type === 'candidate-pair' && r.state === 'succeeded' && r.nominated && r.currentRoundTripTime !== undefined) rtt = Math.round(r.currentRoundTripTime * 1000);
        });
        const dl = lost - this.last.lost;
        const dr = recv - this.last.recv;
        this.last = { lost, recv };
        const q: CallQuality = { loss: dl + dr > 0 ? Math.round((Math.max(0, dl) / (Math.max(0, dl) + dr)) * 1000) / 10 : 0, jitter, rtt, codec: this.codec };
        this.emit('quality', q);
        if (n++ % 5 === 0) trace('··', { quality: q } as Json);
      } catch {}
    }, 3000);
  }

  hangup(cause = 'NORMAL_CLEARING') {
    if (this.ended) return;
    void this.client.request('verto.bye', { dialogParams: this.dialog(), cause }).catch(() => {});
    this.finish(cause);
  }
  finish(cause = '') {
    if (this.ended) return;
    this.ended = true;
    if (this.timer) clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    try {
      this.pc.close();
    } catch {}
    this.client.forget(this.callID);
    this.emit('ended', cause);
  }
  async hold(on: boolean) {
    await this.client.request('verto.modify', { action: on ? 'hold' : 'unhold', dialogParams: this.dialog() });
    this.emit(on ? 'hold' : 'unhold');
  }
  /**
   * Passes the call on (a blind transfer): the other side is sent to another number — an extension of the PBX or a
   * phone — and this side is released by the PBX. FreeSWITCH's verto.modify «transfer» moves the partner leg.
   */
  async transfer(destination: string) {
    await this.client.request('verto.modify', { action: 'transfer', destination, dialogParams: this.dialog() });
  }
  mute(on: boolean) {
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !on));
  }
  dtmf(key: string) {
    void this.client.request('verto.info', { dialogParams: this.dialog(), dtmf: key }).catch(() => {});
  }
}

/**
 * The connection of one extension. Events: 'state' ('connecting' | 'online' | 'error', message), 'invite' (VertoCall).
 * It reconnects by itself after a lost connection.
 */
export class VertoClient extends Emitter {
  private ws: WebSocket | null = null;
  private seq = 1;
  private wait = new Map<number, { ok: (r: Json) => void; no: (e: Error) => void }>();
  private calls = new Map<string, VertoCall>();
  private stopped = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  /** a connection that is signing in to take the place of the present one (see relogin) */
  private fresh: WebSocket | null = null;
  sessid = uuid();
  constructor(
    private url: string,
    private login: string,
    private passwd: string,
    readonly ext: string,
    readonly name: string,
  ) {
    super();
  }
  start() {
    this.stopped = false;
    this.connect();
  }
  stop() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    for (const c of [...this.calls.values()]) c.hangup();
    try {
      this.fresh?.close();
      this.ws?.close();
    } catch {}
    this.fresh = null;
    this.ws = null;
  }
  private connect() {
    this.emit('state', 'connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.request('login', { login: this.login, passwd: this.passwd })
        .then(() => this.emit('state', 'online'))
        .catch((e: Error) => this.emit('state', 'error', `вход: ${e.message}`));
    };
    this.bind(ws);
  }
  /** The messages and the end of a connection; a connection that was replaced (relogin) ends without a trace. */
  private bind(ws: WebSocket) {
    ws.onmessage = (m) => {
      const j = JSON.parse(String(m.data)) as Json;
      trace('<<', j);
      this.handle(j);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      for (const w of this.wait.values()) w.no(new Error('соединение закрыто'));
      this.wait.clear();
      for (const c of [...this.calls.values()]) c.finish('соединение потеряно');
      if (!this.stopped) {
        this.emit('state', 'connecting');
        this.retry = setTimeout(() => this.connect(), 3000);
      }
    };
  }
  /**
   * Signs the extension in anew on a fresh connection, then drops the old one — without a moment off line. When the
   * PBX calls a GROUP it rings only the web phone of an extension that signed in LAST (checked on the live PBX: a
   * direct call rings every one of them, a group call only the last), so a telephone signed in earlier is silent
   * while another browser or program holds the same extension. The telephone the operator works at calls this from
   * time to time and takes the calls back. Nothing happens during a call.
   */
  relogin() {
    if (this.stopped || this.calls.size || this.fresh || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const ws = new WebSocket(this.url);
    const sessid = uuid();
    this.fresh = ws;
    const drop = () => {
      if (this.fresh === ws) this.fresh = null;
      try {
        ws.close();
      } catch {}
    };
    const late = setTimeout(drop, 10_000);
    ws.onerror = () => (clearTimeout(late), drop());
    ws.onopen = () => {
      const id = this.seq++;
      ws.send(JSON.stringify({ jsonrpc: '2.0', method: 'login', params: { login: this.login, passwd: this.passwd, sessid }, id }));
      ws.onmessage = (m) => {
        const j = JSON.parse(String(m.data)) as Json;
        // what the PBX asks of the new connection before it takes over (clientReady) is acknowledged
        if (j.method && j.id !== undefined) ws.send(JSON.stringify({ jsonrpc: '2.0', id: j.id, result: { method: j.method } }));
        if (j.id !== id || j.method) return;
        clearTimeout(late);
        // a call that began meanwhile stays on the old connection
        if (j.error || this.calls.size || this.stopped || this.fresh !== ws) return drop();
        const old = this.ws;
        this.fresh = null;
        this.ws = ws;
        this.sessid = sessid;
        this.bind(ws);
        trace('··', { relogin: 'signed in anew' } as Json);
        if (old) {
          old.onmessage = null;
          try {
            old.close();
          } catch {}
        }
      };
    };
  }
  request(method: string, params: Json): Promise<Json> {
    const id = this.seq++;
    return new Promise((ok, no) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return no(new Error('нет соединения с АТС'));
      this.wait.set(id, { ok, no });
      const msg = { jsonrpc: '2.0', method, params: { ...params, sessid: this.sessid }, id };
      trace('>>', msg);
      this.ws.send(JSON.stringify(msg));
      setTimeout(() => this.wait.get(id) && (this.wait.delete(id), no(new Error('АТС не ответила'))), 15000);
    });
  }
  private reply(id: unknown, method: string) {
    this.ws?.send(JSON.stringify({ jsonrpc: '2.0', id, result: { method } }));
  }
  private handle(m: Json) {
    // an answer to our request
    if (m.id !== undefined && !m.method) {
      const w = this.wait.get(Number(m.id));
      if (!w) return;
      this.wait.delete(Number(m.id));
      if (m.error) w.no(new Error(String((m.error as Json).message ?? 'ошибка')));
      else w.ok((m.result as Json) ?? {});
      return;
    }
    // a request of the PBX: always acknowledged
    const method = String(m.method ?? '');
    const p = (m.params as Json) ?? {};
    if (m.id !== undefined) this.reply(m.id, method);
    const call = this.calls.get(String(p.callID ?? ''));
    if (method === 'verto.invite') {
      const c = new VertoCall(this, String(p.callID), 'in', String(p.caller_id_number ?? ''), String(p.caller_id_name ?? ''), String(p.sdp ?? ''));
      this.calls.set(c.callID, c);
      this.emit('invite', c);
    } else if (method === 'verto.media' && call) void call.remote(p.sdp as string | undefined, false);
    else if (method === 'verto.answer' && call) void call.remote(p.sdp as string | undefined, true);
    else if (method === 'verto.bye' && call) call.finish(String(p.cause ?? ''));
  }
  /** Calls a number from this extension. */
  call(number: string, name = ''): VertoCall {
    const c = new VertoCall(this, uuid(), 'out', number, name);
    this.calls.set(c.callID, c);
    c.start().catch((e: Error) => c.finish(e.message));
    return c;
  }
  forget(callID: string) {
    this.calls.delete(callID);
  }
}
