export const philosophySuggestions = [
  'Стоицизм',
  'Экзистенциализм',
  'Эпикуреизм',
  'Скептицизм',
  'Гуманизм',
  'Даосизм',
  'Конфуцианство',
  'Буддийская философия',
  'Прагматизм',
  'Феноменология',
  'Философия Артура Шопенгауэра',
] as const;
export const interestSuggestions = [
  'Философия',
  'Психология',
  'История идей',
  'Этика',
  'Литература',
  'Искусство',
  'Кино',
  'Музыка',
  'Наука',
  'Технологии',
  'Природа',
  'Общество',
] as const;

export function interestError(value: string, selected: readonly string[]): string {
  const normalized = value.trim().replace(/\s+/gu, ' ');
  if (!normalized) return 'Напишите интерес или выберите из предложенных.';
  if ([...normalized].length > 30) return 'До 30 символов на один интерес.';
  if (normalized.split(' ').length > 2) return 'Используйте одно или два слова.';
  if (selected.length >= 5) return 'Можно выбрать до пяти интересов.';
  if (
    selected.some(
      (item) =>
        item.normalize('NFC').toLocaleLowerCase('ru') === normalized.normalize('NFC').toLocaleLowerCase('ru'),
    )
  )
    return 'Этот интерес уже выбран.';
  return '';
}
