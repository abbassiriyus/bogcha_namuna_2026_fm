'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { CalendarCheck, Check, ChevronLeft, ChevronRight, Download, Printer, X } from 'lucide-react';
import type { AttendanceStatus, State } from '../lib/model';
import { buildAttendanceRegister, calendarMonths, markKey, registerExportRows, registerWeekdays, shiftRegisterMonth } from '../lib/attendance-register';
import { useInterface } from '../lib/language';

type Selection = {childId: string; name: string; date: string; dateLabel: string; status: AttendanceStatus; trialOnly?:boolean; addOnly?:boolean};
const markOrder = Object.keys(markKey) as AttendanceStatus[];
type RegisterProps = {
  state: State; month: string; today: string; groupId: string; busy: boolean; canEdit: boolean; canAdd?: boolean;
  onMonth: (month: string) => void; onGroup: (group: string) => void; onDaily: () => void;
  onMark: (date: string, childId: string, status: AttendanceStatus) => Promise<boolean>;
  onExport: (month: string, rows: (string | number)[][]) => void;
};

function MarkEditor({selection, busy, onMark, onClose}: Pick<RegisterProps,'busy'|'onMark'> & {selection: Selection; onClose: () => void}) {
  const {tr, language} = useInterface();
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(selection.status);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailed(false);
    if (value === selection.status || await onMark(selection.date, selection.childId, value)) onClose();
    else setFailed(true);
  }
  return <dialog ref={ref} className="register-dialog" aria-labelledby="register-edit-title" onCancel={e=>{e.preventDefault(); if(!busy) onClose()}}>
    <form onSubmit={save}>
      <button className="close iconbtn" type="button" disabled={busy} aria-label={tr('Закрыть')} onClick={onClose}><X size={20}/></button>
      <h2 id="register-edit-title">{tr('Отметка за день')}</h2>
      <p className="register-edit-person"><strong>{selection.name}</strong><br/>{selection.dateLabel}</p>
      <fieldset disabled={busy}><legend className="register-sr">{tr('Отметка за день')}</legend>
        {markOrder.filter(s=>(!selection.trialOnly||s==='Пробный день'||s==='Не отмечен')&&!(selection.addOnly&&s==='Не отмечен')).map(status=>{
          const mark=markKey[status];
          return <label key={status}><input type="radio" name="attendance-mark" checked={value===status} onChange={()=>setValue(status)}/><span className={'register-symbol '+mark.tone} aria-hidden="true">{mark[language]}</span>{tr(status)}{status==='Пробный день'&&<small className="register-free" aria-hidden="true">0 {tr('сум')}</small>}</label>;
        })}
      </fieldset>
      <p className="register-edit-note" aria-live="polite">{tr(selection.addOnly?'Внесённую отметку сможет исправить только администратор.':value==='Пробный день'?'Пробный день входит в посещаемость. Плата за этот день — 0 сум.':'Изменение отметки пересчитает начисление по плате за сад ребёнка.')}</p>
      {failed&&<p role="alert" className="debttext">{tr('Не удалось сохранить. Проверьте сообщение и введённые данные.')}</p>}
      <div className="modalfooter"><button type="button" disabled={busy} onClick={onClose}>{tr('Отмена')}</button><button className="primary" disabled={busy} type="submit"><Check size={16}/>{tr(busy?'Сохраняем…':'Сохранить')}</button></div>
    </form>
  </dialog>;
}

