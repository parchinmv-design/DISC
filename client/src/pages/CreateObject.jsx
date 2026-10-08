import React, { useState } from 'react';
import { api } from '../api';
import { useLanguage } from '../i18n/LanguageContext';

export default function CreateObject({ onCreated }) {
  const { t } = useLanguage();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [artifacts, setArtifacts] = useState([{ title: '', description: '' }]);
  const [loading, setLoading] = useState(false);

  const addArtifact = () => {
    setArtifacts([...artifacts, { title: '', description: '' }]);
  };

  const updateArtifact = (index, field, value) => {
    const updated = [...artifacts];
    updated[index][field] = value;
    setArtifacts(updated);
  };

  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');

  const addTag = () => {
    if (tagInput.trim() && !tags.includes(tagInput.trim())) {
      setTags([...tags, tagInput.trim()]);
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove) => {
    setTags(tags.filter(tag => tag !== tagToRemove));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);

    try {
      const filtered = artifacts.filter(a => a.title.trim());

      await api.createObject({
        title,
        description,
        artifacts: filtered,
        tags
      });

      onCreated();
    } catch (err) {
      console.error('Failed to create object:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="create-page">
      <h2>{t('create.title')}</h2>
      <form onSubmit={handleSubmit}>
        <input
          type="text"
          placeholder={t('create.objectTitle')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
        <textarea
          placeholder={t('create.description')}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <h3>{t('create.artifacts')}</h3>

        {artifacts.map((a, i) => (
          <div key={i} className="artifact-input-group" style={{ marginBottom: 8 }}>
            <input
              type="text"
              placeholder={`${t('create.artifactPlaceholder')} ${i + 1}`}
              value={a.title}
              onChange={(e) => updateArtifact(i, 'title', e.target.value)}
            />
          </div>
        ))}

        <button type="button" className="add-artifact-btn" onClick={addArtifact}>
          {t('create.addArtifact')}
        </button>

        <h3>{t('create.tags')}</h3>
        <div className="tag-input-group">
          <input
            type="text"
            placeholder={t('create.tagPlaceholder')}
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
          />
          <button type="button" onClick={addTag}>{t('create.addTag')}</button>
        </div>
        <div className="tags-list">
          {tags.map(tag => (
            <span key={tag} className="tag">
              {tag}
              <button type="button" onClick={() => removeTag(tag)}>×</button>
            </span>
          ))}
        </div>

        <button type="submit" disabled={loading}>
          {loading ? t('create.creating') : t('create.submit')}
        </button>
      </form>
    </div>
  );
}
