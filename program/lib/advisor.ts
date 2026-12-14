// The facts the AI adviser talks from: the kindergarten's own numbers gathered into one short text.
// Only totals — no names of children, parents or staff, no telephone numbers: the text leaves the server.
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
