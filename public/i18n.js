'use strict';
/* Переводы интерфейса. Ключ — русский текст, значение — узбекский (латиница).
   t('Текст', a, b) подставляет {0}, {1}. Если перевода нет — показывается русский текст. */
const LANGS = { ru: 'Русский', uz: 'Oʻzbekcha' };
let LANG = LANGS[localStorage.getItem('lang')] ? localStorage.getItem('lang') : 'ru';
const LOCALE = () => (LANG === 'uz' ? 'uz-Latn-UZ' : 'ru-RU');

const UZ = {
  // навигация и общее
  'Добро пожаловать, {0}': 'Xush kelibsiz, {0}', 'Главная': 'Bosh sahifa', 'Календарь': 'Kalendar', 'Брони': 'Bronlar', 'Клиенты': 'Mijozlar', 'Финансы': 'Moliya', 'Настройки': 'Sozlamalar',
  'Требуется вход': 'Tizimga kirish talab qilinadi', 'Ошибка': 'Xatolik', 'Удалить': 'Oʻchirish', 'Отмена': 'Bekor qilish',
  'Войдите, чтобы продолжить': 'Davom etish uchun tizimga kiring', 'Логин': 'Login', 'Пароль': 'Parol', 'Войти': 'Kirish',
  'Выйти ({0})': 'Chiqish ({0})', 'Загрузка…': 'Yuklanmoqda…', 'Язык': 'Til', 'сум': 'soʻm',
  'Предоплата': 'Oldindan toʻlov', 'Сохранить': 'Saqlash', 'Изменить': 'Tahrirlash', 'Закрыть': 'Yopish', 'Добавить': 'Qoʻshish', 'Продолжить': 'Davom etish', 'Сохранено': 'Saqlandi',
  // статусы, время, справочники
  'Заявка': 'Ariza', 'Подтверждено': 'Tasdiqlangan', 'Проведено': 'Oʻtkazildi', 'Отменено': 'Bekor qilingan',
  'День': 'Kunduzi', 'Вечер': 'Kechqurun', 'Весь день': 'Kun boʻyi',
  'Свадьба': 'Toʻy', 'Никох': 'Nikoh', 'Помолвка (фотиха)': 'Fotiha', 'Юбилей': 'Yubiley', 'Корпоратив': 'Korporativ', 'Другое': 'Boshqa',
  'Наличные': 'Naqd', 'Карта': 'Karta', 'Перечисление': 'Pul oʻtkazmasi',
  'Продукты': 'Oziq-ovqat', 'Зарплата': 'Ish haqi', 'Коммунальные': 'Kommunal xizmatlar', 'Декор': 'Bezak', 'Аренда': 'Ijara', 'Ремонт': 'Taʼmirlash', 'Реклама': 'Reklama',
  'Пн': 'Du', 'Вт': 'Se', 'Ср': 'Ch', 'Чт': 'Pa', 'Пт': 'Ju', 'Сб': 'Sh', 'Вс': 'Ya',
  // главная
  '{0} гостей': '{0} mehmon', 'долг {0}': 'qarz {0}', 'оплачено': 'toʻlangan', '+ Новая бронь': '+ Yangi bron',
  'Ближайшие 30 дней': 'Yaqin 30 kun', 'заявок: {0}': 'arizalar: {0}', 'Поступления за месяц': 'Oylik tushum',
  'Прибыль за месяц': 'Oylik foyda', 'расходы {0}': 'xarajatlar {0}', 'Ждём оплат': 'Kutilayotgan toʻlovlar',
  'по подтверждённым': 'tasdiqlanganlar boʻyicha', 'Сегодня': 'Bugun', 'Ближайшие мероприятия': 'Yaqin tadbirlar',
  'Нет ближайших броней': 'Yaqin bronlar yoʻq', 'Остатки к оплате': 'Toʻlanmagan qoldiqlar', 'Долгов нет 🎉': 'Qarzlar yoʻq 🎉',
  // календарь и список броней
  'Все залы': 'Barcha zallar', '☀ день': '☀ kunduzi', '☾ вечер': '☾ kechqurun', '● весь день': '● kun boʻyi', 'пунктир — заявка': 'punktir — ariza',
  'Экспорт CSV': 'CSV eksport', 'Поиск: имя или телефон': 'Qidiruv: ism yoki telefon', 'Все статусы': 'Barcha holatlar',
  'Предстоящие': 'Kelgusi', 'Прошедшие': 'Oʻtganlar', 'Все': 'Hammasi', 'Ничего не найдено': 'Hech narsa topilmadi',
  // карточка брони
  'Зал': 'Zal', 'Время': 'Vaqt', 'Телефон': 'Telefon', 'Гостей': 'Mehmonlar', 'Доп. услуги': 'Qoʻshimcha xizmatlar', 'Скидка': 'Chegirma',
  'Итого': 'Jami', 'Заметка': 'Izoh', 'Оплачено {0}': 'Toʻlandi {0}', 'Остаток {0}': 'Qoldiq {0}', 'Переплата {0}': 'Ortiqcha toʻlov {0}',
  'Оплачено полностью': 'Toʻliq toʻlangan', 'Удалить платёж': 'Toʻlovni oʻchirish', 'Платежей пока нет': 'Hozircha toʻlovlar yoʻq',
  'Сумма': 'Summa', '+ Платёж': '+ Toʻlov', 'Печать': 'Chop etish', 'Подтвердить': 'Tasdiqlash', 'Отменить бронь': 'Bronni bekor qilish',
  'Вернуть': 'Qaytarish', 'Удалить платёж?': 'Toʻlov oʻchirilsinmi?', 'Платёж удалён': 'Toʻlov oʻchirildi', 'Статус обновлён': 'Holat yangilandi',
  'Удалить бронь и все её платежи?': 'Bron va uning barcha toʻlovlari oʻchirilsinmi?', 'Бронь удалена': 'Bron oʻchirildi', 'Платёж добавлен': 'Toʻlov qoʻshildi',
  // печать
  'Бронь №{0}': 'Bron №{0}', 'Клиент': 'Mijoz', 'Оплачено': 'Toʻlangan', 'Остаток': 'Qoldiq', 'Платежи': 'Toʻlovlar',
  'Подпись клиента': 'Mijoz imzosi', 'Администратор': 'Administrator',
  // форма брони
  'Сначала добавьте зал в «Настройках»': 'Avval «Sozlamalar»da zal qoʻshing', 'Изменить бронь': 'Bronni tahrirlash', 'Новая бронь': 'Yangi bron',
  '+ Новый клиент': '+ Yangi mijoz', 'Имя клиента': 'Mijoz ismi', 'до {0}': '{0} kishigacha', 'Дата': 'Sana', 'Тип события': 'Tadbir turi',
  'Статус': 'Holat', 'Цена за гостя': 'Bir mehmon narxi', 'Доп. услуги (сум)': 'Qoʻshimcha xizmatlar (soʻm)', 'Скидка (сум)': 'Chegirma (soʻm)',
  'Предоплата (сум)': 'Oldindan toʻlov (soʻm)', 'Создать бронь': 'Bron yaratish',
  'Гостей ({0}) больше вместимости зала ({1}). Продолжить?': 'Mehmonlar soni ({0}) zal sigʻimidan ({1}) koʻp. Davom etilsinmi?',
  'Бронь сохранена': 'Bron saqlandi', 'Бронь создана': 'Bron yaratildi',
  // клиенты
  'Имя': 'Ism', 'Клиентов нет': 'Mijozlar yoʻq', 'Доп. телефон': 'Qoʻshimcha telefon', 'История броней': 'Bronlar tarixi', 'Броней нет': 'Bronlar yoʻq',
  '+ Бронь': '+ Bron', 'Удалить клиента?': 'Mijoz oʻchirilsinmi?', 'Клиент удалён': 'Mijoz oʻchirildi', 'Изменить клиента': 'Mijozni tahrirlash', 'Новый клиент': 'Yangi mijoz',
  // финансы
  '+ Расход': '+ Xarajat', 'Поступления': 'Tushumlar', 'Расходы': 'Xarajatlar', 'Прибыль': 'Foyda', 'Мероприятий': 'Tadbirlar', 'на {0}': 'jami {0}',
  'Платежей нет': 'Toʻlovlar yoʻq', 'Расходов нет': 'Xarajatlar yoʻq', 'Удалить расход?': 'Xarajat oʻchirilsinmi?', 'Новый расход': 'Yangi xarajat',
  'Категория': 'Turkum', 'Сумма (сум)': 'Summa (soʻm)', 'Комментарий': 'Izoh', 'Расход добавлен': 'Xarajat qoʻshildi',
  // настройки
  'Залы': 'Zallar', '+ Зал': '+ Zal', 'Название': 'Nomi', 'Вместимость': 'Sigʻim', 'Смена пароля': 'Parolni oʻzgartirish', 'Текущий пароль': 'Joriy parol',
  'Новый пароль (от 6 символов)': 'Yangi parol (kamida 6 belgi)', 'Сменить пароль': 'Parolni oʻzgartirish', 'Данные': 'Maʼlumotlar',
  'Резервная копия — файл базы данных. Делайте её регулярно и храните отдельно от компьютера.': 'Zaxira nusxa — maʼlumotlar bazasi fayli. Uni muntazam yarating va kompyuterdan alohida saqlang.',
  'Скачать резервную копию': 'Zaxira nusxani yuklab olish', 'Пароль изменён': 'Parol oʻzgartirildi', 'Изменить зал': 'Zalni tahrirlash', 'Новый зал': 'Yangi zal',
  'Цвет': 'Rang', 'Удалить зал?': 'Zal oʻchirilsinmi?', 'Зал сохранён': 'Zal saqlandi',
  // сотрудники и роли
  'Сотрудники': 'Xodimlar', '+ Сотрудник': '+ Xodim', 'Роль': 'Rol', 'Менеджер': 'Menejer', 'Выйти': 'Chiqish', 'Создал(а)': 'Yaratgan',
  'отключён': 'oʻchirilgan', 'Изменить сотрудника': 'Xodimni tahrirlash', 'Новый сотрудник': 'Yangi xodim', 'Например: Dilnoza': 'Masalan: Dilnoza',
  'Новый пароль (если нужно сменить)': 'Yangi parol (oʻzgartirish kerak boʻlsa)', 'Пароль (от 6 символов)': 'Parol (kamida 6 belgi)', 'Доступ разрешён': 'Kirishga ruxsat berilgan',
  'Менеджер видит календарь, брони и клиентов, принимает оплаты. Не видит финансы и настройки, не может ничего удалять.':
    'Menejer kalendar, bronlar va mijozlarni koʻradi, toʻlovlarni qabul qiladi. Moliya va sozlamalarni koʻrmaydi, hech narsani oʻchira olmaydi.',
  'Недостаточно прав': 'Ruxsat yetarli emas', 'Учётная запись отключена': 'Hisob oʻchirilgan',
  'Логин: 3–30 символов (латиница, цифры, точка, _)': 'Login: 3–30 belgi (lotin harflari, raqamlar, nuqta, _)', 'Такой логин уже есть': 'Bunday login allaqachon bor',
  'Пароль: минимум 6 символов': 'Parol: kamida 6 belgi', 'Пользователь не найден': 'Foydalanuvchi topilmadi',
  'Нельзя отключить или понизить себя': 'Oʻzingizni oʻchirib yoki huquqingizni pasaytirib boʻlmaydi', 'Должен остаться хотя бы один администратор': 'Kamida bitta administrator qolishi kerak',
  // сообщения сервера
  'Слишком много попыток. Подождите 10 минут.': 'Urinishlar juda koʻp. 10 daqiqa kuting.', 'Неверный логин или пароль': 'Login yoki parol notoʻgʻri',
  'Старый пароль неверен': 'Eski parol notoʻgʻri', 'Новый пароль: минимум 6 символов': 'Yangi parol: kamida 6 belgi', 'Укажите название зала': 'Zal nomini kiriting',
  'У этого зала есть брони — удалить нельзя': 'Bu zalda bronlar bor — oʻchirib boʻlmaydi', 'Укажите имя клиента': 'Mijoz ismini kiriting',
  'Клиент не найден': 'Mijoz topilmadi', 'У клиента есть брони — удалить нельзя': 'Mijozda bronlar bor — oʻchirib boʻlmaydi', 'Бронь не найдена': 'Bron topilmadi',
  'Укажите дату': 'Sanani kiriting', 'Неверное время': 'Vaqt notoʻgʻri', 'Выберите зал': 'Zalni tanlang', 'Неверный статус': 'Holat notoʻgʻri',
  'Платёж не найден': 'Toʻlov topilmadi', 'Неверный id': 'Notoʻgʻri id', 'Не найдено': 'Topilmadi', 'Ошибка сервера': 'Server xatosi',
  'Слишком большой запрос': 'Soʻrov juda katta', 'Некорректный JSON': 'Notoʻgʻri JSON', 'Неверное значение: {0}': 'Notoʻgʻri qiymat: {0}',
  'Зал на эту дату и время уже занят (клиент: {0})': 'Bu sana va vaqtda zal band (mijoz: {0})',
  'гости': 'mehmonlar', 'цена за гостя': 'bir mehmon narxi', 'доп. услуги': 'qoʻshimcha xizmatlar', 'скидка': 'chegirma', 'предоплата': 'oldindan toʻlov',
  'сумма': 'summa', 'вместимость': 'sigʻim',
  // профиль
  'Мой профиль': 'Mening profilim', 'Сменить фото': 'Rasmni almashtirish', 'Загрузить фото': 'Rasm yuklash', 'Удалить фото': 'Rasmni oʻchirish', 'Убрать': 'Olib tashlash',
  'Фото обновлено': 'Rasm yangilandi', 'Фото удалено': 'Rasm oʻchirildi', 'Выберите изображение': 'Rasm tanlang', 'Не удалось прочитать изображение': 'Rasmni oʻqib boʻlmadi',
  'Неподходящее изображение': 'Rasm mos emas', 'Должность': 'Lavozim', 'Например: менеджер по продажам': 'Masalan: savdo menejeri',
  'Личные данные': 'Shaxsiy maʼlumotlar', 'Мои брони за месяц': 'Oy davomida bronlarim', 'всего: {0}': 'jami: {0}', 'Принято оплат за месяц': 'Oy davomida qabul qilingan toʻlovlar',
  'платежей: {0}': 'toʻlovlar: {0}', 'Последний вход': 'Oxirgi kirish', 'В системе с {0}': 'Tizimda {0} dan beri',
};

function t(key, ...args) {
  const s = LANG === 'uz' && UZ[key] !== undefined ? UZ[key] : key;
  return args.length ? s.replace(/\{(\d)\}/g, (_, i) => args[i]) : s;
}
// ошибки сервера приходят по-русски, часть — с подставленным значением
function tErr(msg) {
  if (LANG === 'ru' || !msg) return msg;
  if (UZ[msg]) return UZ[msg];
  let m = /^Неверное значение: (.+)$/.exec(msg);
  if (m) return t('Неверное значение: {0}', t(m[1]));
  m = /^Зал на эту дату и время уже занят \(клиент: (.*)\)$/.exec(msg);
  if (m) return t('Зал на эту дату и время уже занят (клиент: {0})', m[1]);
  return msg;
}
function setLang(l) {
  if (!LANGS[l]) return;
  LANG = l; localStorage.setItem('lang', l); document.documentElement.lang = l;
}
document.documentElement.lang = LANG;
