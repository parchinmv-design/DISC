const pluralRules = new Intl.PluralRules('ru');

export function accountAge(value: string, now = new Date()) {
  const created = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  if (!Number.isFinite(created.getTime())) return '';
  const days = Math.max(0, Math.floor((now.getTime() - created.getTime()) / 86400000));
  return days === 0 ? 'меньше дня' : russianCount(days, ['день', 'дня', 'дней']);
}

export function russianCount(count: number, forms: readonly [string, string, string]) {
  const category = pluralRules.select(count);
  const form = category === 'one' ? forms[0] : category === 'few' ? forms[1] : forms[2];
  return `${count} ${form}`;
}

export function relativeDate(value: string, now = new Date()) {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) return '';
  // Compare local calendar dates on a UTC scale so DST cannot shorten a day.
  const calendarDay = (day: Date) => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86400000;
  const days = calendarDay(now) - calendarDay(date);
  return days === 0
    ? 'Сегодня'
    : days === 1
      ? 'Вчера'
      : new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' }).format(date);
}
