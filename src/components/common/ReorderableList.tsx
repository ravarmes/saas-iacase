import React, { useLayoutEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

/**
 * Private drag type: browsers only drop text/plain into inputs, so dragging a
 * row over a text field (or the class name field outside the list) never
 * inserts anything there.
 */
const DRAG_TYPE = 'application/x-vargascode-reorder';

const VISUALLY_HIDDEN: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
  border: 0
};

interface ReorderableListProps<T> {
  items: T[];
  /** Stable key of an item; it must not change when the item moves. */
  getKey: (item: T, index: number) => string;
  /** Moves the item at `from` so that it ends up at index `to`. */
  onMove: (from: number, to: number) => void;
  /** How the item is named to the user, e.g. 'atributo nome' (handle label and screen-reader announcement). */
  describeItem: (item: T) => string;
  /** Contents of the row, after the drag handle. */
  renderItem: (item: T, index: number) => React.ReactNode;
}

/**
 * Rows reordered by dragging their grip handle, or with the arrow keys while the
 * handle has focus. Only the handle starts a drag, so selecting text inside the
 * row's inputs keeps working.
 */
export function ReorderableList<T>({ items, getKey, onMove, describeItem, renderItem }: ReorderableListProps<T>) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  /** Insertion point while dragging: before row `dropIndex` (items.length = after the last row). */
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const handles = useRef(new Map<string, HTMLElement>());
  const focusAfterMove = useRef<string | null>(null);

  // Reordering re-inserts DOM nodes, which can take the focus away from the moved
  // handle: give it back, so the arrow keys can keep moving the same item.
  useLayoutEffect(() => {
    const key = focusAfterMove.current;
    if (key === null) return;
    focusAfterMove.current = null;
    const handle = handles.current.get(key);
    if (handle && document.activeElement !== handle) handle.focus();
  });

  const keys = items.map((item, index) => getKey(item, index));
  // Looked up by key at drop time: a remote edit may have shifted the rows during the drag.
  const dragIndex = dragKey === null ? -1 : keys.indexOf(dragKey);
  const isDragging = dragIndex >= 0;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || to === from) return;
    onMove(from, to);
    setAnnouncement(`${describeItem(items[from])} movido para a posição ${to + 1} de ${items.length}.`);
  };

  const endDrag = () => {
    setDragKey(null);
    setDropIndex(null);
  };

  // An indicator only where dropping would change the order.
  const indicatorAt = isDragging && dropIndex !== null && dropIndex !== dragIndex && dropIndex !== dragIndex + 1 ? dropIndex : null;

  return (
    <div
      onDragOver={e => {
        if (!isDragging) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }}
      onDrop={e => {
        if (!isDragging) return;
        e.preventDefault();
        if (dropIndex !== null) move(dragIndex, dropIndex > dragIndex ? dropIndex - 1 : dropIndex);
        endDrag();
      }}
    >
      {items.map((item, index) => {
        const key = keys[index];
        const label = describeItem(item);
        const canMove = items.length > 1;
        const lineAbove = indicatorAt === index;
        const lineBelow = indicatorAt === items.length && index === items.length - 1;
        return (
          <div
            key={key}
            style={{
              display: 'flex',
              gap: '0.25rem',
              marginBottom: '0.35rem',
              borderRadius: '4px',
              opacity: index === dragIndex ? 0.4 : 1,
              boxShadow: lineAbove
                ? '0 -3px 0 var(--accent-primary)'
                : lineBelow
                  ? '0 3px 0 var(--accent-primary)'
                  : undefined
            }}
            onDragOver={e => {
              if (!isDragging) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const next = e.clientY < rect.top + rect.height / 2 ? index : index + 1;
              if (next !== dropIndex) setDropIndex(next);
            }}
          >
            {/* A span, not a <button>: Firefox does not drag buttons. */}
            <span
              ref={el => {
                if (el) handles.current.set(key, el);
                else handles.current.delete(key);
              }}
              role="button"
              tabIndex={canMove ? 0 : -1}
              aria-disabled={!canMove}
              aria-label={`Mover ${label}. Arraste, ou use as setas para cima e para baixo.`}
              title={canMove ? 'Arraste para reordenar (ou use as setas ↑ ↓)' : undefined}
              draggable={canMove}
              onDragStart={e => {
                e.dataTransfer.effectAllowed = 'move';
                // Firefox only starts a drag that carries data.
                e.dataTransfer.setData(DRAG_TYPE, key);
                // Drag the whole row, not just the small handle.
                const row = e.currentTarget.parentElement;
                if (row) {
                  const rect = row.getBoundingClientRect();
                  e.dataTransfer.setDragImage(row, e.clientX - rect.left, e.clientY - rect.top);
                }
                setDragKey(key);
              }}
              onDragEnd={endDrag}
              onKeyDown={e => {
                const delta = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                if (!delta) return;
                e.preventDefault();
                focusAfterMove.current = key;
                move(index, index + delta);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                flexShrink: 0,
                borderRadius: '4px',
                color: 'var(--text-muted)',
                cursor: canMove ? 'grab' : 'default',
                opacity: canMove ? 1 : 0.35
              }}
            >
              <GripVertical size={14} aria-hidden="true" />
            </span>
            {renderItem(item, index)}
          </div>
        );
      })}
      <span aria-live="polite" style={VISUALLY_HIDDEN}>
        {announcement}
      </span>
    </div>
  );
}
