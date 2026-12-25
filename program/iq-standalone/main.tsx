// «Namuna IQ» on its own: the same children's games as a web page (/iq/index.html) and inside the Windows program
// (NamunaIQ.exe opens this page). No sign-in and no kindergarten data: the players and their results are kept on the device
// (the browser's storage). Built into one file by scripts/build-iq.mjs.
import {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ABILITIES, addIq, latestIq, levelsOf, playAge, profileOf, type IqRow} from '../lib/iq';
import {ui, type Lang} from '../lib/iq-text';
import {IqPlay} from '../components/iq/play';

type Player = {id: string; name: string; age: number};
type Saved = {lang: Lang; players: Player[]; rows: IqRow[]};
const KEY = 'namuna-iq-v1';
const load = (): Saved => { try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && Array.isArray(j.players) && Array.isArray(j.rows)) return {lang: j.lang === 'ru' ? 'ru' : 'uz', players: j.players, rows: j.rows}; } catch { /* a fresh start */ } return {lang: 'uz', players: [], rows: []}; };
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const W: Record<string, Record<Lang, string>> = {
  title: {uz: 'Namuna IQ — bolalar uchun o‘yinlar', ru: 'Namuna IQ — игры для детей'},
  sub: {uz: 'Xotira, chaqqonlik, ko‘z sezgirligi va mantiq uchun 14 ta o‘yin, har birida 5 daraja. 3–7 yosh.', ru: '14 игр на память, скорость, внимание и логику, в каждой 5 уровней. 3–7 лет.'},
  who: {uz: 'Kim o‘ynaydi?', ru: 'Кто играет?'}, name: {uz: 'Bolaning ismi', ru: 'Имя ребёнка'}, age: {uz: 'Yoshi', ru: 'Возраст'}, add: {uz: 'Qo‘shish', ru: 'Добавить'},
  none: {uz: 'Ismni yozing, yoshini tanlang va «Qo‘shish»ni bosing', ru: 'Напишите имя, выберите возраст и нажмите «Добавить»'},
  index: {uz: 'IQ ko‘rsatkich', ru: 'IQ-индекс'}, plays: {uz: 'o‘yin', ru: 'игр'}, remove: {uz: 'O‘chirish', ru: 'Удалить'},
  sure: {uz: 'ning natijalari o‘chirilsinmi?', ru: ': удалить игрока и его результаты?'},
  note: {uz: 'IQ ko‘rsatkich — o‘yin natijasi: bola o‘z tengdoshlari bilan solishtiriladi (100 — o‘rtacha). Kamida uch yo‘nalishda o‘ynagach chiqadi. Bu tibbiy test emas. Natijalar shu qurilmada saqlanadi.',
    ru: 'IQ-индекс — игровой показатель: сравнение с ровесниками (100 — средний). Появляется после игр минимум в трёх способностях. Это не медицинский тест. Результаты хранятся на этом устройстве.'},
  exit: {uz: 'Dasturdan chiqish', ru: 'Выйти из программы'},
};

function App() {
  const [data, setData] = useState(load);
  const [name, setName] = useState(''), [age, setAge] = useState(5);
  const [player, setPlayer] = useState<Player | null>(null);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage is full or closed */ } }, [data]);
  const {lang} = data, w = (k: string) => W[k][lang], day = today(), latest = latestIq(data.rows, day);
  function add() {
    const n = name.trim().slice(0, 40);
    if (!n) return;
    setData({...data, players: [...data.players, {id: Date.now().toString(36), name: n, age}]}); setName('');
  }
  return <div className="solo">
    <header><h1>🧠 {w('title')}</h1><p>{w('sub')}</p>
      <div className="sololang">{(['uz', 'ru'] as Lang[]).map(l => <button key={l} className={l === lang ? 'on' : ''} onClick={() => setData({...data, lang: l})}>{l === 'uz' ? 'O‘zbekcha' : 'Русский'}</button>)}</div></header>
    <section><h2>{w('who')}</h2>
      <div className="soloadd"><input placeholder={w('name')} value={name} maxLength={40} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }}/>
        <label>{w('age')} <select value={age} onChange={e => setAge(Number(e.target.value))}>{[3, 4, 5, 6, 7].map(a => <option key={a}>{a}</option>)}</select></label>
        <button className="go" onClick={add}>+ {w('add')}</button></div>
      {!data.players.length && <p className="muted">{w('none')}</p>}
      <div className="soloplayers">{data.players.map(p => { const pr = profileOf(data.rows, p.id, day, latest);
        return <div key={p.id} className="soloplayer">
          <button className="play" onClick={() => setPlayer(p)}><b>{p.name}</b><small>{p.age} {ui(lang, 'age')} · {pr.plays} {w('plays')}</small>
            {pr.index !== null && <span className="idx">{w('index')}: <b>{pr.index}</b></span>}
            <span className="abil">{ABILITIES.map(a => <i key={a} title={ui(lang, a)}>{ui(lang, a)}: {pr.abilities[a] ?? '—'}</i>)}</span></button>
          <button className="del" title={w('remove')} onClick={() => { if (confirm(p.name + w('sure'))) setData({...data, players: data.players.filter(x => x.id !== p.id), rows: data.rows.filter(r => r.childId !== p.id)}); }}>✕</button>
        </div>; })}</div>
    </section>
    <p className="muted note">{w('note')}</p>
    {location.protocol === 'file:' && <button className="quit" onClick={() => window.close()}>{w('exit')}</button>}
    {player && <IqPlay name={player.name} age={playAge(player.age)} lang={lang} levels={levelsOf(data.rows, player.id, player.age)} onLang={l => setData(d => ({...d, lang: l}))}
      onAge={a => { setPlayer({...player, age: a}); setData(d => ({...d, players: d.players.map(x => (x.id === player.id ? {...x, age: a} : x))})); }} onClose={() => setPlayer(null)}
      onPlayed={r => setData(d => ({...d, rows: addIq([...d.rows.map(x => ({...x}))], {childId: player.id, date: today(), age: playAge(player.age)}, r.game, r.score, r.ms, r.lv)}))}/>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
