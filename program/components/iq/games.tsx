'use client';
// The children's games of «IQ o'yinlar». Each game plays to its end and reports raw figures (right, wrong, time);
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
// the second fifteen: a shop's shelf, fish that all look to the left, groups of things, things that go together, heroes of the maze
const GROCERY = [...FOOD, ...THINGS.slice(0, 10)];
const FISH = [...'🐟🐠'];
const KINDS: Record<string, string[]> = {
  animals: [...'🐶🐱🐭🐰🦊🐻🐼🐯🦁🐮🐷🐸🐵🐘🦒🐴🐑🐐'], food: [...'🍞🧀🥚🍪🍰🍦🍕🍩🍭🥐🍎🍌🍇🍓🍉🥕🌽🍐'],
  transport: [...'🚗🚌🚀🚲🚂🚁🚜🚒🚑🚓⛵🚕🚚🛴🚤🚎🛵🚛'], clothes: [...'👕👖👗👟🧦🧤🧣👒👞👚🧥👢👠👔👘🎩'], plants: [...'🌳🌻🌹🌷🌵🌴🌲🍀🌼🌺🍁🌾🌱💐🍂🍄'],
  fruit: [...'🍎🍌🍇🍓🍉🍒🍋🍐🍑🥝🍍🍊'], veg: [...'🥕🌽🥦🍆🥒🍅🥔🥬🍠'], sweets: [...'🍪🍰🍦🍭🍩🍫🍬🧁🍯🍮'],
  birds: [...'🐔🐧🦉🦆🦅🦜🐦🐤🦢🦚'], sea: [...'🐟🐠🐡🦈🐙🐬🐳🦀🦐🦑'], insects: [...'🐝🦋🐞🐜🦗🐛🦟'],
};
const BROAD = ['animals', 'food', 'transport', 'clothes', 'plants'], FINE = ['fruit', 'veg', 'sweets', 'birds', 'sea', 'insects', 'transport', 'clothes', 'plants'];
const LINKS = [['🐝', '🍯'], ['🐔', '🥚'], ['🐮', '🥛'], ['🐰', '🥕'], ['🐭', '🧀'], ['🐶', '🦴'], ['🐵', '🍌'], ['🐱', '🧶'], ['🔑', '🚪'], ['🦶', '👟'], ['✋', '🧤'], ['🚗', '⛽'], ['⚽', '🥅'],
  ['🎣', '🐟'], ['🧼', '🚿'], ['😴', '🛌'], ['🥄', '🍲'], ['👓', '👀'], ['🎧', '👂'], ['🚒', '🔥'], ['🚑', '🏥'], ['🐘', '🥜'], ['🐫', '🌵'], ['🦉', '🌙'], ['🎄', '🎁'], ['📬', '💌']];
const HEROES = [['🐭', '🧀'], ['🐰', '🥕'], ['🐶', '🦴'], ['🐵', '🍌'], ['🐝', '🌻'], ['🚗', '🏠'], ['🚀', '🌙'], ['🐱', '🧶'], ['🐻', '🍯'], ['🐧', '🐟']];
const FIG_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00'];
const SHAPES: Record<string, React.CSSProperties> = {
  circle: {borderRadius: '50%'}, square: {borderRadius: '14%'}, triangle: {clipPath: 'polygon(50% 4%, 100% 96%, 0 96%)'}, diamond: {clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)'},
  star: {clipPath: 'polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)'},
};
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
type Round = {hint?: string; prompt?: ReactNode; study?: ReactNode; studyMs?: number; side?: ReactNode; options: Option[]; cols: number};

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
  const field = <div className="iqgrid" style={grid(round.cols, round.options.length, 210)}>
    {round.options.map(o => <button key={o.key} type="button" className={'iqcell' + (hit.includes(o.key) ? ' ok' : '') + (bad.includes(o.key) ? ' bad' : '')} onPointerDown={() => tap(o)}>{o.node}</button>)}
  </div>;
  if (studying) return <><p className="iqhint">{ui(lang, 'remember')}</p><div className="iqprompt">{round.study}</div></>;
  return <>
    {round.hint && <p className="iqhint">{round.hint}</p>}
    {round.prompt && <div className="iqprompt">{round.prompt}</div>}
    {round.side ? <div className="iqsides pair"><div>{round.side}</div><div>{field}</div></div> : field}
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

