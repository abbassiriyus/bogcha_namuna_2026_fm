'use client';
// The fourteen children's games of «IQ o'yinlar». Each game plays to its end and reports raw figures (right, wrong, time);
// the points are counted in lib/iq.ts. Pictures are emoji, so the games need no files and run on their own (web page, exe).
// Every game has five levels: more cards, more look-alike pictures, longer rows. Inside this file a level is written as
// the age it suits (level 1 — 3 years … level 5 — 7 years); Game() turns the level into that age.
import React, {useEffect, useRef, useState, type ReactNode} from 'react';
import {playAge, type GameId, type Metrics} from '../../lib/iq';
import {ui, type Lang} from '../../lib/iq-text';

const shuffle = <T,>(a: readonly T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const take = <T,>(a: readonly T[], n: number) => shuffle(a).slice(0, n);
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const one = <T,>(a: readonly T[]) => a[rnd(0, a.length - 1)];
/** A value for the age: [3, 4, 5, 6, 7 years]. */
const by = <T,>(age: number, v: readonly T[]) => v[playAge(age) - 3];

const ANIMALS = [...'🐶🐱🐭🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🦉🦋🐢🐟🐘🦒🐴🐝'];
const THINGS = [...'🍎🍌🍇🍓🍉🍒🥕🌽🍋🍐🚗🚌🚀🚲🚂⚽🎈🏠🌙🌈🎁🔑🌳🌻⭐🍄'];
const FOOD = [...'🍞🧀🥚🍪🍰🍭🍦🥛🍯🥐🍕🥦🍆🥒🍑🥝🍍🥥🍩🥨'];
const TOYS = [...'🧸🎲🥁🎺🎸🎨🧩🏀🎯🛴⛵🚁🚜🚒🚑🚓🎹🪁🏆👑'];
const ALL = [...ANIMALS, ...THINGS, ...FOOD, ...TOYS];
const SHADOWS = [...'🐘🦒🐢🐟🦋🐇🦆🐓🐈🐕🐎🐪🚗🚀🏠🌳🍌🍎🔑🎈🚲🦀🐊🦕🚂🍄'];
// look-alikes: the older the child, the closer the pictures
const SIMILAR = [['🍎', '🍅'], ['⚽', '🏀'], ['🐭', '🐹'], ['🦁', '🐯'], ['🐸', '🐢'], ['🌹', '🌷'], ['🚗', '🚕'], ['🍊', '🍑'], ['🐶', '🐺'], ['🌕', '🌝'], ['🐔', '🐤'], ['🚌', '🚎'], ['🐻', '🐨'], ['😀', '😃'], ['🍏', '🍐'], ['🐴', '🦄']];
const FAMILIES = [[...'😀😃😄😁😆😊🙂😉😋'], [...'🐱😺😸😹😻😼😽🙀😿'], [...'💛💚💙💜🧡🤎🖤🤍💗'], [...'🍎🍏🍐🍊🍋🍑🍒🍓🍅'], [...'🚗🚕🚙🚌🚎🚓🚑🚒🚚'], [...'🐔🐤🐥🐦🐧🦆🦉🦅🦜'], [...'🌑🌒🌓🌔🌕🌖🌗🌘🌙']];
const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#00acc1', '#1e88e5', '#8e24aa', '#6d4c41', '#ec407a', '#78909c'];

// ───── sounds (user 25.12: «zvuklar ham qo'y»): made by the device itself, so there are no files to load ─────
// Nothing comes twice until everything was shown (user 25.12: «bir xil chiqavermasin»): pictures, rows and numbers are
// dealt from shuffled decks that live as long as the page — one deck per game, so every game goes through all its pictures.
const decks = new Map<string, unknown[]>();
function deal<T>(key: string, items: readonly T[], n = 1, skip: readonly T[] = []): T[] {
  const out: T[] = [];
  let deck = (decks.get(key) ?? []) as T[];
  for (let guard = items.length * 3 + n; out.length < n && guard > 0; guard--) {
    if (!deck.length) deck = shuffle(items);
    const x = deck.pop() as T;
    if (!out.includes(x) && !skip.includes(x)) out.push(x);
  }
  decks.set(key, deck);
  return out;
}
const draw = <T,>(key: string, items: readonly T[]) => deal(key, items)[0];
const range = (from: number, to: number) => Array.from({length: Math.max(1, to - from + 1)}, (_, i) => from + i);

let audio: AudioContext | null = null, muted: boolean | null = null;
export const soundOn = () => { if (muted === null) { try { muted = localStorage.getItem('namuna-iq-sound') === 'off'; } catch { muted = false; } } return !muted; };
export function setSound(on: boolean) { muted = !on; try { localStorage.setItem('namuna-iq-sound', on ? 'on' : 'off'); } catch { /* kept for this visit only */ } if (on) beep('ok'); }
type Tone = [frequency: number, start: number, length: number];
const SOUNDS: Record<string, {wave: OscillatorType; loud: number; tones: Tone[]}> = {
  tap: {wave: 'triangle', loud: 0.14, tones: [[520, 0, 0.09]]},
  flip: {wave: 'triangle', loud: 0.12, tones: [[440, 0, 0.06], [620, 0.05, 0.08]]},
  pop: {wave: 'sine', loud: 0.2, tones: [[880, 0, 0.07], [1320, 0.06, 0.12]]},
  ok: {wave: 'sine', loud: 0.18, tones: [[660, 0, 0.12], [880, 0.1, 0.18]]},
  bad: {wave: 'sawtooth', loud: 0.06, tones: [[230, 0, 0.14], [170, 0.12, 0.22]]},
  start: {wave: 'triangle', loud: 0.16, tones: [[392, 0, 0.1], [523, 0.1, 0.1], [659, 0.2, 0.18]]},
  win: {wave: 'triangle', loud: 0.18, tones: [[523, 0, 0.13], [659, 0.12, 0.13], [784, 0.24, 0.13], [1047, 0.36, 0.3], [784, 0.52, 0.12], [1047, 0.64, 0.4]]},
  level: {wave: 'square', loud: 0.07, tones: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1], [1047, 0.3, 0.1], [1319, 0.4, 0.14], [1568, 0.54, 0.45]]},
};
/** A short sound, so that the child hears right and wrong without reading. */
export function beep(kind: keyof typeof SOUNDS) {
  if (!soundOn()) return;
  try {
    audio ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    const ctx = audio, sound = SOUNDS[kind];
    if (ctx.state === 'suspended') void ctx.resume();
    for (const [f, at, len] of sound.tones) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
      o.type = sound.wave; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(sound.loud, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.03);
    }
  } catch { /* no sound on this device */ }
}

