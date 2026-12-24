// The facts the AI adviser talks from: the kindergarten's own numbers gathered into one short text.
// No names of children, parents or staff, no telephone numbers: the text leaves the server. Totals here; each child, worker
// and request one by one under a code in advisorPeople below.
import type {State, Row} from './model.ts';
import {balance} from './model.ts';
import {monthlyRevenue, monthToDate, revenueForecast, prevMonth} from './forecast.ts';
import {attendanceDrop, shiftDays} from './attendance-drop.ts';
import {stageNames, activeStage, type Stage} from './crm-data.ts';

const money = (v: number) => Math.round(v).toLocaleString('ru-RU').replace(/ /g, ' ') + ' сум';
const pct = (a: number, b: number) => b > 0 ? Math.round(a / b * 1000) / 10 + '%' : '—';
const sign = (v: number | null) => v === null ? 'нет данных' : (v > 0 ? '+' : '') + v + '%';

export function advisorFacts(s: State, today: string): string {
  const month = today.slice(0, 7), out: string[] = [];
  const kids = s.children.filter(c => c.status === 'Посещает');
  out.push(`Детский сад «${s.settings.name || 'NAMUNA BABY'}». Сегодня ${today}. Валюта — узбекский сум.`);

  // children and groups
  const capacity = s.groups.reduce((v, g) => v + (Number(g.capacity) || 0), 0);
  out.push('', 'ДЕТИ И ГРУППЫ', `Посещают: ${kids.length}; мест во всех группах: ${capacity}; заполненность: ${pct(kids.length, capacity)}.`);
  for (const g of s.groups) { const n = kids.filter(c => c.groupId === g.id).length; out.push(`- группа «${g.name}»${g.age ? ' (' + g.age + ')' : ''}: ${n} из ${g.capacity} мест`); }
  const since = shiftDays(today, -30);
  out.push(`Новых детей за 30 дней: ${kids.filter(c => c.start && c.start >= since).length}. Не посещают (ушли или приостановлены): ${s.children.length - kids.length}.`);

  // attendance
  out.push('', 'ПОСЕЩАЕМОСТЬ');
  let m = month;
  for (let i = 0; i < 4; i++, m = prevMonth(m)) {
    const marks = s.attendance.filter(a => String(a.date).startsWith(m)), came = marks.filter(a => a.status === 'Присутствует').length;
    if (marks.length) out.push(`- ${m}: пришли ${came} раз из ${marks.length} отметок (${pct(came, marks.length)}), рабочих дней ${new Set(marks.map(a => a.date)).size}`);
  }
  const now = s.attendance.filter(a => a.date === today);
  if (now.length) out.push(`Сегодня отмечено: присутствуют ${now.filter(a => a.status === 'Присутствует').length} из ${now.length}.`);
  try {
    const drop = attendanceDrop(s, {from: since, to: today, drop: 20, low: 60, streak: 3}).rows as {reasons: string[]}[];
    out.push(`Дети с тревожной посещаемостью за 30 дней: ${drop.length} (резкое падение — ${drop.filter(r => r.reasons.includes('drop')).length}, ходят меньше 60% дней — ${drop.filter(r => r.reasons.includes('low')).length}, не приходят 3 дня подряд и больше — ${drop.filter(r => r.reasons.includes('streak')).length}).`);
  } catch {}

  // money
  const spent = (mo: string, types: string[]) => s.ledger.reduce((v, l) => v + (!l.void && types.includes(l.type) && String(l.date).startsWith(mo) ? Number(l.amount) || 0 : 0), 0);
  out.push('', 'ДЕНЬГИ ПО МЕСЯЦАМ (начислено родителям / получено / собрано / расходы / выплачено зарплаты / остаток)');
  for (const r of monthlyRevenue(s, today, 12)) {
    const e = spent(r.month, ['expense']), p = spent(r.month, ['salarypay']);
    out.push(`- ${r.month}${r.current ? ' (идёт)' : ''}: ${money(r.charged)} / ${money(r.received)} / ${r.collected === null ? '—' : r.collected + '%'} / ${money(e)} / ${money(p)} / ${money(r.received - e - p)}${r.change === null ? '' : '; получено к прошлому месяцу ' + sign(r.change)}`);
  }
  const mtd = monthToDate(s, today), f = revenueForecast(s, today);
  out.push(`Этот месяц на сегодня: получено ${money(mtd.now)}; в прошлом месяце на тот же день было ${money(mtd.before)} (${sign(mtd.change)}); прошлый месяц целиком — ${money(mtd.lastWhole)}.`);
  out.push(`ПРОГНОЗ (по своим же цифрам сада): до конца этого месяца вероятно поступит всего ${money(f.thisLikely)} (самое большее ${money(f.thisPossible)}); в следующем месяце вероятно ${money(f.nextLikely)} (самое большее ${money(f.nextPossible)}). Обычно оплачивают ${Math.round(f.rate * 100)}% начисленного${f.rateMonths ? '' : ' (истории мало — принято 100%)'}; дети приходят в среднем ${Math.round(f.share * 100)}% дней месяца; средний месячный рост поступлений: ${sign(f.trend)}.`);
  const debts = kids.map(c => balance(s, c.id)).filter(v => v > 0), gone = s.children.filter(c => c.status !== 'Посещает').map(c => balance(s, c.id)).filter(v => v > 0);
  out.push(`ДОЛГИ: должны ${debts.length} посещающих детей на ${money(debts.reduce((a, b) => a + b, 0))}${debts.length ? ', самый большой долг ' + money(Math.max(...debts)) : ''}; долги ушедших: ${gone.length} на ${money(gone.reduce((a, b) => a + b, 0))}.`);
  const cats = new Map<string, number>();
  for (const l of s.ledger) if (!l.void && l.type === 'expense' && String(l.date).startsWith(month)) cats.set(String(l.category || 'Прочее'), (cats.get(String(l.category || 'Прочее')) ?? 0) + (Number(l.amount) || 0));
  if (cats.size) out.push('Расходы этого месяца по видам: ' + [...cats].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} — ${money(v)}`).join('; ') + '.');

  // staff
  const staff = s.staff.filter(x => x.status === 'Работает');
  out.push('', 'СОТРУДНИКИ', `Работают: ${staff.length}; оклады в месяц всего: ${money(staff.reduce((v, x) => v + (Number(x.salary) || 0), 0))}.`);

  // sales
  const c = s.crm;
  if (c?.leads?.length) {
    const leads = c.leads.filter(l => !l.mergedInto), by = (st: Stage) => leads.filter(l => l.stage === st).length;
    out.push('', 'ОТДЕЛ ПРОДАЖ (заявки родителей)', 'По этапам: ' + (Object.keys(stageNames) as Stage[]).map(st => `${stageNames[st]} — ${by(st)}`).join('; ') + '.');
    const fresh = leads.filter(l => String(l.created).startsWith(month)).length, won = leads.filter(l => String(l.enrolledAt ?? '').startsWith(month)).length;
    const tasks = (c.tasks ?? []).filter(t => !t.done), late = tasks.filter(t => t.due < today).length, bare = leads.filter(l => activeStage(l.stage) && !tasks.some(t => t.leadId === l.id)).length;
    out.push(`За этот месяц: новых заявок ${fresh}, зачислено ${won}. Открытых задач ${tasks.length}, просрочено ${late}; активных заявок без задачи ${bare}.`);
    const src = new Map<string, number>();
    for (const l of leads) if (l.source) src.set(l.source, (src.get(l.source) ?? 0) + 1);
    if (src.size) out.push('Откуда заявки: ' + [...src].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} — ${v}`).join('; ') + '.');
    const lost = new Map<string, number>();
    for (const l of leads) if (l.stage === 'lost' && l.lostReason) lost.set(l.lostReason, (lost.get(l.lostReason) ?? 0) + 1);
    if (lost.size) out.push('Почему не зачислились: ' + [...lost].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} — ${v}`).join('; ') + '.');
  }

  // stores
  const low = s.products.filter((p: Row) => Number(p.minimum) > 0 && s.stock.filter(x => x.productId === p.id).reduce((v, x) => v + (x.kind === 'in' ? x.qty : -x.qty), 0) < Number(p.minimum)).length;
  out.push('', 'СКЛАД', `Позиций ниже минимального запаса: ${low} из ${s.products.length}.`);
  return out.join('\n');
}

// ---- One by one (the user, 18.12: «ai yordamchi bolalarni tizimdan bazani olib bitta bitta yakka tartibda ham tahlil qila olsin»,
// «tizimning barcha ma'lumotlarini ai tahlil qila olishi kerak»). Every child, worker and open request gets a line with all its
// numbers under a code (Б-12, С-3, Л-7) — never a name, a parent or a telephone. The calls service keeps the codes → names
// table on this server: it puts the names back into the answer and turns names in the head's questions into codes.
// ids: a child's code → its card id, for the owner's «remove this child» asked through the adviser (kept by the calls service, never sent to the AI).
export type People = {text: string; names: Record<string, string>; ids: Record<string, string>};
const ageOf = (birth: string, today: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(birth))) return '';
  const [y, m, d] = birth.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  let months = (ty - y) * 12 + (tm - m) - (td < d ? 1 : 0); if (months < 0) months = 0;
  return `${Math.floor(months / 12)} г. ${months % 12} мес.`;
};
export function advisorPeople(s: State, today: string): People {
  const names: Record<string, string> = {}, ids: Record<string, string> = {}, out: string[] = [];
  const month = today.slice(0, 7), since30 = shiftDays(today, -30), since90 = shiftDays(today, -90);
  const groupName = (id: unknown) => s.groups.find(g => g.id === id)?.name ?? 'без группы';
  const order = (c: Row) => (c.status === 'Посещает' ? 0 : 1) * 1000 + Math.max(0, s.groups.findIndex(g => g.id === c.groupId));
  const kids = [...s.children].sort((a, b) => order(a) - order(b) || String(a.name).localeCompare(String(b.name)));
  const marksOf = new Map<string, Row[]>(), payOf = new Map<string, Row[]>(), healthOf = new Map<string, Row[]>();
  for (const a of s.attendance) (marksOf.get(a.childId) ?? marksOf.set(a.childId, []).get(a.childId)!).push(a);
  for (const l of s.ledger) if (!l.void && l.childId && l.type === 'payment') (payOf.get(l.childId) ?? payOf.set(l.childId, []).get(l.childId)!).push(l);
  for (const h of s.health ?? []) (healthOf.get(h.childId) ?? healthOf.set(h.childId, []).get(h.childId)!).push(h);
  const count = (rows: Row[], st: string) => rows.filter(a => a.status === st).length;
  const marksText = (rows: Row[]) => {
    const came = rows.filter(a => a.status === 'Присутствует' || a.status === 'Пробный день').length;
    return `пришёл ${came} из ${rows.length} отметок (${pct(came, rows.length)}); болезнь ${count(rows, 'Болезнь')}, по заявлению ${count(rows, 'По заявлению')}, без причины ${count(rows, 'Нет причины')}`;
  };
  out.push('', 'ДЕТИ ПО ОДНОМУ (код | группа | возраст | в саду с | статус | тариф и скидка | счёт | оплаты | посещаемость | здоровье | аллергия)');
  // two cards under one name (a duplicate made by mistake) are told to the AI by their codes, never by the name
  const key = (c: Row) => String(c.name ?? '').trim().replace(/\s+/g, ' ').toLowerCase(), byName = new Map<string, string[]>();
  kids.forEach((c, i) => { if (key(c)) (byName.get(key(c)) ?? byName.set(key(c), []).get(key(c))!).push('Б-' + (i + 1)); });
  kids.forEach((c, i) => {
    const code = 'Б-' + (i + 1); names[code] = String(c.name ?? ''); ids[code] = String(c.id);
    const twins = (byName.get(key(c)) ?? []).filter(x => x !== code);
    const marks = (marksOf.get(c.id) ?? []).sort((a, b) => a.date < b.date ? -1 : 1), last30 = marks.filter(a => a.date >= since30), thisMonth = marks.filter(a => String(a.date).startsWith(month));
    let away = 0; for (let k = marks.length - 1; k >= 0 && marks[k].status !== 'Присутствует' && marks[k].status !== 'Пробный день'; k--) away++;
    const pays = (payOf.get(c.id) ?? []).sort((a, b) => a.date < b.date ? -1 : 1), lastPay = pays.at(-1), pays90 = pays.filter(p => p.date >= since90);
    const b = balance(s, c.id), hl = (healthOf.get(c.id) ?? []).filter(h => h.date >= since30);
    const hot = hl.filter(h => Number(h.temp) >= 37.2).length, notes = hl.filter(h => h.skin && h.skin !== 'toza' || h.mouth && h.mouth !== 'toza').length;
    out.push([code, 'группа «' + groupName(c.groupId) + '»', ageOf(String(c.birth ?? ''), today) || 'возраст не указан', 'с ' + (c.start || '—'), String(c.status || '—'),
      `${c.plan || 'тариф'} ${money(Number(c.fee) || 0)}${Number(c.discount) ? ', скидка ' + money(Number(c.discount)) : ''}`,
      b > 0 ? 'ДОЛГ ' + money(b) : b < 0 ? 'аванс ' + money(-b) : 'счёт закрыт',
      lastPay ? `последняя оплата ${lastPay.date} — ${money(lastPay.amount)}${lastPay.method ? ' (' + lastPay.method + ')' : ''}; за 90 дней ${pays90.length} опл. на ${money(pays90.reduce((v, p) => v + (Number(p.amount) || 0), 0))}` : 'оплат не было',
      last30.length ? '30 дней: ' + marksText(last30) + (thisMonth.length && thisMonth.length !== last30.length ? '; этот месяц: ' + marksText(thisMonth) : '') + (away >= 2 ? `; сейчас не ходит ${away} отмеч. дней подряд` : '') : 'отметок посещения за 30 дней нет',
      hl.length ? `осмотров за 30 дней ${hl.length}, температура ≥37,2 — ${hot}, замечания кожа/горло — ${notes}` : 'осмотров нет',
      /^[\s\-—–.]*$|^(нет|yo.?q|йўқ|yoq)$/i.test(String(c.allergy ?? '').trim()) ? 'аллергии нет' : 'аллергия: ' + c.allergy, ...(twins.length ? ['ТО ЖЕ ФИО, ЧТО У ' + twins.join(', ') + ' (возможный дубликат карточки)'] : [])].join(' | '));
  });

  const staff = [...s.staff].sort((a, b) => (a.status === 'Работает' ? 0 : 1) - (b.status === 'Работает' ? 0 : 1));
  if (staff.length) {
    out.push('', 'СОТРУДНИКИ ПО ОДНОМУ (код | должность | статус | оклад | выплачено в этом месяце | отметки прихода за 30 дней)');
    staff.forEach((x, i) => {
      const code = 'С-' + (i + 1); names[code] = String(x.name ?? '');
      const paid = s.ledger.filter(l => !l.void && l.type === 'salarypay' && l.staffId === x.id && String(l.date).startsWith(month)).reduce((v, l) => v + (Number(l.amount) || 0), 0);
      const times = (s.staffTimes ?? []).filter(t => t.staffId === x.id && t.date >= since30), by = new Map<string, number>();
      for (const t of times) by.set(String(t.status), (by.get(String(t.status)) ?? 0) + 1);
      out.push([code, String(x.role || 'должность не указана'), String(x.status || '—'), money(Number(x.salary) || 0), money(paid),
        times.length ? [...by].map(([k, v]) => `${k} ${v}`).join(', ') : 'нет отметок'].join(' | '));
    });
  }

  const leads = (s.crm?.leads ?? []).filter(l => !l.mergedInto && (activeStage(l.stage) || String(l.changed ?? l.created ?? '') >= since90));
  if (leads.length) {
    const tasks = (s.crm?.tasks ?? []).filter(t => !t.done), visits = s.crm?.visits ?? [];
    out.push('', 'ЗАЯВКИ РОДИТЕЛЕЙ ПО ОДНОЙ (код | этап | источник | создана | возраст ребёнка | желаемая группа | ближайшая задача | визиты | причина отказа)');
    leads.forEach((l, i) => {
      const code = 'Л-' + (i + 1); names[code] = [l.parent, l.name].filter(Boolean).join(' / ');
      const t = tasks.filter(x => x.leadId === l.id).sort((a, b) => a.due < b.due ? -1 : 1)[0], v = visits.filter(x => x.leadId === l.id);
      out.push([code, stageNames[l.stage] ?? l.stage, l.source || '—', String(l.created ?? '').slice(0, 10), l.age || ageOf(l.birth, today) || '—', groupName(l.groupId),
        t ? `${t.label} до ${t.due}${t.due < today ? ' (ПРОСРОЧЕНА)' : ''}` : 'задачи нет', v.length ? v.map(x => `${x.date} ${x.status}`).join(', ') : 'визитов нет', l.lostReason || ''].join(' | '));
    });
  }
  return {text: out.join('\n'), names, ids};
}