const still = (items: string[], cols: number, cls = '') => <div className="iqgrid still" style={grid(cols, items.length, 210)}>{items.map((c, i) => <div key={i} className="iqcell"><E c={c} cls={cls}/></div>)}</div>;
// a half of a picture: the picture is drawn whole and the window shows its left or right part
const Half = ({c, side}: {c: string; side: 'l' | 'r'}) => <svg className="iqhalf" viewBox={side === 'l' ? '0 0 50 100' : '50 0 50 100'}><text x="50" y="52" fontSize="76" textAnchor="middle" dominantBaseline="central">{c}</text></svg>;
// a figure of the table with an empty cell: a shape, a colour and how many
type Fig = {shape: string; color: string; n: number};
const figKey = (f: Fig) => f.shape + f.color + f.n;
const FigView = ({f}: {f: Fig}) => <span className={'iqfig n' + f.n}>{Array.from({length: f.n}, (_, i) => <i key={i} style={{background: f.color, ...SHAPES[f.shape]}}/>)}</span>;
// the rules of the table: what stands in row r, column c — [which shape, which colour, how many]
const RULES: Record<string, (r: number, c: number, n: number) => [number, number, number]> = {
  rows: (r, c) => [r, c, 1], columns: (r, c) => [c, r, 1], grows: (r, c) => [r, r, c + 1],
  turn: (r, c, n) => [(r + c) % n, r, 1], paint: (r, c, n) => [r, (r + c) % n, 1],
  both: (r, c, n) => [(r + c) % n, (r + 2 * c) % n, 1], three: (r, c, n) => [r, c, (r + c) % n + 1], threeTurn: (r, c, n) => [(r + c) % n, r, c + 1],
};

