import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, Eye, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { Artifact } from '../../../shared/types';
import { api } from '../api';
import { useApp } from '../app-context';
import { EmptyState } from '../components/ui';
import { HashtagPicker } from '../components/Hashtags';
import { parseHashtagInput } from '../../../shared/hashtags';

export default function CreatePage() {
  const { user, requireAuth, notify } = useApp();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [artifacts, setArtifacts] = useState<Artifact[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const mountedRef = useRef(true);
  const memberRef = useRef(user?.id);
  memberRef.current = user?.id;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  function updateArtifact(index: number, field: keyof Artifact, value: string) {
    setArtifacts((previous) =>
      previous.map((artifact, i) => (i === index ? { ...artifact, [field]: value } : artifact)),
    );
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!requireAuth() || saving) return;
    const actor = user?.id;
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    const cleanArtifacts = artifacts
      .map((item) => ({ title: item.title.trim(), description: item.description?.trim() ?? '' }))
      .filter((item) => item.title || item.description);
    let cleanTags: string[];
    try {
      cleanTags = parseHashtagInput(tagInput, tags);
    } catch (reason) {
      setError((reason as Error).message);
      return;
    }
    if (!cleanTitle || cleanTitle.length > 200) {
      setError('Добавьте название длиной до 200 символов.');
      return;
    }
    if (cleanDescription.length > 2000) {
      setError('Описание должно содержать до 2000 символов.');
      return;
    }
    if (
      cleanArtifacts.some((item) => !item.title || item.title.length > 120 || item.description.length > 500)
    ) {
      setError('Каждой детали нужно название до 120 символов и описание до 500 символов.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await api.createObject({
        title: cleanTitle,
        description: cleanDescription,
        artifacts: cleanArtifacts,
        tags: cleanTags,
      });
      if (!mountedRef.current || memberRef.current !== actor) return;
      notify('Наблюдение опубликовано', 'success');
      navigate(`/observations/${result.id}`);
    } catch (reason) {
      if (mountedRef.current && memberRef.current === actor)
        setError(
          reason instanceof Error
            ? reason.message
            : 'Не удалось опубликовать наблюдение. Ваш текст сохранён в форме.',
        );
    } finally {
      if (mountedRef.current && memberRef.current === actor) setSaving(false);
    }
  }
  if (!user)
    return (
      <EmptyState
        icon={<Eye size={32} />}
        title="У каждого взгляда есть автор"
        description="Войдите или создайте аккаунт, чтобы сохранить своё наблюдение."
        action={
          <button className="button button-primary" onClick={requireAuth}>
            Войти в CSID
          </button>
        }
      />
    );
  return (
    <div className="create-page">
      <Link className="back-link" to="/">
        <ArrowLeft size={16} /> К наблюдениям
      </Link>
      <header className="page-header">
        <div className="eyebrow">Внимание к повседневному</div>
        <h1>Что вы заметили?</h1>
        <p className="page-description">У привычных вещей всегда есть ещё одна сторона.</p>
      </header>
      <form className="editor-layout" onSubmit={submit}>
        <div className="surface editor-main">
          <p className="composition-guidance">
            Перед публикацией ознакомьтесь с{' '}
            <Link to="/rules" target="_blank">
              правилами CSID
            </Link>
            . Пишите без нецензурной лексики и обсуждайте идеи с уважением к собеседнику. Для вдохновения —{' '}
            <Link to="/philosophers" target="_blank">
              мысли философов
            </Link>
            .
          </p>
          <div className="field">
            <label htmlFor="observation-title">
              Название наблюдения <span className="required-mark">*</span>
            </label>
            <input
              id="observation-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Дайте вашему наблюдению имя"
              maxLength={200}
              required
            />
            <span className="field-hint">Коротко и конкретно — что привлекло ваше внимание?</span>
          </div>
          <div className="field">
            <label htmlFor="observation-description">Ваш взгляд</label>
            <textarea
              id="observation-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Опишите ситуацию, мысль или вещь. Что в ней кажется вам интересным?"
              rows={9}
              maxLength={2000}
            />
            <span className="field-hint">{description.length} / 2000</span>
          </div>
          <section>
            <div className="section-heading">
              <h2>Детали</h2>
              <span className="muted">Необязательно</span>
            </div>
            <p className="muted">Отдельные фрагменты, из которых складывается целое.</p>
            <div className="artifact-editor">
              {artifacts.map((artifact, index) => (
                <div className="artifact-editor-row" key={index}>
                  <div className="section-heading">
                    <span className="eyebrow">Деталь {index + 1}</span>
                    <button
                      className="icon-button"
                      type="button"
                      aria-label={`Удалить деталь ${index + 1}`}
                      onClick={() => setArtifacts((previous) => previous.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <div className="field">
                    <label htmlFor={`artifact-title-${index}`}>Название детали</label>
                    <input
                      id={`artifact-title-${index}`}
                      value={artifact.title}
                      maxLength={120}
                      onChange={(event) => updateArtifact(index, 'title', event.target.value)}
                      placeholder="Например, звук утреннего города"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`artifact-description-${index}`}>Описание детали</label>
                    <textarea
                      id={`artifact-description-${index}`}
                      rows={2}
                      value={artifact.description ?? ''}
                      maxLength={500}
                      onChange={(event) => updateArtifact(index, 'description', event.target.value)}
                      placeholder="Что стоит рассмотреть поближе?"
                    />
                  </div>
                </div>
              ))}
            </div>
            <button
              className="button button-secondary"
              type="button"
              disabled={artifacts.length >= 10}
              onClick={() => setArtifacts((previous) => [...previous, { title: '', description: '' }])}
            >
              <Plus size={16} /> Добавить деталь
            </button>
          </section>
          <HashtagPicker tags={tags} input={tagInput} onTagsChange={setTags} onInputChange={setTagInput} />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-footer">
            <Link className="button button-secondary" to="/">
              Отмена
            </Link>
            <button className="button button-primary" type="submit" disabled={saving}>
              {saving ? 'Публикуем…' : 'Опубликовать наблюдение'}
              <ArrowUpRight size={17} />
            </button>
          </div>
        </div>
        <aside className="editor-aside">
          <div className="eyebrow">Небольшая подсказка</div>
          <h2>
            Начните с того,
            <br />
            что рядом.
          </h2>
          <p>Не нужно искать необычное. Иногда достаточно остановиться и присмотреться к знакомому.</p>
          <p>Вопрос, сомнение или незавершённая мысль тоже могут стать наблюдением.</p>
          <div className="aside-note">
            <Eye size={24} />
            <span>
              Здесь ценят внимание,
              <br />а не готовые ответы.
            </span>
          </div>
        </aside>
      </form>
    </div>
  );
}