/** A grid of cells that always fits the screen: the more rows, the lower the cells (app/iq.css reads --rows). */
const grid = (cols: number, count: number, cell: number) => ({gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: cols * cell, '--rows': Math.ceil(count / cols)}) as React.CSSProperties;
const E = ({c, cls = ''}: {c: string; cls?: string}) => <span className={'iqemoji ' + cls}>{c}</span>;
const Row = ({items, tail}: {items: string[]; tail?: ReactNode}) => <div className="iqrow">{items.map((c, i) => <E key={i} c={c}/>)}{tail}</div>;

// ───── games of rounds: a picture or a question, and cells to press ─────
type Option = {key: string; node: ReactNode; ok: boolean};
type Round = {hint?: string; prompt?: ReactNode; study?: ReactNode; studyMs?: number; options: Option[]; cols: number};

function RoundView({make, lang, onDone}: {make: () => Round; lang: Lang; onDone: (right: number, wrong: number, ms: number) => void}) {
  const [round] = useState(make);
  const [studying, setStudying] = useState(Boolean(round.study));
  const [hit, setHit] = useState<string[]>([]), [bad, setBad] = useState<string[]>([]);
  const t0 = useRef(0), wrong = useRef(0), locked = useRef(false);
  useEffect(() => {
    if (!round.study) { t0.current = performance.now(); return; }
    const t = setTimeout(() => { setStudying(false); t0.current = performance.now(); }, round.studyMs ?? 3000);
    return () => clearTimeout(t);
  }, [round]);
  function tap(o: Option) {
    if (locked.current || hit.includes(o.key) || bad.includes(o.key)) return;
    if (!o.ok) { wrong.current++; beep('bad'); setBad([...bad, o.key]); return; }
    beep('ok');
    const next = [...hit, o.key]; setHit(next);
    if (round.options.every(x => !x.ok || next.includes(x.key))) {
      locked.current = true;
      const ms = performance.now() - t0.current;
      setTimeout(() => onDone(next.length, wrong.current, ms), 550);
    }
  }
  if (studying) return <><p className="iqhint">{ui(lang, 'remember')}</p><div className="iqprompt">{round.study}</div></>;
  return <>
    {round.hint && <p className="iqhint">{round.hint}</p>}
    {round.prompt && <div className="iqprompt">{round.prompt}</div>}
    <div className="iqgrid" style={grid(round.cols, round.options.length, 210)}>
      {round.options.map(o => <button key={o.key} type="button" className={'iqcell' + (hit.includes(o.key) ? ' ok' : '') + (bad.includes(o.key) ? ' bad' : '')} onPointerDown={() => tap(o)}>{o.node}</button>)}
    </div>
  </>;
}
function Rounds({count, make, lang, onFinish}: {count: number; make: () => Round; lang: Lang; onFinish: (m: Metrics) => void}) {
  const [i, setI] = useState(0);
  const m = useRef({right: 0, wrong: 0, ms: 0});
  return <div className="iqround">
    <div className="iqdots">{Array.from({length: count}, (_, k) => <i key={k} className={k < i ? 'done' : k === i ? 'now' : ''}/>)}</div>
    <RoundView key={i} make={make} lang={lang} onDone={(right, wrong, ms) => {
      m.current.right += right; m.current.wrong += wrong; m.current.ms += ms;
      if (i + 1 >= count) onFinish({...m.current, ms: Math.round(m.current.ms)}); else setI(i + 1);
    }}/>
  </div>;
}
const cells = (items: string[], ok: (c: string, i: number) => boolean, cls = ''): Option[] => items.map((c, i) => ({key: String(i), node: <E c={c} cls={cls}/>, ok: ok(c, i)}));

