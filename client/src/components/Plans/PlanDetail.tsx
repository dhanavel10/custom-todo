import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUp, ArrowDown, Plus, Pencil, Trash2, Check, X, Sparkles, BookOpenCheck } from 'lucide-react';
import type { Plan, PlanItem } from '../../types';
import { nextItem, planStatus } from '../../lib/plans';
import { Button, EmptyState, IconButton, ProgressRing, Segmented, Skeleton, TaskCheck } from '../ui';
import './Plans.css';

interface Props {
  plan: Plan | null;
  onBack: () => void;
  onToggleItem: (item: PlanItem) => Promise<void>;
  onUpdatePlan: (id: string, body: { title?: string; description?: string | null }) => Promise<void>;
  onAddItem: (planId: string, body: { title: string; notes?: string | null }) => Promise<void>;
  onUpdateItem: (itemId: string, body: { title?: string; notes?: string | null }) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onReorderItems: (planId: string, itemIds: string[]) => Promise<void>;
}

type Filter = 'all' | 'todo' | 'completed';

export const PlanDetail = ({ plan, onBack, onToggleItem, onUpdatePlan, onAddItem, onUpdateItem, onDeleteItem, onReorderItems }: Props) => {
  const [filter, setFilter] = useState<Filter>('all');
  const [newTitle, setNewTitle] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [adding, setAdding] = useState(false);

  const [editingPlan, setEditingPlan] = useState(false);
  const [planTitle, setPlanTitle] = useState('');
  const [planDesc, setPlanDesc] = useState('');

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemTitle, setItemTitle] = useState('');
  const [itemNotes, setItemNotes] = useState('');

  const ordered = useMemo(() => {
    if (!plan) return [];
    return [...plan.items].sort((a, b) => a.dayNumber - b.dayNumber || Date.parse(a.createdAt || a.scheduledAt) - Date.parse(b.createdAt || b.scheduledAt));
  }, [plan]);

  const visible = useMemo(() => {
    if (filter === 'todo') return ordered.filter((i) => i.status !== 'COMPLETED');
    if (filter === 'completed') return ordered.filter((i) => i.status === 'COMPLETED');
    return ordered;
  }, [ordered, filter]);

  const back = (
    <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack} className="plan-back">
      All topics
    </Button>
  );

  if (!plan) {
    return (
      <div className="view-enter">
        {back}
        <div className="plan-hero">
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Skeleton w="45%" h={24} />
            <Skeleton w="70%" h={12} />
          </div>
          <Skeleton w={96} h={96} r={48} />
        </div>
      </div>
    );
  }

  const pct = plan.totalItems ? Math.round((plan.completedItems / plan.totalItems) * 100) : 0;
  const st = planStatus(plan);
  const next = nextItem(plan);
  const remaining = plan.items.filter((i) => i.status !== 'COMPLETED').length;

  const submitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setAdding(true);
    try {
      await onAddItem(plan.id, { title: newTitle.trim(), notes: newNotes.trim() || null });
      setNewTitle('');
      setNewNotes('');
    } finally {
      setAdding(false);
    }
  };

  const startEditPlan = () => {
    setPlanTitle(plan.title);
    setPlanDesc(plan.description || '');
    setEditingPlan(true);
  };

  const saveEditPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    await onUpdatePlan(plan.id, { title: planTitle.trim(), description: planDesc.trim() || null });
    setEditingPlan(false);
  };

  const startEditItem = (it: PlanItem) => {
    setEditingItemId(it.id);
    setItemTitle(it.title);
    setItemNotes(it.notes || '');
  };

  const saveEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItemId || !itemTitle.trim()) return;
    await onUpdateItem(editingItemId, { title: itemTitle.trim(), notes: itemNotes.trim() || null });
    setEditingItemId(null);
  };

  const moveItem = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= ordered.length) return;
    const ids = ordered.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    await onReorderItems(plan.id, ids);
  };

  return (
    <div className="view-enter">
      {back}
      <section className="plan-hero" style={{ ['--plan-c' as string]: st.tone }}>
        <div className="plan-hero-text">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`tag tag-sm tag-dot ${st.tag}`}>
              <span>{st.label}</span>
            </span>
            {!editingPlan && <IconButton icon={Pencil} size="sm" label="Edit topic" onClick={startEditPlan} />}
          </div>
          {editingPlan ? (
            <form onSubmit={saveEditPlan} className="plan-edit-form">
              <input className="input" value={planTitle} onChange={(e) => setPlanTitle(e.target.value)} placeholder="Topic name" autoFocus />
              <input className="input input-sm" value={planDesc} onChange={(e) => setPlanDesc(e.target.value)} placeholder="Goal or notes (optional)" />
              <div style={{ display: 'flex', gap: 6 }}>
                <Button type="submit" size="sm" variant="primary" icon={Check}>
                  Save
                </Button>
                <Button type="button" size="sm" variant="ghost" icon={X} onClick={() => setEditingPlan(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <>
              <h2>{plan.title}</h2>
              {plan.description && <p>{plan.description}</p>}
            </>
          )}
          <div className="plan-stack" aria-label="Progress">
            <i className="seg-done" style={{ width: `${plan.totalItems ? (plan.completedItems / plan.totalItems) * 100 : 0}%` }} />
          </div>
          <div className="plan-hero-stats">
            <div>
              <b>{plan.completedItems}</b>
              <span>learned</span>
            </div>
            <div>
              <b>{remaining}</b>
              <span>remaining</span>
            </div>
            <div>
              <b>{plan.totalItems}</b>
              <span>total concepts</span>
            </div>
          </div>
        </div>
        <ProgressRing value={pct} size={112} stroke={9} color={st.tone} label={`${pct}%`} labelSize={24} />
      </section>

      {next && (
        <div className="callout info plan-next-callout">
          <span className="callout-icon">
            <Sparkles />
          </span>
          <div className="callout-text">
            <strong>Up next: {next.title}</strong>
            {next.notes && <span> · {next.notes}</span>}
          </div>
        </div>
      )}

      <form className="concept-add-bar" onSubmit={submitAdd}>
        <Plus className="concept-add-icon" />
        <input
          type="text"
          className="concept-add-input"
          placeholder="Add a concept to this topic…"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          aria-label="New concept title"
        />
        {newTitle.trim() && (
          <input
            type="text"
            className="concept-add-notes"
            placeholder="Optional note…"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            aria-label="New concept notes"
          />
        )}
        <Button type="submit" size="sm" variant="primary" loading={adding} disabled={!newTitle.trim()}>
          Add concept
        </Button>
      </form>

      <div className="toolbar">
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          items={[
            { value: 'all', label: 'All', count: plan.items.length },
            { value: 'todo', label: 'To learn', count: remaining },
            { value: 'completed', label: 'Learned', count: plan.completedItems }
          ]}
        />
      </div>

      {visible.length === 0 ? (
        <EmptyState
          compact
          icon={BookOpenCheck}
          tone="var(--primary)"
          title={filter === 'todo' ? 'All concepts learned' : 'No concepts here'}
          description={filter === 'todo' ? 'You have completed every concept in this topic.' : 'Add a concept above to get started.'}
        />
      ) : (
        <ol className="concept-list">
          {visible.map((it, idx) => {
            const isNext = next?.id === it.id;
            const isEditing = editingItemId === it.id;
            const orderNum = ordered.findIndex((o) => o.id === it.id) + 1;
            return (
              <li key={it.id} className={`concept ${it.status === 'COMPLETED' ? 'completed' : ''} ${isNext ? 'is-next' : ''}`}>
                <span className="concept-num t-num">{orderNum}</span>
                <TaskCheck
                  checked={it.status === 'COMPLETED'}
                  onToggle={() => void onToggleItem(it)}
                  label={it.status === 'COMPLETED' ? 'Mark as not learned' : 'Mark as learned'}
                />
                {isEditing ? (
                  <form className="concept-edit-form" onSubmit={saveEditItem}>
                    <input className="input input-sm" value={itemTitle} onChange={(e) => setItemTitle(e.target.value)} placeholder="Concept title" autoFocus />
                    <input className="input input-sm" value={itemNotes} onChange={(e) => setItemNotes(e.target.value)} placeholder="Notes (optional)" />
                    <div className="concept-edit-actions">
                      <Button type="submit" size="sm" variant="primary" icon={Check}>
                        Save
                      </Button>
                      <Button type="button" size="sm" variant="ghost" icon={X} onClick={() => setEditingItemId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="concept-main">
                      <div className="concept-title">
                        <span className="task-title-text">{it.title}</span>
                        {isNext && <span className="tag tag-primary tag-sm">Up next</span>}
                      </div>
                      {it.notes && <p className="concept-notes">{it.notes}</p>}
                    </div>
                    <div className="concept-actions">
                      {filter === 'all' && ordered.length > 1 && (
                        <>
                          <IconButton icon={ArrowUp} size="sm" label="Move up" disabled={idx === 0} onClick={() => void moveItem(idx, -1)} />
                          <IconButton icon={ArrowDown} size="sm" label="Move down" disabled={idx === ordered.length - 1} onClick={() => void moveItem(idx, 1)} />
                        </>
                      )}
                      <IconButton icon={Pencil} size="sm" label="Edit concept" onClick={() => startEditItem(it)} />
                      <IconButton icon={Trash2} size="sm" tone="danger" label="Delete concept" onClick={() => void onDeleteItem(it.id)} />
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
