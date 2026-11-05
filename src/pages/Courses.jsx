/** Bibliothèque : recherche, filtre par matière, tri. */
import { useEffect, useMemo, useState } from 'react';
import { listCourses, filterCourses } from '../database/courses.js';
import { CourseCard } from '../components/CourseCard.jsx';
import { EmptyState } from '../components/ui.jsx';
import { Icon } from '../components/Icon.jsx';
import { Spinner } from '../components/IconSpinner.jsx';

export default function Courses() {
  const [courses, setCourses] = useState(null);
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('Toutes');
  const [sort, setSort] = useState('recent'); // recent | oldest | duration

  useEffect(() => {
    let alive = true;
    listCourses()
      .then((list) => alive && setCourses(list))
      .catch(() => alive && setCourses([]));
    return () => {
      alive = false;
    };
  }, []);

  const subjects = useMemo(() => {
    const set = new Set((courses || []).map((c) => c.subject || 'Autre'));
    return ['Toutes', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'))];
  }, [courses]);

  const visible = useMemo(() => {
    if (!courses) return [];
    let list = filterCourses(courses, query);
    if (subject !== 'Toutes') list = list.filter((c) => (c.subject || 'Autre') === subject);
    if (sort === 'oldest') list = [...list].reverse();
    if (sort === 'duration') list = [...list].sort((a, b) => b.durationMs - a.durationMs);
    return list;
  }, [courses, query, subject, sort]);

  return (
    <div className="stack">
      <div>
        <h1 className="page-title">Mes cours</h1>
        <p className="page-sub">Tous vos cours restent sur cet appareil.</p>
      </div>

      <div className="search-bar">
        <Icon name="search" size={18} />
        <input
          placeholder="Rechercher dans les titres, matières, transcriptions…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher un cours"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            className="btn ghost icon-only"
            aria-label="Effacer la recherche"
            style={{ minHeight: 0, padding: 4, border: 0 }}
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      <div className="row between">
        <div className="tabs" style={{ maxWidth: 300 }}>
          <button className={sort === 'recent' ? 'active' : ''} onClick={() => setSort('recent')}>
            Récents
          </button>
          <button className={sort === 'duration' ? 'active' : ''} onClick={() => setSort('duration')}>
            Durée
          </button>
        </div>
      </div>

      {subjects.length > 2 && (
        <div className="row wrap tight">
          {subjects.map((s) => (
            <button
              key={s}
              className={`chip ${subject === s ? 'accent' : ''}`}
              style={{
                cursor: 'pointer',
                border: 'var(--border-w) solid var(--border)',
              }}
              onClick={() => setSubject(s)}
              aria-pressed={subject === s}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {courses === null ? (
        <div className="row" style={{ gap: 8, padding: '14px 2px', color: 'var(--text-2)' }}>
          <Spinner size={15} /> Chargement de la bibliothèque…
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={query || subject !== 'Toutes' ? 'search' : 'book'}
          title={query || subject !== 'Toutes' ? 'Aucun résultat' : 'Bibliothèque vide'}
        >
          {query || subject !== 'Toutes'
            ? 'Essayez un autre mot — la recherche parcourt aussi le texte des transcriptions.'
            : 'Vos enregistrements apparaîtront ici.'}
        </EmptyState>
      ) : (
        <div className="stack tight">
          {visible.map((c) => (
            <CourseCard key={c.id} course={c} />
          ))}
        </div>
      )}
    </div>
  );
}