const ROUNDS: Record<string, {count: number; make: (age: number, lang: Lang) => Round}> = {
  // some pictures are shown, then one is taken away
  missing: {count: 5, make: (age, lang) => {
    const n = by(age, [3, 3, 4, 5, 6]), set = deal('missing', ALL, n), gone = one(set);
    const options = shuffle([gone, ...deal('missing', ALL, by(age, [2, 2, 3, 3, 3]), set)]);
    return {study: <Row items={set}/>, studyMs: 1500 + n * 900, hint: ui(lang, 'gone'), prompt: <Row items={shuffle(set.filter(x => x !== gone))} tail={<E c="❓"/>}/>,
      options: cells(options, c => c === gone), cols: options.length};
  }},
  // pictures stand in some cells of a grid; then the grid is empty
  where: {count: 5, make: (age, lang) => {
    const size = by(age, [4, 6, 9, 9, 12]), cols = by(age, [2, 3, 3, 3, 4]), k = by(age, [1, 2, 2, 3, 4]);
    const spots = k === 1 ? deal('where-spot' + size, range(0, size - 1)) : take(range(0, size - 1), k), pics = deal('where', ALL, k);
    const cellsOf = Array.from({length: size}, (_, i) => (spots.includes(i) ? pics[spots.indexOf(i)] : ''));
    return {study: <div className="iqgrid still" style={grid(cols, size, 190)}>{cellsOf.map((c, i) => <div key={i} className="iqcell"><E c={c}/></div>)}</div>,
      studyMs: 1400 + k * 900, hint: ui(lang, 'wasWhere'), options: cellsOf.map((c, i) => ({key: String(i), node: <E c=""/>, ok: Boolean(c)})), cols};
  }},
  // every picture like the one shown is to be pressed, among others
  collect: {count: 3, make: (age, lang) => {
    const size = by(age, [9, 12, 16, 20, 25]), cols = by(age, [3, 4, 4, 5, 5]), k = by(age, [3, 4, 5, 6, 7]);
    const [target, ...others] = age >= 6 ? take(draw('collect-family', FAMILIES), 5) : deal('collect', ALL, 5);
    const field = shuffle([...Array.from({length: k}, () => target), ...Array.from({length: size - k}, () => one(others))]);
    return {hint: ui(lang, 'findAll'), prompt: <E c={target}/>, options: cells(field, c => c === target, 'small'), cols};
  }},
  // a colour is shown; the shape of the same colour is to be pressed
  color: {count: 8, make: (age, lang) => {
    const n = by(age, [3, 4, 5, 6, 8]), target = draw('color', COLORS), colors = shuffle([target, ...take(COLORS.filter(c => c !== target), n - 1)]), shapes = ['50%', '18%', '50% 50% 8% 8%'];
    const blob = (c: string, r = '50%') => <span className="iqblob" style={{background: c, borderRadius: r}}/>;
    return {hint: ui(lang, 'sameColor'), prompt: blob(target), options: colors.map((c, i) => ({key: String(i), node: blob(c, age >= 5 ? one(shapes) : '18%'), ok: c === target})), cols: n > 4 ? Math.ceil(n / 2) : n};
  }},
  // all pictures are the same but one
  odd: {count: 6, make: (age, lang) => {
    const size = by(age, [4, 6, 9, 12, 16]), cols = by(age, [2, 3, 3, 4, 4]);
    const [base, other] = age <= 4 ? deal('odd', ALL, 2) : shuffle(draw('odd-similar', SIMILAR)), at = draw('odd-at' + size, range(0, size - 1));
    return {hint: ui(lang, 'oddOne'), options: cells(Array.from({length: size}, (_, i) => (i === at ? other : base)), (_, i) => i === at, size > 9 ? 'small' : ''), cols};
  }},
  // a black shadow; whose is it
  shadow: {count: 6, make: (age, lang) => {
    const target = draw('shadow', SHADOWS), picks = [target, ...take(SHADOWS.filter(x => x !== target), by(age, [3, 3, 4, 4, 5]) - 1)];
    return {hint: ui(lang, 'whose'), prompt: <E c={target} cls="shadow"/>, options: cells(shuffle(picks), c => c === target), cols: picks.length};
  }},
  // the very same picture among look-alikes
  same: {count: 6, make: (age, lang) => {
    const n = by(age, [3, 4, 6, 6, 9]), picks = age <= 3 ? deal('same', ALL, n) : take(draw('same-family', FAMILIES), n), target = one(picks);
    return {hint: ui(lang, 'findSame'), prompt: <E c={target}/>, options: cells(shuffle(picks), c => c === target), cols: n > 4 ? 3 : n};
  }},
  // one picture in several sizes: the biggest (for the older also the smallest)
  bigger: {count: 6, make: (age, lang) => {
    const n = by(age, [3, 3, 4, 5, 5]), step = by(age, [0.9, 0.8, 0.6, 0.45, 0.35]), small = age >= 6 && draw('bigger-ask', [true, false]), pic = draw('bigger', ALL);
    const sizes = shuffle(Array.from({length: n}, (_, i) => Math.round(30 + i * step * 34))), want = small ? Math.min(...sizes) : Math.max(...sizes);
    return {hint: ui(lang, small ? 'smallest' : 'biggest'), options: sizes.map((s, i) => ({key: String(i), node: <span className="iqemoji" style={{fontSize: s}}>{pic}</span>, ok: s === want})), cols: n};
  }},
  // a row that repeats: what comes next
  pattern: {count: 6, make: (age, lang) => {
    const shape = draw('pattern' + age, by(age, [['ABABAB', 'ABABA', 'BABAB'], ['ABABAB', 'AABAAB', 'ABBABB'], ['ABCABC', 'AABAAB', 'ABBABB', 'ABCAB'], ['ABCABCA', 'AABBAABB', 'ABCCABCC', 'ABCABCAB'], ['ABCDABCD', 'ABACABAC', 'AABCAABC', 'ABBCABBC', 'ABCDABC']]));
    const letters = [...new Set(shape)], pics = deal('pattern-pictures', THINGS, letters.length + 1), pic = (l: string) => pics[letters.indexOf(l)], answer = pic(shape[shape.length - 1]);
    const options = shuffle(letters.length > 2 ? letters.map(pic) : pics);
    return {hint: ui(lang, 'whatNext'), prompt: <Row items={[...shape.slice(0, -1)].map(pic)} tail={<E c="❓"/>}/>, options: cells(options, c => c === answer), cols: options.length};
  }},
  // boxes of pictures: where are more
  more: {count: 6, make: (age, lang) => {
    const boxes = by(age, [2, 2, 2, 3, 3]), max = by(age, [5, 6, 8, 10, 12]), gap = by(age, [2, 2, 1, 1, 1]), pic = draw('more', [...THINGS, ...FOOD]);
    const top = draw('more-top' + age, range(gap + 1, max)), counts = [top];
    while (counts.length < boxes) { const c = rnd(1, top - gap); if (boxes === 2 || !counts.includes(c) || top - gap < boxes) counts.push(c); }
    return {hint: ui(lang, 'whereMore'), options: shuffle(counts).map((c, i) => ({key: String(i), node: <span className="iqbox">{Array.from({length: c}, (_, k) => <span key={k}>{pic}</span>)}</span>, ok: c === top})), cols: boxes};
  }},
  // how many pictures: the right number
  count: {count: 6, make: (age, lang) => {
    const n = draw('count' + age, range(1, by(age, [3, 5, 7, 9, 12]))), pic = draw('count-picture', ALL);
    const numbers = [...new Set([n, n + 1, n > 1 ? n - 1 : n + 2])].sort((a, b) => a - b);
    return {hint: ui(lang, 'howMany'), prompt: <span className="iqbox wide">{Array.from({length: n}, (_, k) => <span key={k}>{pic}</span>)}</span>,
      options: numbers.map(v => ({key: String(v), node: <span className="iqnumber">{v}</span>, ok: v === n})), cols: 3};
  }},
};

