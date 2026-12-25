'use client';
// The children's screen of «IQ o'yinlar»: it covers the whole window (the child cannot wander into the program), shows the
// games as big pictures, runs one game at a chosen level or the IQ test (five games in a row at the level of the age, other
// games every time) and
// hands every finished game to its owner — the CRM page saves it for the child, the stand-alone page keeps it on the device.
import {useEffect, useRef, useState} from 'react';
import {ABILITIES, GAMES, LEVELS, PASS, ageLevel, gameOf, scoreOf, stars, testGames, type GameId, type Metrics} from '../../lib/iq';
import {gameHow, gameName, ui, type Lang} from '../../lib/iq-text';
import {Game, beep, inTurn, setSound, soundOn} from './games';

export type Played = Metrics & {game: GameId; score: number; lv: number};

/** Leaving needs a long press, so that a child does not close the game by chance. */
function HoldButton({label, onHold}: {label: string; onHold: () => void}) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [down, setDown] = useState(false);
  const stop = () => { clearTimeout(timer.current); setDown(false); };
  useEffect(() => stop, []);
  return <button type="button" className={'iqhold' + (down ? ' down' : '')} onPointerDown={() => { setDown(true); timer.current = setTimeout(() => { setDown(false); onHold(); }, 1200); }}
    onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}>✕ <span>{label}</span></button>;
}
const Stars = ({n}: {n: number}) => <span className="iqstars">{[1, 2, 3].map(k => <i key={k} className={k <= n ? 'on' : ''}>★</i>)}</span>;

/**
 * levels: the level open to the child in every game (lib/iq.ts levelsOf); three stars at it open the next one.
 * The age can be chosen on the screen (user 25.12: «yoshini tanlab ham qilaylik»): it sets the level the games start at and
 * the level of the IQ test. onAge: the owner takes the chosen age as the player's own (a guest, a player of the stand-alone
 * page); without it the points are still counted for the child's real age — an easier level then gives fewer points.
 */
