import React from 'react';

/** What is still missing, in the words the student reads. It warns and never blocks. The `note` tells what to do when the point is not a mistake. */
export const IssueList: React.FC<{ issues: string[]; label?: string; note?: string }> = ({ issues, label = 'Falta:', note }) =>
  issues.length === 0 ? null : (
    <div style={{ marginTop: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
      <strong style={{ color: 'var(--accent-warning)' }}>{label}</strong>{note && ` ${note}`}
      <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.25rem' }}>
        {[...new Set(issues)].map(issue => (
          <li key={issue} style={{ marginBottom: '0.2rem' }}>{issue}</li>
        ))}
      </ul>
    </div>
  );
