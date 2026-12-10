import type { Row, State } from './model';

// Only built-in sample records use these labels. The live nursery is never passed here.
const samples: Record<string, string> = {
  'Солнышки': 'Quyoshchalar', 'Звёздочки': 'Yulduzchalar', 'Почемучки': 'Bilimdonlar',
  '3–4 года': '3–4 yosh', '4–5 лет': '4–5 yosh', '5–6 лет': '5–6 yosh',
  'Дилноза Каримова': 'Dilnoza Karimova', 'Малика Юсупова': 'Malika Yusupova', 'Нигина Алиева': 'Nigina Aliyeva',
  'Амина Каримова': 'Amina Karimova', 'Мухаммад Алиев': 'Muhammad Aliyev', 'Сафия Рахимова': 'Safiya Rahimova',
  'Имрон Юсупов': 'Imron Yusupov', 'Мадина Ахмедова': 'Madina Ahmedova', 'Азиз Исмоилов': 'Aziz Ismoilov',
  'Ясмина Саидова': 'Yasmina Saidova', 'Умар Набиев': 'Umar Nabiyev', 'Марьям Турсунова': 'Maryam Tursunova',
  'Али Хасанов': 'Ali Hasanov', 'Самира Абдуллаева': 'Samira Abdullayeva', 'Амир Мирзаев': 'Amir Mirzayev',
  'Нодира (пример)': 'Nodira (namuna)', 'Фаррух (пример)': 'Farrux (namuna)', 'Шахноза (пример)': 'Shahnoza (namuna)',
  'Мама, папа': 'Onasi, otasi', 'Без молочных продуктов': 'Sut mahsulotlarisiz', 'Демонстрационная карточка': 'Namunaviy karta',
  'Оплата за месяц': 'Oylik to‘lov', 'Плата за месяц': 'Oylik to‘lov', 'Аренда (пример)': 'Ijara (namuna)',
  'Частичная оплата (пример)': 'Qisman to‘lov (namuna)',
  'Закупка продуктов (пример)': 'Oziq-ovqat xaridi (namuna)', 'Пример поступления': 'Namunaviy kirim',
  'Рис': 'Guruch', 'Молоко': 'Sut', 'Яблоки': 'Olma', 'Жидкое мыло': 'Suyuq sovun',
  'Средство для мытья посуды': 'Idish yuvish vositasi', 'Бумажные полотенца': 'Qog‘oz sochiqlar', 'Меню на сегодня': 'Bugungi taomnoma',
  'Овсяная каша, чай, хлеб': 'Suli bo‘tqasi, choy, non', 'Овощной суп, плов, салат': 'Sabzavotli sho‘rva, palov, salat',
  'Яблоко, йогурт': 'Olma, yogurt', 'Картофельное пюре с котлетой': 'Kartoshka pyuresi va kotlet',
};
export function uzbekDemoView(source: State): State {
  function display(rows: Row[], fields: string[]) {
    return rows.map(row => {
      const copy = { ...row };
      for (const field of fields) if (Object.hasOwn(samples, row[field])) copy[field] = samples[row[field]];
      return copy;
    });
  }
  return { ...source, children: display(source.children, ['name','parent','allergy','allowed','note']),
    groups: display(source.groups, ['name','age','teacher']), staff: display(source.staff, ['name']),
    products: display(source.products, ['name']), ledger: display(source.ledger, ['note']), stock: display(source.stock, ['note']),
    menus: display(source.menus, ['name','breakfast','lunch','snack','dinner']) };
}