type Maker = {count: number; setup?: (age: number) => any; make: (age: number, lang: Lang, ctx: any) => Round};
const ROUNDS: Record<string, Maker> = {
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

  // ───── the second fifteen ─────
  // a list to buy is shown; then everything of the list is taken from the shelf
  basket: {count: 4, make: (age, lang) => {
    const k = by(age, [2, 2, 3, 4, 5]), size = by(age, [4, 6, 8, 10, 12]), list = deal('basket', GROCERY, k), shelf = shuffle([...list, ...deal('basket', GROCERY, size - k, list)]);
    return {study: <Row items={list} tail={<E c="🛒"/>}/>, studyMs: 1200 + k * 1100, hint: ui(lang, 'buy'), options: cells(shelf, c => list.includes(c), size > 8 ? 'small' : ''), cols: by(age, [2, 3, 4, 5, 4])};
  }},
  // pictures in their places; then one of them (two for the oldest) is another picture
  changed: {count: 5, make: (age, lang) => {
    const n = by(age, [3, 4, 6, 8, 9]), cols = by(age, [3, 2, 3, 4, 3]), k = age >= 7 ? 2 : 1;
    const before = deal('changed', ALL, n), spots = take(range(0, n - 1), k), fresh = deal('changed', ALL, k, before);
    return {study: still(before, cols), studyMs: 1500 + n * 700, hint: ui(lang, 'whatChanged'), options: cells(before.map((c, i) => (spots.includes(i) ? fresh[spots.indexOf(i)] : c)), (_, i) => spots.includes(i)), cols};
  }},
  // every animal got a present; then: what did this one get
  gift: {count: 5, make: (age, lang) => {
    const k = by(age, [2, 2, 3, 4, 5]), who = deal('gift-who', ANIMALS, k), what = deal('gift-what', [...TOYS, ...FOOD], k), ask = rnd(0, k - 1);
    const options = shuffle([...what, ...(age >= 6 ? deal('gift-what', [...TOYS, ...FOOD], 1, what) : [])]);
    return {study: <div className="iqgifts">{who.map((w, i) => <span key={i}><E c={w}/><E c={what[i]} cls="small"/></span>)}</div>, studyMs: 1500 + k * 1400, hint: ui(lang, 'whoseGift'),
      prompt: <Row items={[who[ask]]} tail={<E c="❓"/>}/>, options: cells(options, c => c === what[ask]), cols: options.length > 4 ? 3 : options.length};
  }},
  // where does the fish swim; for the older — the one in the middle, while its neighbours swim the other way
  fish: {count: 10, make: (age, lang) => {
    const n = by(age, [1, 3, 3, 5, 7]), right = Math.random() < 0.5, against = age >= 5 && draw('fish-against' + age, age >= 6 ? [true, true, false] : [true, false]), pic = draw('fish', FISH), mid = (n - 1) / 2;
    return {hint: ui(lang, n > 1 && age >= 5 ? 'middleFish' : 'whereFish'),
      prompt: <div className="iqrow">{Array.from({length: n}, (_, i) => <span key={i} className={'iqemoji' + (i === mid && age === 5 ? ' mid' : '')} style={(i === mid || !against ? right : !right) ? {transform: 'scaleX(-1)'} : undefined}>{pic}</span>)}</div>,
      options: [{key: 'l', node: <E c="⬅️"/>, ok: !right}, {key: 'r', node: <E c="➡️"/>, ok: right}], cols: 2};
  }},
  // two pictures side by side: what is different in the second one
  diff: {count: 4, make: (age, lang) => {
    const n = by(age, [4, 6, 9, 12, 16]), cols = by(age, [2, 3, 3, 4, 4]), k = by(age, [1, 1, 2, 3, 3]), spots = take(range(0, n - 1), k), cls = n > 9 ? 'small' : '';
    // the older ones get look-alike pictures, and a look-alike in place of the changed one
    const family = age >= 6 ? take(draw('diff-family', FAMILIES), 6) : [], first = age >= 6 ? Array.from({length: n}, () => one(family)) : deal('diff', ALL, n);
    const fresh = age >= 6 ? [] : deal('diff', ALL, k, first), second = first.map((c, i) => (!spots.includes(i) ? c : age >= 6 ? one(family.filter(x => x !== c)) : fresh[spots.indexOf(i)]));
    return {hint: ui(lang, 'findDiff'), side: still(first, cols, cls), options: cells(second, (_, i) => spots.includes(i), cls), cols};
  }},
  // a half of a picture: which half is its other one
  half: {count: 6, make: (age, lang) => {
    const n = by(age, [2, 3, 3, 4, 4]), picks = age >= 6 ? take(draw('half-family', FAMILIES.slice(0, 6)), n) : deal('half', [...ANIMALS, ...TOYS], n), target = one(picks), shown = age >= 5 && Math.random() < 0.5 ? 'r' : 'l', other = shown === 'l' ? 'r' : 'l';
    const gap = <span className="iqgap">?</span>;
    return {hint: ui(lang, 'otherHalf'), prompt: <div className="iqhalves">{shown === 'r' && gap}<Half c={target} side={shown}/>{shown === 'l' && gap}</div>,
      options: shuffle(picks).map((c, i) => ({key: String(i), node: <Half c={c} side={other}/>, ok: c === target})), cols: n};
  }},
  // a table of figures made by a rule; one cell is empty
  matrix: {count: 5, make: (age, lang) => {
    const n = age <= 4 ? 2 : 3, rule = draw('matrix-rule' + age, by(age, [['rows', 'columns'], ['rows', 'columns', 'grows'], ['rows', 'columns', 'grows'], ['turn', 'paint', 'grows'], ['both', 'three', 'threeTurn']]));
    const shapes = deal('matrix-shape', Object.keys(SHAPES), n), colors = deal('matrix-color', FIG_COLORS, n);
    const table: Fig[] = Array.from({length: n * n}, (_, i) => { const [s, c, k] = RULES[rule](Math.floor(i / n), i % n, n); return {shape: shapes[s], color: colors[c], n: k}; });
    const gone = age >= 6 ? rnd(0, n * n - 1) : n * n - 1, answer = table[gone], counts = table.some(f => f.n > 1) ? range(1, n) : [1];
    // wrong answers differ from the right one in as little as can be: another colour, another shape, another number
    const far = (f: Fig) => Number(f.shape !== answer.shape) + Number(f.color !== answer.color) + Number(f.n !== answer.n);
    const wrong = shuffle(shapes.flatMap(shape => colors.flatMap(color => counts.map(k => ({shape, color, n: k})))).filter(f => far(f) > 0)).sort((a, b) => far(a) - far(b)).slice(0, by(age, [1, 2, 3, 3, 5]));
    const options = shuffle([answer, ...wrong]);
    return {hint: ui(lang, 'fillCell'), prompt: <div className="iqmatrix" style={{gridTemplateColumns: `repeat(${n}, auto)`}}>{table.map((f, i) => <span key={i} className={i === gone ? 'gone' : ''}>{i === gone ? '?' : <FigView f={f}/>}</span>)}</div>,
      options: options.map((f, i) => ({key: String(i), node: <FigView f={f}/>, ok: figKey(f) === figKey(answer)})), cols: options.length};
  }},
  // boxes of groups (animals, food, transport …): which box is the picture for. The boxes stay for the whole game.
  sort: {count: 10, setup: age => deal('sort-kinds' + (age >= 6), age >= 6 ? FINE : BROAD, by(age, [2, 2, 3, 4, 5])).map(kind => ({kind, label: deal('sort-label-' + kind, KINDS[kind], 2)})),
    make: (age, lang, boxes: {kind: string; label: string[]}[]) => {
      const at = draw('sort-turn' + boxes.length, range(0, boxes.length - 1)), box = boxes[at], pic = deal('sort-' + box.kind, KINDS[box.kind], 1, box.label)[0];
      return {hint: ui(lang, 'whichGroup'), prompt: <E c={pic}/>, options: boxes.map((b, i) => ({key: String(i), node: <span className="iqbasket">{b.label.map(c => <E key={c} c={c} cls="small"/>)}</span>, ok: i === at})), cols: boxes.length};
    }},
  // pictures to add (for the older also to take away); the oldest count with numbers
  math: {count: 6, make: (age, lang) => {
    const total = draw('math-total' + age, range(2, by(age, [3, 5, 7, 10, 12]))), b = rnd(1, total - 1), minus = age >= 6 && Math.random() < 0.5, pic = draw('math-picture', [...THINGS, ...FOOD]);
    const answer = minus ? total - b : total, numbers = [...new Set([answer, answer + 1, answer > 1 ? answer - 1 : answer + 2, ...(age >= 7 ? [answer + 2] : [])])].sort((x, y) => x - y);
    const group = (k: number) => (age >= 7 ? <span className="iqnumber">{k}</span> : <span className="iqbox sum">{Array.from({length: k}, (_, i) => <span key={i}>{pic}</span>)}</span>);
    return {hint: ui(lang, 'howMuch'), prompt: <div className="iqsum">{group(minus ? total : total - b)}<b>{minus ? '−' : '+'}</b>{group(b)}<b>=</b><b className="ask">?</b></div>,
      options: numbers.map(v => ({key: String(v), node: <span className="iqnumber">{v}</span>, ok: v === answer})), cols: numbers.length};
  }},
  // things that go together: a bee and honey, a key and a door
  link: {count: 6, make: (age, lang) => {
    const pairs = deal('link', LINKS, by(age, [2, 3, 3, 4, 5])), back = age >= 6 && Math.random() < 0.5, side = (p: string[], asked: boolean) => p[asked === back ? 1 : 0];
    return {hint: ui(lang, 'goesWith'), prompt: <Row items={[side(pairs[0], true)]} tail={<><b className="iqarrow">→</b><E c="❓"/></>}/>,
      options: cells(shuffle(pairs.map(p => side(p, false))), c => c === side(pairs[0], false)), cols: pairs.length};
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

type Own = {age: number; lang: Lang; onFinish: (m: Metrics) => void};
/** False once the game left the screen: a late timer must not report a game nobody is playing. */
const useAlive = () => { const alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []); return alive; };
const Dots = ({count, at}: {count: number; at: number}) => <div className="iqdots">{Array.from({length: count}, (_, k) => <i key={k} className={k < at ? 'done' : k === at ? 'now' : ''}/>)}</div>;

// ───── «Sharlarni yor»: balloons fly up; only those with the shown picture are to be popped before they fly away ─────
type Balloon = {id: number; lane: number; pic: string; color: string};
function Balloons({age, lang, onFinish}: Own) {
  const TARGETS = 10, LANES = 6, rise = by(age, [7500, 6500, 5600, 4800, 4200]), gap = by(age, [1500, 1300, 1100, 950, 800]), share = by(age, [0.65, 0.6, 0.5, 0.45, 0.4]);
  // the older ones get look-alike pictures on the balloons
  const [pics] = useState(() => (age >= 6 ? take(draw('balloons-family', FAMILIES), 5) : deal('balloons', ALL, 5)));
  const [list, setList] = useState<Balloon[]>([]), [hit, setHit] = useState<number[]>([]), [bad, setBad] = useState<number[]>([]), [got, setGot] = useState(0);
  const st = useRef({id: 0, targets: 0, plain: 0, lane: -1, hits: 0, wrong: 0, ms: 0, over: false, live: new Map<number, {born: number; target: boolean; hit: boolean}>()});
  const alive = useAlive();
  useEffect(() => {
    const s = st.current;
    const timer = setInterval(() => {
      if (s.targets >= TARGETS) { clearInterval(timer); return; }
      const target = s.plain >= 3 || Math.random() < share;
      if (target) { s.targets++; s.plain = 0; } else s.plain++;
      let lane = rnd(0, LANES - 1); if (lane === s.lane) lane = (lane + rnd(1, LANES - 1)) % LANES;
      s.lane = lane;
      const id = ++s.id; s.live.set(id, {born: performance.now(), target, hit: false});
      setList(l => [...l, {id, lane, pic: target ? pics[0] : one(pics.slice(1)), color: one(COLORS.slice(0, 7))}]);
    }, gap);
    return () => clearInterval(timer);
  }, []);
  function gone(id: number) {
    const s = st.current, b = s.live.get(id);
    if (!b || !alive.current) return;
    s.live.delete(id);
    if (b.target && !b.hit) s.wrong++; // it flew away
    setList(l => l.filter(x => x.id !== id));
    if (!s.over && s.targets >= TARGETS && s.live.size === 0) { s.over = true; onFinish({right: s.hits, wrong: s.wrong, ms: Math.round(s.ms)}); }
  }
  function tap(b: Balloon) {
    const s = st.current, live = s.live.get(b.id);
    if (!live || live.hit) return;
    if (b.pic !== pics[0]) { if (!bad.includes(b.id)) { s.wrong++; beep('bad'); setBad(x => [...x, b.id]); } return; }
    live.hit = true; s.hits++; s.ms += performance.now() - live.born; beep('pop'); setHit(x => [...x, b.id]); setGot(s.hits);
    setTimeout(() => gone(b.id), 220);
  }
  return <div className="iqround">
    <p className="iqhint">{ui(lang, 'popOnly')} <span className="iqwant"><E c={pics[0]} cls="small"/></span> <small>⭐ {got}</small></p>
    <div className="iqsky">{list.map(b => <div key={b.id} className="iqballoon" style={{left: `${(b.lane + 0.5) * 100 / LANES}%`, animationDuration: rise + 'ms'}} onAnimationEnd={e => { if (e.animationName === 'iqrise') gone(b.id); }}>
      <button type="button" className={'iqbubble' + (hit.includes(b.id) ? ' pop' : '') + (bad.includes(b.id) ? ' bad' : '')} style={{background: b.color}} onPointerDown={() => tap(b)}><E c={b.pic} cls="small"/></button>
    </div>)}</div>
  </div>;
}

// ───── «Tartib bilan bos»: numbers lie about the field; they are pressed in their order (the older ones — the second field from the end) ─────
function Trail({age, lang, onFinish}: Own) {
  const n = by(age, [3, 4, 6, 8, 10]), cols = by(age, [3, 3, 4, 5, 5]), rows = by(age, [2, 2, 3, 3, 4]), FIELDS = 2;
  const place = () => take(range(0, cols * rows - 1), n).map((spot, i) => ({n: i + 1, x: ((spot % cols) + 0.5 + (Math.random() - 0.5) * 0.4) / cols * 100, y: (Math.floor(spot / cols) + 0.5 + (Math.random() - 0.5) * 0.4) / rows * 100}));
  const [round, setRound] = useState(0), [dots, setDots] = useState(place), [done, setDone] = useState<number[]>([]), [bad, setBad] = useState(0);
  const back = age >= 6 && round === 1;
  const st = useRef({right: 0, wrong: 0, ms: 0, t0: 0, busy: false}), alive = useAlive();
  useEffect(() => { st.current.t0 = performance.now(); st.current.busy = false; }, [round]);
  function tap(v: number) {
    const s = st.current;
    if (s.busy || done.includes(v)) return;
    if (v !== (back ? n - done.length : done.length + 1)) { s.wrong++; beep('bad'); setBad(v); setTimeout(() => alive.current && setBad(0), 350); return; }
    beep('tap'); s.right++;
    const now = [...done, v]; setDone(now);
    if (now.length < n) return;
    s.busy = true; s.ms += performance.now() - s.t0; beep('ok');
    setTimeout(() => {
      if (!alive.current) return;
      if (round + 1 >= FIELDS) onFinish({right: s.right, wrong: s.wrong, ms: Math.round(s.ms)});
      else { setDots(place()); setDone([]); setRound(round + 1); }
    }, 700);
  }
  return <div className="iqround">
    <Dots count={FIELDS} at={round}/>
    <p className="iqhint">{ui(lang, back ? 'backOrder' : 'inOrder')} <b className="iqway">{back ? `${n} → 1` : `1 → ${n}`}</b></p>
    <div className="iqfield">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points={done.map(v => dots[v - 1].x + ',' + dots[v - 1].y).join(' ')}/></svg>
      {dots.map(d => <button key={round + ':' + d.n} type="button" className={'iqdot' + (done.includes(d.n) ? ' ok' : '') + (bad === d.n ? ' bad' : '')} style={{left: d.x + '%', top: d.y + '%'}} onPointerDown={() => tap(d.n)}>
        <b>{d.n}</b>{age <= 4 && <small>{'●'.repeat(d.n)}</small>}</button>)}
    </div>
  </div>;
}

// ───── «Quyon qayerda?»: a rabbit hides under a hat, the hats change places; under which one is it now ─────
function Cups({age, lang, onFinish}: Own) {
  const k = by(age, [3, 3, 3, 4, 5]), swaps = by(age, [2, 3, 5, 6, 8]), speed = by(age, [900, 750, 600, 480, 400]), GAMES_N = 5;
  const [round, setRound] = useState(0), [slots, setSlots] = useState(() => range(0, k - 1)), [bunny, setBunny] = useState(() => rnd(0, k - 1));
  const [phase, setPhase] = useState<'show' | 'mix' | 'pick' | 'reveal'>('show'), [up, setUp] = useState<number[]>([]), [move, setMove] = useState<{a: number; b: number; i: number} | null>(null);
  const st = useRef({right: 0, wrong: 0, ms: 0, t0: 0}), alive = useAlive();
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [], later = (ms: number, f: () => void) => timers.push(setTimeout(f, ms));
    setPhase('show'); setUp([bunny]); setMove(null);
    later(1500, () => setUp([]));
    for (let i = 0; i < swaps; i++) later(2000 + i * (speed + 140), () => {
      // the hat with the rabbit moves more often than the others, or there would be nothing to follow
      const a = Math.random() < 0.65 ? bunny : rnd(0, k - 1), b = (a + rnd(1, k - 1)) % k;
      setPhase('mix'); setMove({a, b, i});
      setSlots(old => { const now = [...old]; [now[a], now[b]] = [now[b], now[a]]; return now; });
    });
    later(2000 + swaps * (speed + 140), () => { setMove(null); setPhase('pick'); st.current.t0 = performance.now(); });
    return () => timers.forEach(clearTimeout);
  }, [round]);
  function pick(h: number) {
    const s = st.current;
    if (phase !== 'pick') return;
    s.ms += performance.now() - s.t0;
    if (h === bunny) { s.right++; beep('ok'); } else { s.wrong++; beep('bad'); }
    setPhase('reveal'); setUp(h === bunny ? [h] : [h, bunny]);
    setTimeout(() => {
      if (!alive.current) return;
      if (round + 1 >= GAMES_N) onFinish({right: s.right, wrong: s.wrong, ms: Math.round(s.ms)});
      else { setUp([]); setBunny(rnd(0, k - 1)); setRound(round + 1); }
    }, 1400);
  }
  return <div className="iqround">
    <Dots count={GAMES_N} at={round}/>
    <p className="iqhint">{ui(lang, phase === 'pick' || phase === 'reveal' ? 'findHat' : 'watchHat')}</p>
    <div className={'iqhats ' + phase} style={{width: k * 190}}>
      {range(0, k - 1).map(h => <div key={h} className="iqhat" style={{left: `${slots[h] * 100 / k}%`, width: `${100 / k}%`, transitionDuration: speed + 'ms'}}>
        {up.includes(h) && h === bunny && <span className="iqrabbit">🐰</span>}
        {/* one hat goes over, the other under: hats that passed through each other could not be told apart */}
        <button type="button" className={'iqhatcap' + (up.includes(h) ? ' up' : '')} style={move && (move.a === h || move.b === h) ? {animation: `iqhop${move.a === h ? 'u' : 'd'}${move.i % 2} ${speed}ms ease-in-out`} : undefined} onPointerDown={() => pick(h)}>🎩</button>
      </div>)}
    </div>
  </div>;
}

