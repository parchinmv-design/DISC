import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { ActionDialog } from './ActionDialog';
import { cropRectangle } from '../avatar-crop';

export function AvatarCropper({
  file,
  onApply,
  onClose,
}: {
  file: File;
  onApply: (file: File) => void;
  onClose: () => void;
}) {
  const [source, setSource] = useState(''),
    [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(0.5),
    [y, setY] = useState(0.5),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const drag = useRef<{ id: number; x: number; y: number; startX: number; startY: number } | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    const url = URL.createObjectURL(file);
    setSource(url);
    const img = new Image();
    img.onload = () => {
      if (!active.current) return;
      if (img.naturalWidth * img.naturalHeight > 20_000_000) {
        setError('Максимальный размер — 20 мегапикселей');
        return;
      }
      setImage(img);
    };
    img.onerror = () => {
      if (active.current) setError('Не удалось прочитать изображение. Выберите другое фото');
    };
    img.src = url;
    return () => {
      active.current = false;
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [file]);
  const rect = image ? cropRectangle(image.naturalWidth, image.naturalHeight, zoom, x, y) : null;
  return (
    <ActionDialog title="Обрезать аватарку" onClose={onClose} busy={busy}>
      <div className="avatar-crop-editor">
        <p className="field-hint" id="crop-help">
          Перемещайте фото или используйте ползунки. В профиле будет видна область внутри круга.
        </p>
        <div
          className="avatar-crop-area"
          aria-describedby="crop-help"
          onPointerDown={(e) => {
            if (!image || busy) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: x, startY: y };
          }}
          onPointerMove={(e) => {
            const start = drag.current;
            if (!start || !image || !rect) return;
            const pixels = e.currentTarget.getBoundingClientRect().width;
            if (image.naturalWidth > rect.size)
              setX(
                Math.max(
                  0,
                  Math.min(
                    1,
                    start.startX -
                      ((e.clientX - start.x) * rect.size) / pixels / (image.naturalWidth - rect.size),
                  ),
                ),
              );
            if (image.naturalHeight > rect.size)
              setY(
                Math.max(
                  0,
                  Math.min(
                    1,
                    start.startY -
                      ((e.clientY - start.y) * rect.size) / pixels / (image.naturalHeight - rect.size),
                  ),
                ),
              );
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          {image && rect && (
            <img
              src={source}
              alt="Предпросмотр обрезки"
              draggable={false}
              style={{
                width: `${(image.naturalWidth / rect.size) * 100}%`,
                height: `${(image.naturalHeight / rect.size) * 100}%`,
                left: `${(-rect.x / rect.size) * 100}%`,
                top: `${(-rect.y / rect.size) * 100}%`,
              }}
            />
          )}
          <span className="crop-circle" aria-hidden="true" />
        </div>
        {(
          [
            ['Масштаб', zoom, 1, 3, 0.01, setZoom],
            ['По горизонтали', x, 0, 1, 0.01, setX],
            ['По вертикали', y, 0, 1, 0.01, setY],
          ] as const
        ).map(([label, value, min, max, step, set]) => (
          <label className="crop-range" key={label}>
            {label}
            <input
              type="range"
              value={value}
              min={min}
              max={max}
              step={step}
              onChange={(e) => set(Number(e.target.value))}
              disabled={!image || busy}
            />
          </label>
        ))}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="settings-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => {
              setZoom(1);
              setX(0.5);
              setY(0.5);
            }}
          >
            <RotateCcw size={15} />
            По центру
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={!image || !rect || busy}
            onClick={async () => {
              if (!image || !rect || busy) return;
              setBusy(true);
              setError('');
              try {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 512;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('Редактор изображений недоступен');
                context.drawImage(image, rect.x, rect.y, rect.size, rect.size, 0, 0, 512, 512);
                const blob = await new Promise<Blob>((resolve, reject) =>
                  canvas.toBlob(
                    (b) => (b ? resolve(b) : reject(new Error('Не удалось обработать фото'))),
                    'image/webp',
                    0.9,
                  ),
                );
                if (active.current) onApply(new File([blob], 'avatar.webp', { type: 'image/webp' }));
              } catch (e) {
                if (active.current) setError(e instanceof Error ? e.message : 'Не удалось обрезать фото');
              } finally {
                if (active.current) setBusy(false);
              }
            }}
          >
            {busy ? 'Обрабатываем…' : 'Применить обрезку'}
          </button>
        </div>
      </div>
    </ActionDialog>
  );
}
