const legacyThemes = ['Повседневность', 'Люди', 'Искусство', 'Внутренний мир'];

export const suggestedHashtags = [
  ...legacyThemes,
  'этика',
  'сознание',
  'свобода',
  'смысл_жизни',
  'общество',
  'познание',
  'экзистенциализм',
  'отношения',
];

export function normalizeHashtag(value: string): string {
  const clean = value
    .normalize('NFC')
    .trim()
    .replace(/^#+\s*/, '')
    .replace(/\s+/gu, '_');
  return (
    legacyThemes.find(
      (tag) => tag.replace(/\s+/gu, '_').toLocaleLowerCase('ru') === clean.toLocaleLowerCase('ru'),
    ) ?? clean
  );
}

export function hashtagKey(value: string): string {
  return normalizeHashtag(value).replace(/\s+/gu, '_').toLocaleLowerCase('ru');
}

export function normalizeHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  return tags.map(normalizeHashtag).filter((tag) => {
    const key = hashtagKey(tag);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function validHashtag(value: string): boolean {
  const key = hashtagKey(value);
  return key.length > 0 && key.length <= 40 && /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*$/u.test(key);
}

export function parseHashtagInput(value: string, selected: string[] = []): string[] {
  const parts = value
    .split(/[,;\n]+|\s+(?=#)/u)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.some((part) => !validHashtag(part)))
    throw new Error('В хештеге можно использовать буквы, цифры и подчёркивание. Длина — до 40 символов.');
  const tags = normalizeHashtags([...selected, ...parts]);
  if (tags.length > 10) throw new Error('К наблюдению можно добавить до 10 хештегов.');
  return tags;
}

export function completeHashtagInput(input: string, suggestion: string, selected: string[] = []): string[] {
  const parts = input.split(/[,;\n]+|\s+(?=#)/u);
  parts.pop();
  return parseHashtagInput([...parts, suggestion].join(', '), selected);
}
