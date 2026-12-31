import type React from 'react';

/** The look the cards of the Domain Model share. */
export const cardTitle: React.CSSProperties = { fontSize: '1.1rem', fontWeight: 700, color: 'var(--accent-primary)' };
export const cardIntro: React.CSSProperties = { fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.35rem 0 1rem', maxWidth: '85ch' };
export const cardItem: React.CSSProperties = { border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: 'var(--bg-secondary)', padding: '0.85rem 1rem' };
export const fieldGrid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem', marginTop: '0.75rem' };