// ───── «Juftini top»: cards face down, two the same make a pair ─────
function Pairs({age, lang, onFinish}: {age: number; lang: Lang; onFinish: (m: Metrics) => void}) {
  const n = by(age, [3, 4, 6, 8, 10]), cols = by(age, [3, 4, 4, 4, 5]);
  const [cards] = useState(() => shuffle(deal('pairs', ALL, n).flatMap((e, i) => [{k: i + 'a', e}, {k: i + 'b', e}])));
  const [open, setOpen] = useState<string[]>([]), [found, setFound] = useState<string[]>([]);
  // the youngest see all cards for a moment first
  const [peek, setPeek] = useState(age < 5);
  const st = useRef({miss: 0, t0: 0, busy: false});
  useEffect(() => {
    st.current.t0 = performance.now();
    if (!peek) return;
    const t = setTimeout(() => { setPeek(false); st.current.t0 = performance.now(); }, 2500);
    return () => clearTimeout(t);
  }, []);
  function tap(c: {k: string; e: string}) {
    const s = st.current;
    if (peek || s.busy || open.includes(c.k) || found.includes(c.e)) return;
    beep('flip');
    const now = [...open, c.k]; setOpen(now);
    if (now.length < 2) return;
    s.busy = true;
    const first = cards.find(x => x.k === now[0])!;
    if (first.e === c.e) {
      beep('ok');
      const all = [...found, c.e];
      // the first look at every card is not a mistake: only misses beyond the number of pairs count
      setTimeout(() => { setFound(all); setOpen([]); s.busy = false; if (all.length === n) onFinish({right: n, wrong: Math.max(0, s.miss - n), ms: Math.round(performance.now() - s.t0)}); }, 450);
    } else { s.miss++; setTimeout(() => { setOpen([]); s.busy = false; }, 900); }
  }
  return <div className="iqround">
    {peek && <p className="iqhint">{ui(lang, 'remember')}</p>}
    <div className="iqgrid" style={grid(cols, cards.length, 190)}>
      {cards.map(c => { const up = peek || open.includes(c.k) || found.includes(c.e); return <button key={c.k} type="button" className={'iqcell card' + (up ? ' up' : '') + (found.includes(c.e) ? ' ok' : '')} onPointerDown={() => tap(c)}><E c={up ? c.e : ''}/></button>; })}
    </div>
  </div>;
}

