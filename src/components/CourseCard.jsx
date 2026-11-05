/** Carte d'un cours (listes récentes / bibliothèque). */
import { Link } from 'react-router-dom';
import { formatDateShort, formatDuration, formatClock } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function CourseCard({ course, snippet = true }) {
  const segs = course.transcript?.segments || [];
  const text = segs.map((s) => s.text).join(' ').slice(0, 160);
  return (
    <Link className="course-card" to={`/course/${course.id}`}>
      <div className="course-top">
        <span className="course-title">{course.title}</span>
        {course.status === 'recording' ? (
          <span className="badge warn">
            <Icon name="mic" size={12} /> interrompu ?
          </span>
        ) : (
          <span className="tiny">
            <Icon name="clock" size={12} style={{ display: 'inline', verticalAlign: '-2px' }} />{' '}
            {formatClock(course.durationMs)}
          </span>
        )}
      </div>
      <div className="course-meta">
        <span className="badge accent">{course.subject}</span>
        <span>{formatDateShort(course.createdAt)}</span>
        {segs.length > 0 && (
          <span className="tiny">
            {segs.length} segment{segs.length > 1 ? 's' : ''}{' '}
            {course.transcript?.engine === 'remote' ? '(distant)' : ''}
          </span>
        )}
      </div>
      {snippet && text && <p className="course-snippet">{text}</p>}
    </Link>
  );
}

export function CourseMetaLine({ course }) {
  return (
    <div className="row wrap tight" style={{ color: 'var(--text-2)', fontSize: 13 }}>
      <span className="chip">{course.subject}</span>
      <span className="chip">
        <Icon name="clock" size={13} />
        {formatDuration(course.durationMs)}
      </span>
      {course.language && (
        <span className="chip">
          <Icon name="globe" size={13} />
          {course.language === 'auto' ? 'langue auto' : course.language}
        </span>
      )}
      <span className="tiny">{formatDateShort(course.createdAt)}</span>
    </div>
  );
}