export function IqPlay({name, age, lang: first, levels, onPlayed, onClose, onLang, onAge}: {name: string; age: number; lang: Lang; levels: Record<string, number>; onPlayed: (p: Played) => void; onClose: () => void; onLang?: (l: Lang) => void; onAge?: (age: number) => void}) {
  const [asAge, setAsAge] = useState(age);
  // Uzbek or Russian is switched right on the children's screen (user 25.12: «ruscha, o'zbekcha yozilsin»)
  const [lang, setLang] = useState<Lang>(first);
  const [screen, setScreen] = useState<'menu' | 'intro' | 'play' | 'end' | 'summary'>('menu');
  const [queue, setQueue] = useState<GameId[]>([]), [at, setAt] = useState(0), [round, setRound] = useState(0);
  const [results, setResults] = useState<Played[]>([]);
  const [sound, setSoundOn] = useState(soundOn);
  const [mine, setOpen] = useState(levels), [lv, setLv] = useState(1), [opened, setOpened] = useState(0);
  // the levels of the chosen age are open too
  const open: Record<string, number> = Object.fromEntries(GAMES.map(g => [g.id, Math.max(mine[g.id] ?? 1, ageLevel(asAge))]));
  const game = queue[at], test = queue.length > 1;
  useEffect(() => {
    document.body.classList.add('iqplaying');
    return () => { document.body.classList.remove('iqplaying'); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []);
  // the test is the same for every child of the age: always at the level of the age
  const start = (games: GameId[]) => { setQueue(games); setAt(0); setResults([]); setLv(games.length > 1 || asAge !== age ? ageLevel(asAge) : open[games[0]]); setScreen('intro'); };
  function begin(level = lv) {
    // the whole screen, where the browser lets (a tablet or the kindergarten's computer)
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
    beep('start'); setLv(level); setRound(round + 1); setScreen('play');
  }
  function finished(m: Metrics) {
    const p: Played = {...m, game, lv, score: scoreOf(game, age, m, lv)};
    const next = !test && p.score >= PASS && lv === (open[game] ?? 1) && lv < LEVELS ? lv + 1 : 0;
    if (next) setOpen({...mine, [game]: next});
    beep(next ? 'level' : 'win'); setOpened(next); setResults([...results, p]); onPlayed(p); setScreen('end');
  }
  const last = results[results.length - 1];
  const word = (score: number) => ui(lang, stars(score) === 3 ? 'great' : stars(score) === 2 ? 'good' : 'train');
  return <div className="iqstage">
    <header className="iqbar">
      <strong>{screen === 'menu' ? '🧠 ' + ui(lang, 'games') : gameOf(game)?.icon + ' ' + gameName(lang, game)}{screen !== 'menu' && screen !== 'summary' ? ` · ${lv}-${ui(lang, 'level')}` : ''}{test && screen !== 'summary' ? ` · ${at + 1} ${ui(lang, 'of')} ${queue.length}` : ''}</strong>
      <span className="iqwho">{name} · {asAge} {ui(lang, 'age')}</span>
      <span className="iqlang">{(['uz', 'ru'] as Lang[]).map(l => <button key={l} type="button" className={l === lang ? 'on' : ''} onClick={() => { setLang(l); onLang?.(l); }}>{l.toUpperCase()}</button>)}</span>
      <button type="button" className="iqsound" title={ui(lang, 'sound')} aria-pressed={sound} onClick={() => { setSound(!sound); setSoundOn(!sound); }}>{sound ? '🔊' : '🔇'}</button>
      <HoldButton label={ui(lang, 'hold')} onHold={() => (screen === 'menu' ? onClose() : setScreen('menu'))}/>
    </header>
    <main className="iqmain">
      {screen === 'menu' && <div className="iqmenu">
        <div className="iqages"><span>{ui(lang, 'pickAge')}:</span>{[3, 4, 5, 6, 7].map(a => <button key={a} type="button" className={a === asAge ? 'on' : ''} onClick={() => { setAsAge(a); onAge?.(a); }}>{a}</button>)}</div>
        <button type="button" className="iqtest" onClick={() => start(testGames(inTurn))}><b>🏆 {ui(lang, 'test')}</b><span>{ui(lang, 'testHint')}</span></button>
        {ABILITIES.map(a => <section key={a} className={'iqability ' + a}>
          <h3>{ui(lang, a)}</h3>
          <div>{GAMES.filter(g => g.ability === a).map(g => <button key={g.id} type="button" className="iqtile" onClick={() => start([g.id])}><i>{g.icon}</i><span>{gameName(lang, g.id)}</span>
            <small>{'●'.repeat(open[g.id] ?? 1)}{'○'.repeat(LEVELS - (open[g.id] ?? 1))} {open[g.id] ?? 1}-{ui(lang, 'level')}</small></button>)}</div>
        </section>)}
      </div>}
      {screen === 'intro' && <div className="iqcard">
        <i className="iqbig">{gameOf(game)?.icon}</i><h2>{gameName(lang, game)}</h2><p>{gameHow(lang, game)}</p>
        {!test && <div className="iqlevels"><span>{ui(lang, 'chooseLevel')}:</span>{Array.from({length: LEVELS}, (_, k) => k + 1).map(k =>
          <button key={k} type="button" className={k === lv ? 'on' : ''} disabled={k > (open[game] ?? 1)} onClick={() => setLv(k)}>{k > (open[game] ?? 1) ? '🔒' : k}</button>)}</div>}
        <button type="button" className="iqgo" onClick={() => begin()}>▶ {ui(lang, 'start')}</button>
      </div>}
      {screen === 'play' && <Game key={game + ':' + round} game={game} lv={lv} lang={lang} onFinish={finished}/>}
      {screen === 'end' && last && <div className="iqcard">
        <i className="iqbig">🎉</i><Stars n={stars(last.score)}/><h2>{word(last.score)}</h2><p>{last.score} {ui(lang, 'points')}</p>
        {opened > 0 && <p className="iqopened">🔓 {ui(lang, 'newLevel')} <b>{opened}-{ui(lang, 'level')}</b></p>}
        {test
          ? <button type="button" className="iqgo" onClick={() => { if (at + 1 < queue.length) { setAt(at + 1); setScreen('intro'); } else setScreen('summary'); }}>▶ {ui(lang, at + 1 < queue.length ? 'next' : 'finish')}</button>
          : <div className="iqbuttons">{opened > 0
              ? <button type="button" className="iqgo" onClick={() => begin(opened)}>▶ {ui(lang, 'nextLevel')}</button>
              : <button type="button" className="iqgo" onClick={() => begin()}>↻ {ui(lang, 'again')}</button>}
            <button type="button" className="iqgo light" onClick={() => setScreen('menu')}>{ui(lang, 'games')}</button></div>}
      </div>}
      {screen === 'summary' && <div className="iqcard">
        <i className="iqbig">🏆</i><h2>{ui(lang, 'testDone')}</h2>
        <ul className="iqsummary">{results.map(r => <li key={r.game}><span>{gameOf(r.game)?.icon} {gameName(lang, r.game)}</span><Stars n={stars(r.score)}/><b>{r.score}</b></li>)}</ul>
        <button type="button" className="iqgo" onClick={() => setScreen('menu')}>{ui(lang, 'finish')}</button>
      </div>}
    </main>
  </div>;
}