// ───── «Ketma-ketlik»: pictures light up in a row; the child repeats it, and the row grows ─────
function Sequence({age, lang, onFinish}: {age: number; lang: Lang; onFinish: (m: Metrics) => void}) {
  const [tiles] = useState(() => deal('sequence', ANIMALS, by(age, [4, 4, 6, 6, 6])));
  const pick = () => rnd(0, tiles.length - 1);
  const [seq, setSeq] = useState<number[]>(() => [pick(), pick()]);
  const [lit, setLit] = useState(-1), [mine, setMine] = useState(false);
  const st = useRef({pos: 0, best: 0, fails: 0, t0: 0});
  useEffect(() => { st.current.t0 = performance.now(); }, []);
  useEffect(() => {
    setMine(false);
    const timers: ReturnType<typeof setTimeout>[] = [];
    seq.forEach((v, i) => { timers.push(setTimeout(() => { setLit(v); beep('tap'); }, 800 + i * 850)); timers.push(setTimeout(() => setLit(-1), 800 + i * 850 + 550)); });
    timers.push(setTimeout(() => { st.current.pos = 0; setMine(true); }, 800 + seq.length * 850));
    return () => timers.forEach(clearTimeout);
  }, [seq]);
  const finish = () => { const s = st.current; onFinish({right: s.best, wrong: s.fails, ms: Math.round(performance.now() - s.t0), level: s.best}); };
  function tap(i: number) {
    const s = st.current;
    if (!mine) return;
    setLit(i); setTimeout(() => setLit(-1), 220);
    if (seq[s.pos] !== i) {
      // a second mistake ends the game; after the first a new row of the same length is shown
      beep('bad'); setMine(false);
      if (++s.fails >= 2) { setTimeout(finish, 600); return; }
      setTimeout(() => setSeq(seq.map(pick)), 900); return;
    }
    beep('tap');
    if (++s.pos < seq.length) return;
    beep('ok'); s.best = seq.length; setMine(false);
    if (seq.length >= 9) { setTimeout(finish, 600); return; }
    setTimeout(() => setSeq([...seq, pick()]), 700);
  }
  return <div className="iqround">
    <p className="iqhint">{ui(lang, mine ? 'turn' : 'watch')} <b>{seq.length}</b></p>
    <div className="iqgrid" style={grid(tiles.length === 4 ? 2 : 3, tiles.length, 220)}>
      {tiles.map((c, i) => <button key={i} type="button" className={'iqcell tile' + (lit === i ? ' lit' : '')} onPointerDown={() => tap(i)}><E c={c}/></button>)}
    </div>
  </div>;
}