export function AttendanceRegister({state,month,today,groupId,busy,canEdit,canAdd=false,onMonth,onGroup,onDaily,onMark,onExport}: RegisterProps) {
  const {tr, language, locale, money} = useInterface();
  const [selection, setSelection] = useState<Selection | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const todayHeading = useRef<HTMLTableCellElement>(null);
  const nameHeading = useRef<HTMLTableCellElement>(null);
  const sheet = useMemo(()=>buildAttendanceRegister(state, month, groupId, today), [state,month,groupId,today]);
  const monthName = tr(calendarMonths[Number(month.slice(5))-1]);
  const fullDate = new Intl.DateTimeFormat(locale,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
  const dateLabels = sheet.days.map(day=>({
    weekday: tr(registerWeekdays[day.date.getUTCDay()]),
    full: language==='uz' ? month.slice(0,4)+'-yil '+day.number+'-'+monthName.toLowerCase() : fullDate.format(day.date),
  }));
  const groupLabel = state.groups.find(g=>g.id===groupId)?.name ?? tr('Все группы');
  const monthLabel = language==='uz' ? month.slice(0,4)+'-yil '+monthName.toLowerCase() : monthName+' '+month.slice(0,4);
  function revealToday() {
    const box = viewport.current, heading = todayHeading.current;
    if (!box || !heading) return;
    const fixedWidth = nameHeading.current?.offsetWidth ?? 0;
    const pinnedTotals = window.matchMedia('(min-width: 901px)').matches
      ? Array.from(box.querySelectorAll<HTMLElement>('thead .register-total')).reduce((sum, cell)=>sum+cell.offsetWidth,0) : 0;
    const visibleWidth = box.clientWidth-pinnedTotals;
    const x = heading.getBoundingClientRect().left - box.getBoundingClientRect().left;
    if (x < fixedWidth || x + heading.offsetWidth > visibleWidth)
      box.scrollLeft += x - fixedWidth - (visibleWidth - fixedWidth - heading.offsetWidth)/2;
  }
  const hasRows=sheet.rows.length>0;
  useEffect(()=>{
    if (viewport.current) viewport.current.scrollLeft=0;
    revealToday();
  }, [month,hasRows,today]);
  function goToToday() {
    if (month===today.slice(0,7)) revealToday();
    else onMonth(today.slice(0,7));
  }
  return <div className="register-page">
    <div className="pagehead"><div><h1>{tr('Табель посещаемости')}</h1><p>{tr(canEdit?'Нажмите на день в строке ребёнка, чтобы поставить или исправить отметку.':canAdd?'Нажмите на пустой день, чтобы поставить отметку. Исправления вносит администратор.':'Табель доступен для просмотра.')}</p></div>
      <div className="actions"><button disabled={!hasRows} onClick={()=>onExport(month,registerExportRows(sheet,tr))}><Download size={16}/>{tr('CSV для Excel')}</button><button disabled={!hasRows} onClick={()=>window.print()}><Printer size={16}/>{tr('Печать / PDF')}</button></div>
    </div>
    <section className="panel register-panel">
      <div className="register-tools">
        <div className="register-picker"><button type="button" className="iconbtn" aria-label={tr('Предыдущий месяц')} onClick={()=>onMonth(shiftRegisterMonth(month,-1))}><ChevronLeft size={19}/></button>
          <select aria-label={tr('Месяц табеля')} value={Number(month.slice(5))} onChange={e=>onMonth(month.slice(0,5)+e.target.value.padStart(2,'0'))}>
            {calendarMonths.map((name,i)=><option key={name} value={i+1}>{tr(name)}</option>)}
          </select>
          <input type="number" className="register-year" aria-label={tr('Год табеля')} min="1" max="9999" key={month.slice(0,4)} defaultValue={Number(month.slice(0,4))}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{
              const field=e.currentTarget, year=field.valueAsNumber;
              if(Number.isInteger(year)&&year>=1&&year<=9999) onMonth(String(year).padStart(4,'0')+month.slice(4));
              else field.value=String(Number(month.slice(0,4)));
            }}/>
          <button type="button" className="iconbtn" aria-label={tr('Следующий месяц')} onClick={()=>onMonth(shiftRegisterMonth(month,1))}><ChevronRight size={19}/></button>
        </div>
        <button onClick={goToToday}>{tr('Сегодня')}</button>
        <select aria-label={tr('Группа')} title={tr('Группа из карточки ребёнка')} value={groupId} onChange={e=>onGroup(e.target.value)}><option value="">{tr('Все группы')}</option>{state.groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
        <button className="textbtn register-daily" onClick={onDaily}><CalendarCheck size={16}/>{tr('Журнал за день')}</button>
      </div>
      <div className="register-sheet-head">
        <div><span className="register-print-brand">{state.settings.name}</span><h2>{monthLabel}</h2><p>{groupLabel} · {tr('Детей в табеле')} {money(sheet.rows.length)}</p></div>
        <div className="register-metrics"><div><strong>{money(sheet.totals.present)}</strong><span>{tr('Посещений')}</span></div><div className="register-trial-total"><strong>{money(sheet.totals.trial)}</strong><span>{tr('Из них пробных')}</span></div><div><strong>{money(sheet.totals.absent)}</strong><span>{tr('Пропусков')}</span></div></div>
      </div>
      {sheet.locked&&<div className="info">{tr('Месяц закрыт от изменений.')}</div>}
      {hasRows ? <>
        <div className="register-scroll" ref={viewport} tabIndex={0} role="region" aria-label={tr('Табель по дням месяца')}>
          <table className="register-table">
            <caption className="register-sr">{tr('Табель посещаемости')} · {monthLabel} · {groupLabel}</caption>
            <colgroup><col className="register-name-col"/>{sheet.days.map(day=><col key={day.iso}/>)}<col className="register-total-col"/><col className="register-total-col"/></colgroup>
            <thead><tr><th scope="col" ref={nameHeading} className="register-name">{tr('Ребёнок')}</th>
              {sheet.days.map((day,i)=><th scope="col" key={day.iso} ref={day.iso===today?todayHeading:undefined} className={'register-date'+(day.weekend?' weekend':'')+(day.iso===today?' today':'')} title={dateLabels[i].full}><b>{day.number}</b><small>{dateLabels[i].weekday}</small></th>)}
              <th scope="col" className="register-total" title={tr('Дней присутствия')}>{tr('Явки')}</th><th scope="col" className="register-total" title={tr('Дней отсутствия')}>{tr('Пропуски')}</th>
            </tr></thead>
            <tbody>{sheet.rows.map((row,rowIndex)=><tr key={row.child.id}>
              <th scope="row" className="register-name"><strong><span className="register-num">{rowIndex+1}.</span>{row.child.name}</strong><small>{row.groupName}</small><small className="register-mobile-counts">{tr('Явки')} {row.counts.present} · {tr('Пропуски')} {row.counts.absent}</small></th>
              {row.cells.map((cell,i)=>{
                const day=sheet.days[i], mark=markKey[cell.status];
                const label=row.child.name+' · '+dateLabels[i].full+' · '+tr(cell.status)+(cell.times?' · '+cell.times:'');
                const open=cell.editable&&(canEdit||canAdd&&cell.status==='Не отмечен');
                return <td key={day.iso} className={'register-cell'+(day.weekend?' weekend':'')+(day.iso===today?' today':'')+(!cell.eligible?' unavailable':'')}>
                  {open?<button disabled={busy} type="button" aria-label={label} title={label} aria-haspopup="dialog" onClick={()=>setSelection({childId:row.child.id,name:row.child.name,date:day.iso,dateLabel:dateLabels[i].full,status:cell.status,trialOnly:cell.trialOnly,addOnly:!canEdit})}><span className={'register-symbol '+mark.tone}>{mark[language]}</span></button>
                    :<span className={'register-symbol '+mark.tone} role="img" aria-label={label} title={label}>{mark[language]}</span>}
                </td>;
              })}
              <td className="register-total">{row.counts.present}</td><td className="register-total">{row.counts.absent}</td>
            </tr>)}</tbody>
            <tfoot><tr><th scope="row" className="register-name">{tr('Присутствовали по дням')}</th>
              {sheet.presentByDay.map((n,i)=><td key={sheet.days[i].iso}>{sheet.days[i].iso>today?'·':n}</td>)}
              <td className="register-total">{sheet.totals.present}</td><td className="register-total">{sheet.totals.absent}</td>
            </tr></tfoot>
          </table>
        </div>
        <div className="register-legend">{markOrder.map(status=><span key={status}><b className={'register-symbol '+markKey[status].tone}>{markKey[status][language]}</b>{tr(status)}</span>)}</div>
      </>:<div className="register-empty"><CalendarCheck size={25}/><p>{tr('В этой группе за выбранный месяц нет детей для табеля.')}</p></div>}
    </section>
    {(canEdit||canAdd)&&selection&&<MarkEditor selection={selection} busy={busy} onMark={onMark} onClose={()=>setSelection(null)}/>}
  </div>;
}
