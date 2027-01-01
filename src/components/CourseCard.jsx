/** Carte d'un cours (listes récentes / bibliothèque). */
import { Link } from 'react-router-dom';
import { formatDateShort, formatDuration, formatClock } from '../utils/format.js';
import { Icon } from './Icon.jsx';

export function CourseCard({ course, snippet = true }) {
  const segs = course.transcript?.segments || [];
  const text = segs.map((s) => s.text).join(' ').slice(0, 180);
  return (
    <Link className="course-card" to={`/course/${course.id}`}>
      <span className="course-icon">
        <Icon name="fileText" size={19} />
      </span>
      <div className="course-body">
        <div className="course-top">
          <span className="course-title">{course.title}</span>
          {course.status === 'recording' ? (
            <span className="badge warn">interrompu</span>
          ) : (
            <span className="course-duration">
              <Icon name="clock" size={12} />
              {formatClock(course.durationMs)}
            </span>
          )}
        </div>
        <div className="course-meta">
          <span className="badge accent">{course.subject}</span>
          <span>{formatDateShort(course.createdAt)}</span>
          {segs.length > 0 && (
            <span className="course-meta-dim">
              {segs.length} passage{segs.length > 1 ? 's' : ''}
              {course.transcript?.engine === 'remote' ? ' · distant' : ''}
            </span>
          )}
        </div>
        {snippet && text && <p className="course-snippet">{text}</p>}
      </div>
      <Icon name="chevronRight" size={18} className="course-chevron" />
    </Link>
  );
}

export function CourseMetaLine({ course }) {
  return (
    <div className="row wrap tight meta-line">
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
