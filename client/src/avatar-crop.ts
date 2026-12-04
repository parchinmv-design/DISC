export function cropRectangle(width: number, height: number, zoom: number, x: number, y: number) {
  if (![width, height, zoom, x, y].every(Number.isFinite) || width <= 0 || height <= 0)
    throw new Error('Некорректный размер изображения');
  const size = Math.min(width, height) / Math.max(1, Math.min(3, zoom));
  return {
    x: Math.max(0, Math.min(1, x)) * (width - size),
    y: Math.max(0, Math.min(1, y)) * (height - size),
    size,
  };
}
