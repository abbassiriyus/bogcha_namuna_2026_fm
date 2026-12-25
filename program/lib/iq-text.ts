// The words of the children's games, Uzbek first (the kindergarten's language) and Russian. Kept apart from the interface's
// dictionary so that the games also run on their own: as a web page and inside the Windows program (NamunaIQ.exe).
export type Lang = 'uz' | 'ru';
const GAME: Record<string, Record<Lang, [string, string]>> = {
  pairs: {uz: ['Juftini top', 'Bir xil ikkita rasmni top'], ru: ['Найди пару', 'Найди две одинаковые картинки']},
  sequence: {uz: ['Ketma-ketlik', 'Rasmlar qaysi tartibda yonganini eslab qol va xuddi shunday bos'], ru: ['Повтори', 'Запомни, в каком порядке загорались картинки, и нажми так же']},
  missing: {uz: ['Nima yo‘qoldi?', 'Rasmlarni eslab qol. Keyin qaysi biri yo‘qolganini top'], ru: ['Что пропало?', 'Запомни картинки. Потом найди, какая пропала']},
  where: {uz: ['Qayerda edi?', 'Rasmlar qaysi kataklarda turganini eslab qol va o‘sha kataklarni bos'], ru: ['Где было?', 'Запомни, в каких клетках были картинки, и нажми эти клетки']},
  catch: {uz: ['Tez ushla', 'Yulduzcha chiqishi bilan uni tez bos'], ru: ['Поймай', 'Как только появится звёздочка — быстро нажми на неё']},
  collect: {uz: ['Hammasini yig‘', 'Ko‘rsatilgan rasmning hammasini tez topib bos'], ru: ['Собери все', 'Быстро найди и нажми все такие картинки']},
  color: {uz: ['Rangini top', 'Xuddi shu rangdagi shaklni tez bos'], ru: ['Найди цвет', 'Быстро нажми фигуру такого же цвета']},
  odd: {uz: ['Ortiqchasini top', 'Boshqalariga o‘xshamaydigan rasmni top'], ru: ['Найди лишнее', 'Найди картинку, не похожую на остальные']},
  shadow: {uz: ['Soyasini top', 'Bu kimning soyasi? To‘g‘ri rasmni bos'], ru: ['Чья тень?', 'Чья это тень? Нажми нужную картинку']},
  same: {uz: ['Xuddi shundayini top', 'Tepadagi rasm bilan bir xilini top'], ru: ['Найди такую же', 'Найди такую же картинку, как наверху']},
  bigger: {uz: ['Katta-kichik', 'Eng kattasini (yoki eng kichigini) top'], ru: ['Большой и маленький', 'Найди самую большую (или самую маленькую)']},
  pattern: {uz: ['Naqshni davom ettir', 'Qatorda keyin qaysi rasm keladi?'], ru: ['Продолжи ряд', 'Какая картинка будет следующей?']},
  more: {uz: ['Qaysi biri ko‘p?', 'Qaysi qutida ko‘proq?'], ru: ['Где больше?', 'В какой коробке больше?']},
  count: {uz: ['Sanab ko‘r', 'Rasmlar nechta? To‘g‘ri sonni bos'], ru: ['Посчитай', 'Сколько картинок? Нажми нужное число']},
};
const UI: Record<string, Record<Lang, string>> = {
  start: {uz: 'Boshlash', ru: 'Начать'}, again: {uz: 'Yana o‘ynash', ru: 'Ещё раз'}, next: {uz: 'Keyingi o‘yin', ru: 'Следующая игра'},
  finish: {uz: 'Tugatish', ru: 'Закончить'}, games: {uz: 'O‘yinlar', ru: 'Игры'}, back: {uz: 'Orqaga', ru: 'Назад'},
  remember: {uz: 'Eslab qol!', ru: 'Запомни!'}, watch: {uz: 'Qarab tur…', ru: 'Смотри…'}, turn: {uz: 'Endi sen!', ru: 'Теперь ты!'},
  great: {uz: 'Barakalla!', ru: 'Молодец!'}, good: {uz: 'Yaxshi!', ru: 'Хорошо!'}, train: {uz: 'Yana mashq qilamiz!', ru: 'Потренируемся ещё!'},
  hold: {uz: 'Chiqish: ushlab turing', ru: 'Выход: держите'}, test: {uz: 'IQ test', ru: 'IQ тест'},
  testHint: {uz: '5 ta o‘yin ketma-ket · 5 daqiqa', ru: '5 игр подряд · 5 минут'}, testDone: {uz: 'Test tugadi!', ru: 'Тест пройден!'},
  memory: {uz: 'Xotira', ru: 'Память'}, speed: {uz: 'Chaqqonlik', ru: 'Скорость'}, attention: {uz: 'Ko‘z sezgirligi', ru: 'Внимание'}, logic: {uz: 'Mantiq', ru: 'Логика'},
  level: {uz: 'daraja', ru: 'уровень'}, chooseLevel: {uz: 'Daraja', ru: 'Уровень'}, newLevel: {uz: 'Yangi daraja ochildi!', ru: 'Открыт новый уровень!'}, nextLevel: {uz: 'Keyingi daraja', ru: 'Следующий уровень'},
  sound: {uz: 'Ovoz', ru: 'Звук'}, pickAge: {uz: 'Yoshi', ru: 'Возраст'},
  points: {uz: 'ball', ru: 'баллов'}, age: {uz: 'yosh', ru: 'лет'}, of: {uz: 'dan', ru: 'из'},
  gone: {uz: 'Qaysi biri yo‘qoldi?', ru: 'Какая пропала?'}, wasWhere: {uz: 'Rasmlar qayerda edi?', ru: 'Где были картинки?'},
  findAll: {uz: 'Hammasini top:', ru: 'Найди все:'}, sameColor: {uz: 'Shu rangni top:', ru: 'Найди такой цвет:'}, oddOne: {uz: 'Qaysi biri boshqacha?', ru: 'Какая отличается?'},
  whose: {uz: 'Bu kimning soyasi?', ru: 'Чья это тень?'}, findSame: {uz: 'Xuddi shundayini top:', ru: 'Найди такую же:'},
  biggest: {uz: 'Eng KATTASINI top', ru: 'Найди самую БОЛЬШУЮ'}, smallest: {uz: 'Eng KICHIGINI top', ru: 'Найди самую МАЛЕНЬКУЮ'},
  whatNext: {uz: 'Keyin qaysi biri keladi?', ru: 'Что будет дальше?'}, whereMore: {uz: 'Qaysi qutida ko‘p?', ru: 'Где больше?'}, howMany: {uz: 'Nechta?', ru: 'Сколько?'},
};
export const gameName = (lang: Lang, id: string) => GAME[id]?.[lang][0] ?? id;
export const gameHow = (lang: Lang, id: string) => GAME[id]?.[lang][1] ?? '';
export const ui = (lang: Lang, key: string) => UI[key]?.[lang] ?? key;
