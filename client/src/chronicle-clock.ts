export function chronicleCountdown(remaining: number) {
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  if (!seconds) return 'Обновляем этап…';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours ? `${hours} ч ${minutes} мин` : minutes ? `${minutes} мин` : `${seconds} с`;
}
export function chronicleDate(value: number, time = false) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    ...(time ? ({ hour: '2-digit', minute: '2-digit', timeZoneName: 'short' } as const) : {}),
  }).format(value);
}