// ───── «Tez ushla»: a star appears in one of nine cells; how fast it is pressed ─────
function Catch({age, onFinish}: {age: number; onFinish: (m: Metrics) => void}) {
  const TOTAL = 12, wait = by(age, [3500, 3000, 2500, 2200, 2000]);
  const [cell, setCell] = useState(-1), [shown, setShown] = useState(0);
  const st = useRef({hits: 0, wrong: 0, ms: 0, t0: 0, n: 0, last: -1, at: -1, timer: undefined as ReturnType<typeof setTimeout> | undefined});
  function spawn() {
    const s = st.current;
    if (s.n >= TOTAL) { onFinish({right: s.hits, wrong: s.wrong, ms: Math.round(s.ms)}); return; }
    s.timer = setTimeout(() => {
      let c = rnd(0, 8); if (c === s.last) c = (c + rnd(1, 8)) % 9;
      s.last = s.at = c; s.n++; s.t0 = performance.now(); setCell(c); setShown(s.n);
      // not pressed in time: a miss
      s.timer = setTimeout(() => { s.wrong++; s.at = -1; setCell(-1); spawn(); }, wait);
    }, rnd(500, 1300));
  }
  useEffect(() => { spawn(); return () => clearTimeout(st.current.timer); }, []);
  function tap(i: number) {
    const s = st.current;
    if (s.at < 0) return; // nothing to catch yet: an early tap is not counted
    if (i !== s.at) { s.wrong++; beep('bad'); return; }
    clearTimeout(s.timer); s.hits++; s.ms += performance.now() - s.t0; s.at = -1; beep('pop'); setCell(-1); spawn();
  }
  return <div className="iqround">
    <div className="iqdots">{Array.from({length: TOTAL}, (_, k) => <i key={k} className={k < shown - 1 || (k === shown - 1 && cell < 0) ? 'done' : k === shown - 1 ? 'now' : ''}/>)}</div>
    <div className="iqgrid" style={grid(3, 9, 200)}>
      {Array.from({length: 9}, (_, i) => <button key={i} type="button" className={'iqcell hole' + (cell === i ? ' star' : '')} onPointerDown={() => tap(i)}><E c={cell === i ? '⭐' : ''}/></button>)}
    </div>
  </div>;
}

/** One game at a level (1–5) from its start to its end. */
export function Game({game, lv, lang, onFinish}: {game: GameId; lv: number; lang: Lang; onFinish: (m: Metrics) => void}) {
  const age = lv + 2;
  if (game === 'pairs') return <Pairs age={age} lang={lang} onFinish={onFinish}/>;
  if (game === 'sequence') return <Sequence age={age} lang={lang} onFinish={onFinish}/>;
  if (game === 'catch') return <Catch age={age} onFinish={onFinish}/>;
  const rounds = ROUNDS[game];
  return <Rounds count={rounds.count} make={() => rounds.make(playAge(age), lang)} lang={lang} onFinish={onFinish}/>;
}