// ───── «Labirint»: the hero is led to its prize, a step at a time ─────
const WAYS = (n: number) => [[-n, 1, 4], [1, 2, 8], [n, 4, 1], [-1, 8, 2]] as const;
/** A maze with one way between any two cells. open: the open sides of every cell (1 up, 2 right, 4 down, 8 left). */
function mazeOf(n: number) {
  const open: number[] = Array(n * n).fill(0), seen = new Set([0]), stack = [0], ways = WAYS(n);
  const inside = (i: number, d: number) => i + d >= 0 && i + d < n * n && (d === 1 ? (i + 1) % n !== 0 : d === -1 ? i % n !== 0 : true);
  while (stack.length) {
    const i = stack[stack.length - 1], next = shuffle(ways).find(([d]) => inside(i, d) && !seen.has(i + d));
    if (!next) { stack.pop(); continue; }
    open[i] |= next[1]; open[i + next[0]] |= next[2]; seen.add(i + next[0]); stack.push(i + next[0]);
  }
  // from a corner to the cell that is farthest from it
  const from = one([0, n - 1, n * (n - 1), n * n - 1]), far: number[] = Array(n * n).fill(-1), queue = [from];
  far[from] = 0;
  while (queue.length) { const i = queue.shift()!; for (const [d, side] of ways) if (open[i] & side && far[i + d] < 0) { far[i + d] = far[i] + 1; queue.push(i + d); } }
  const steps = Math.max(...far);
  return {open, from, to: far.indexOf(steps), steps};
}
function Maze({age, lang, onFinish}: Own) {
  const n = by(age, [3, 4, 5, 6, 7]), MAZES = age <= 4 ? 3 : 2, ways = WAYS(n);
  const [round, setRound] = useState(0), [maze, setMaze] = useState(() => mazeOf(n)), [at, setAt] = useState(maze.from), [path, setPath] = useState<number[]>([]), [pair, setPair] = useState(() => draw('maze', HEROES));
  const st = useRef({right: 0, wrong: 0, ms: 0, t0: 0, steps: 0, busy: false}), alive = useAlive();
  useEffect(() => { st.current.t0 = performance.now(); }, [round]);
  const canGo = (to: number) => ways.some(([d, side]) => at + d === to && Boolean(maze.open[at] & side));
  function go(to: number) {
    const s = st.current;
    if (s.busy || !canGo(to)) return;
    s.steps++; beep('tap'); setPath([...path, at]); setAt(to);
    if (to !== maze.to) return;
    // steps beyond the shortest way are the mistakes
    s.busy = true; s.ms += performance.now() - s.t0; s.right += maze.steps; s.wrong += s.steps - maze.steps; s.steps = 0; beep('ok');
    setTimeout(() => {
      if (!alive.current) return;
      if (round + 1 >= MAZES) { onFinish({right: s.right, wrong: s.wrong, ms: Math.round(s.ms)}); return; }
      const next = mazeOf(n); setMaze(next); setAt(next.from); setPath([]); setPair(draw('maze', HEROES)); s.busy = false; setRound(round + 1);
    }, 900);
  }
  // the arrows of a keyboard walk too
  const walk = useRef((d: number) => {}); walk.current = d => go(at + d);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { const d = ({ArrowUp: -n, ArrowRight: 1, ArrowDown: n, ArrowLeft: -1} as Record<string, number>)[e.key]; if (d) { e.preventDefault(); walk.current(d); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return <div className="iqround">
    <Dots count={MAZES} at={round}/>
    <p className="iqhint"><E c={pair[0]} cls="small"/> <b className="iqarrow">→</b> <E c={pair[1]} cls="small"/></p>
    <div className="iqmaze" style={{gridTemplateColumns: `repeat(${n}, auto)`, '--rows': n} as React.CSSProperties}>
      {maze.open.map((o, i) => <button key={i} type="button" className={'iqstep' + (o & 1 ? '' : ' wt') + (o & 2 ? '' : ' wr') + (o & 4 ? '' : ' wb') + (o & 8 ? '' : ' wl') + (i === at ? ' at' : '') + (i === maze.to ? ' goal' : '') + (canGo(i) ? ' can' : '')}
        onPointerDown={() => go(i)}>{i === at ? pair[0] : i === maze.to ? pair[1] : path.includes(i) ? <i/> : null}</button>)}
    </div>
  </div>;
}

// ───── «Rasmni yig'»: a picture cut into pieces that stand in wrong places; two pressed pieces change places ─────
function Puzzle({age, lang, onFinish}: Own) {
  const cols = by(age, [2, 3, 3, 4, 4]), rows = by(age, [2, 2, 3, 3, 4]), n = cols * rows, W = cols * 100, H = rows * 100;
  const [scene] = useState(() => ({big: draw('puzzle', ANIMALS), corners: deal('puzzle-corner', THINGS, 4), sky: draw('puzzle-sky', ['#bfe6ff', '#ffe2b8', '#d9ccff', '#ffd6e4'])}));
  // order[place] = the piece standing there; at the start no piece is in its place
  const [order, setOrder] = useState(() => { for (;;) { const o = shuffle(range(0, n - 1)); if (o.every((piece, place) => piece !== place)) return o; } });
  const [chosen, setChosen] = useState(-1), [solved, setSolved] = useState(false);
  // the older ones see the whole picture only for a moment
  const [sample, setSample] = useState(true);
  const st = useRef({swaps: 0, need: 0, t0: 0}), alive = useAlive();
  useEffect(() => {
    // the fewest swaps that put everything in place: the pieces less the rings they stand in
    const seen = new Set<number>(); let rings = 0;
    for (let i = 0; i < n; i++) if (!seen.has(i)) { rings++; for (let j = i; !seen.has(j); j = order[j]) seen.add(j); }
    st.current.need = n - rings; st.current.t0 = performance.now();
    if (age < 6) return;
    const t = setTimeout(() => setSample(false), 4000);
    return () => clearTimeout(t);
  }, []);
  function tap(place: number) {
    const s = st.current;
    if (solved) return;
    if (chosen < 0 || chosen === place) { beep('tap'); setChosen(chosen === place ? -1 : place); return; }
    const now = [...order]; [now[chosen], now[place]] = [now[place], now[chosen]];
    s.swaps++; beep('flip'); setOrder(now); setChosen(-1);
    if (!now.every((piece, i) => piece === i)) return;
    setSolved(true); beep('ok');
    const ms = Math.round(performance.now() - s.t0);
    setTimeout(() => alive.current && onFinish({right: n, wrong: Math.max(0, s.swaps - s.need), ms}), 1100);
  }
  const picture = <>
    <rect width={W} height={H} fill={scene.sky}/><rect y={H * 0.72} width={W} height={H * 0.28} fill="#b7e3a1"/>
    <text x={W / 2} y={H / 2} fontSize={Math.min(W, H) * 0.7} textAnchor="middle" dominantBaseline="central">{scene.big}</text>
    {scene.corners.map((c, i) => <text key={i} x={i % 2 ? W - 34 : 34} y={i < 2 ? 36 : H - 32} fontSize="44" textAnchor="middle" dominantBaseline="central">{c}</text>)}
    <rect x="3" y="3" width={W - 6} height={H - 6} fill="none" stroke="#ffffffcc" strokeWidth="6"/>
  </>;
  return <div className="iqround">
    <p className="iqhint">{ui(lang, 'makePicture')}</p>
    <div className="iqsides puzzle">
      {sample && !solved && <div className="iqsample"><small>{ui(lang, 'sample')}</small><svg viewBox={`0 0 ${W} ${H}`}>{picture}</svg></div>}
      <div className={'iqpuzzle' + (solved ? ' solved' : '')} style={{gridTemplateColumns: `repeat(${cols}, auto)`, '--rows': rows} as React.CSSProperties}>
        {order.map((piece, place) => <button key={place} type="button" data-piece={piece} className={'iqpiece' + (chosen === place ? ' chosen' : '')} onPointerDown={() => tap(place)}>
          <svg viewBox={`${(piece % cols) * 100} ${Math.floor(piece / cols) * 100} 100 100`}>{picture}</svg></button>)}
      </div>
    </div>
  </div>;
}

function RoundGame({game, age, lang, onFinish}: Own & {game: string}) {
  const rounds = ROUNDS[game];
  const [ctx] = useState(() => rounds.setup?.(age));
  return <Rounds count={rounds.count} make={() => rounds.make(age, lang, ctx)} lang={lang} onFinish={onFinish}/>;
}
const OWN: Partial<Record<GameId, (p: Own) => ReactNode>> = {pairs: Pairs, sequence: Sequence, catch: Catch, balloons: Balloons, trail: Trail, cups: Cups, maze: Maze, puzzle: Puzzle};
/** One game at a level (1–5) from its start to its end. */
export function Game({game, lv, lang, onFinish}: {game: GameId; lv: number; lang: Lang; onFinish: (m: Metrics) => void}) {
  const age = playAge(lv + 2), Own = OWN[game];
  return Own ? <Own age={age} lang={lang} onFinish={onFinish}/> : <RoundGame game={game} age={age} lang={lang} onFinish={onFinish}/>;
}
/** One thing of a list in its turn: nothing comes again until all the others were given (the games of the IQ test). */
export const inTurn = <T,>(key: string, items: readonly T[], skip: readonly T[] = []) => deal(key, items, 1, skip)[0];
