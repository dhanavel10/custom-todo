import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, GraduationCap, Ellipsis, ArrowUpRight, BookOpenCheck, Sparkles, SearchX, Layers } from 'lucide-react';
import type { NewPlanItem, Plan, PlanSummary } from '../../types';
import { api } from '../../lib/api';
import { nextItem, planStatus, type PlanStatus } from '../../lib/plans';
import { getClickStats, recordClick, viewScore } from '../../lib/clickTracker';
import { Button, EmptyState, IconButton, Menu, MenuItem, ProgressRing, SearchField, Segmented, Skeleton, useConfirm } from '../ui';
import { NewPlanDialog } from './NewPlanDialog';
import './Plans.css';

interface Props {
  plans: PlanSummary[];
  onCreate: (body: { title: string; description?: string; items: NewPlanItem[] }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onOpen: (id: string) => void;
}

type StatusFilter = 'all' | PlanStatus;
type SortBy = 'viewed' | 'recent' | 'numeric' | 'alpha' | 'progress' | 'remaining';

const MAX_DOTS = 42;

export const PlansView = ({ plans, onCreate, onDelete, onOpen }: Props) => {
  const confirm = useConfirm();
  const [showForm, setShowForm] = useState(false);
  const [details, setDetails] = useState<Record<string, Plan>>({});
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('viewed');
  const [query, setQuery] = useState('');
  const [clickStats, setClickStats] = useState(() => getClickStats('studyplan'));

  const handleOpen = (plan: PlanSummary) => {
    recordClick('studyplan', plan.title, plan.id);
    setClickStats(getClickStats('studyplan'));
    onOpen(plan.id);
  };

  const favPlan = useMemo(() => {
    if (!clickStats.favCategory) return null;
    const match = plans.find((p) =>
      clickStats.favCategory?.itemId ? p.id === clickStats.favCategory.itemId : p.title === clickStats.favCategory?.name
    );
    return match ? { id: match.id, title: match.title, clicks: clickStats.favCategory.clicks } : null;
  }, [clickStats.favCategory, plans]);

  // Load concept-level detail for each topic so cards can show the next concept and progress dots
  const signature = useMemo(() => plans.map((p) => `${p.id}:${p.completedItems}:${p.totalItems}:${p.updatedAt}`).join('|'), [plans]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(plans.map((p) => api.plans.get(p.id).catch(() => null))).then((list) => {
      if (cancelled) return;
      const map: Record<string, Plan> = {};
      for (const p of list) if (p) map[p.id] = p;
      setDetails(map);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const totals = useMemo(() => {
    const t = plans.reduce(
      (a, p) => {
        const doneTopic = p.totalItems > 0 && p.completedItems === p.totalItems ? 1 : 0;
        return { items: a.items + p.totalItems, done: a.done + p.completedItems, completedTopics: a.completedTopics + doneTopic };
      },
      { items: 0, done: 0, completedTopics: 0 }
    );
    return { ...t, pct: t.items ? Math.round((t.done / t.items) * 100) : 0 };
  }, [plans]);

  const statusCounts = useMemo(() => {
    const c = { all: plans.length, active: 0, upcoming: 0, done: 0 };
    for (const p of plans) c[planStatus(p).key]++;
    return c;
  }, [plans]);

  const organized = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = plans.filter((p) => {
      if (statusFilter !== 'all' && planStatus(p).key !== statusFilter) return false;
      if (q && !p.title.toLowerCase().includes(q) && !(p.description ?? '').toLowerCase().includes(q)) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'viewed') {
        const sa = viewScore(clickStats, a.title, a.id);
        const sb = viewScore(clickStats, b.title, b.id);
        return sb.clicks - sa.clicks || sb.lastTs - sa.lastTs || Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
      }
      if (sortBy === 'numeric') {
        return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) || Date.parse(a.createdAt) - Date.parse(b.createdAt);
      }
      if (sortBy === 'alpha') return a.title.localeCompare(b.title);
      if (sortBy === 'progress') {
        const pa = a.totalItems ? a.completedItems / a.totalItems : 0;
        const pb = b.totalItems ? b.completedItems / b.totalItems : 0;
        return pb - pa || a.title.localeCompare(b.title);
      }
      if (sortBy === 'remaining') {
        return b.totalItems - b.completedItems - (a.totalItems - a.completedItems);
      }
      return Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
    });
  }, [plans, statusFilter, sortBy, query, clickStats]);

  return (
    <div className="view-enter">
      <div className="plans-head">
        <div>
          <h2 className="t-page">Study topics &amp; concepts</h2>
          <p className="t-caption">Organize what you're learning by topic, break each one into concepts, and check them off at your own pace.</p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => setShowForm(true)}>
          New topic
        </Button>
      </div>

      {plans.length > 0 && (
        <>
          <div className="plans-overview">
            <div>
              <b className="t-num">{plans.length}</b>
              <span>{plans.length === 1 ? 'topic' : 'topics'}</span>
            </div>
            <div>
              <b className="t-num">
                {totals.done}
                <em>/{totals.items}</em>
              </b>
              <span>concepts learned</span>
            </div>
            <div>
              <b className="t-num">{totals.completedTopics}</b>
              <span>completed {totals.completedTopics === 1 ? 'topic' : 'topics'}</span>
            </div>
            <div>
              <b className="t-num">{clickStats.totalClicks}</b>
              <span>clicks (7d)</span>
            </div>
            <div className="plans-overview-fav">
              {favPlan ? (
                <button
                  type="button"
                  className="plans-fav-pill tag tag-primary"
                  onClick={() => handleOpen(plans.find((p) => p.id === favPlan.id)!)}
                  title={`Open ${favPlan.title}`}
                >
                  <Sparkles />
                  <span>{favPlan.title}</span>
                  <em className="t-num">{favPlan.clicks}</em>
                </button>
              ) : clickStats.favCategory ? (
                <b className="plans-fav-text">{clickStats.favCategory.name}</b>
              ) : (
                <b className="t-num">—</b>
              )}
              <span>fav topic (7d)</span>
            </div>
            <div className="plans-overview-bar">
              <span className="progress">
                <span className="progress-fill" style={{ width: `${totals.pct}%`, display: 'block' }} />
              </span>
              <span className="t-meta t-num">{totals.pct}% overall</span>
            </div>
          </div>

          <div className="toolbar plans-toolbar">
            <div className="toolbar-left">
              <Segmented
                size="sm"
                value={statusFilter}
                onChange={setStatusFilter}
                items={[
                  { value: 'all', label: 'All', count: statusCounts.all },
                  { value: 'active', label: 'In progress', count: statusCounts.active },
                  { value: 'upcoming', label: 'Not started', count: statusCounts.upcoming },
                  { value: 'done', label: 'Completed', count: statusCounts.done }
                ]}
              />
            </div>
            <div className="toolbar-right">
              <SearchField value={query} onChange={setQuery} placeholder="Filter topics…" className="plans-search" />
              <select className="select input-sm plans-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)} aria-label="Sort topics">
                <option value="viewed">Most viewed</option>
                <option value="recent">Recently updated</option>
                <option value="numeric">1, 2, 3…</option>
                <option value="alpha">A – Z</option>
                <option value="progress">Most progress</option>
                <option value="remaining">Most remaining</option>
              </select>
            </div>
          </div>
        </>
      )}

      {plans.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="No study topics yet"
          description="Create a topic and list the concepts you want to learn — add, edit, and reorder them anytime."
          action={
            <Button variant="primary" icon={Plus} onClick={() => setShowForm(true)}>
              Create your first topic
            </Button>
          }
        />
      ) : organized.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="No topics match"
          description="Try clearing the search or switching the status filter."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setQuery('');
                setStatusFilter('all');
              }}
            >
              Reset filters
            </Button>
          }
        />
      ) : (
        <div className="plans-grid">
          {organized.map((plan, i) => {
            const pct = plan.totalItems ? Math.round((plan.completedItems / plan.totalItems) * 100) : 0;
            const st = planStatus(plan);
            const detail = details[plan.id];
            const next = detail ? nextItem(detail) : null;
            const items = detail ? [...detail.items].sort((a, b) => a.dayNumber - b.dayNumber || Date.parse(a.createdAt || a.scheduledAt) - Date.parse(b.createdAt || b.scheduledAt)) : [];
            return (
              <article
                key={plan.id}
                className={`plan-card status-${st.key}`}
                style={{ ['--plan-c' as string]: st.tone, animationDelay: `${i * 40}ms` }}
                onClick={() => handleOpen(plan)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && handleOpen(plan)}
              >
                <header className="plan-card-head">
                  <span className={`tag tag-sm tag-dot ${st.tag}`}>
                    <span>{st.label}</span>
                  </span>
                  <div onClick={(e) => e.stopPropagation()}>
                    <Menu trigger={(p) => <IconButton {...p} icon={Ellipsis} label="Topic options" size="sm" />}>
                      {(close) => (
                        <>
                          <MenuItem
                            icon={ArrowUpRight}
                            onSelect={() => {
                              close();
                              handleOpen(plan);
                            }}
                          >
                            Open topic
                          </MenuItem>
                          <MenuItem
                            icon={Trash2}
                            danger
                            onSelect={async () => {
                              close();
                              const ok = await confirm({
                                title: `Delete “${plan.title}”?`,
                                message: 'This removes the topic and all of its concepts. This cannot be undone.',
                                confirmLabel: 'Delete topic',
                                danger: true
                              });
                              if (ok) await onDelete(plan.id);
                            }}
                          >
                            Delete topic
                          </MenuItem>
                        </>
                      )}
                    </Menu>
                  </div>
                </header>

                <div className="plan-card-main">
                  <div className="plan-card-text">
                    <h3>{plan.title}</h3>
                    {plan.description && <p>{plan.description}</p>}
                    <div className="plan-card-stats">
                      <span>
                        <b>{plan.completedItems}</b>/{plan.totalItems} learned
                      </span>
                      <span>
                        <Layers size={12} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 3 }} />
                        {plan.totalItems - plan.completedItems} left
                      </span>
                    </div>
                  </div>
                  <ProgressRing value={pct} size={64} stroke={6} color={st.tone} label={`${pct}%`} labelSize={14} />
                </div>

                <div className="plan-dots" aria-hidden="true">
                  {detail
                    ? items.slice(0, MAX_DOTS).map((it) => <i key={it.id} className={`dot-${it.status === 'COMPLETED' ? 'completed' : 'pending'} ${next?.id === it.id ? 'is-next' : ''}`} title={it.title} />)
                    : Array.from({ length: Math.min(plan.totalItems, MAX_DOTS) }).map((_, j) => <i key={j} className="dot-skeleton" />)}
                  {plan.totalItems > MAX_DOTS && <em>+{plan.totalItems - MAX_DOTS}</em>}
                </div>

                <footer className="plan-card-foot">
                  {st.key === 'done' ? (
                    <span className="plan-next done">
                      <BookOpenCheck /> Every concept covered
                    </span>
                  ) : detail ? (
                    next ? (
                      <span className="plan-next">
                        <Sparkles />
                        <span className="plan-next-label">Next</span>
                        <span className="plan-next-title">{next.title}</span>
                      </span>
                    ) : (
                      <span className="plan-next muted">No concepts yet</span>
                    )
                  ) : (
                    <Skeleton w="70%" h={12} />
                  )}
                </footer>
              </article>
            );
          })}
          <button className="plan-card plan-new" onClick={() => setShowForm(true)}>
            <span className="note-new-icon">
              <Plus />
            </span>
            <span>Add a new topic</span>
          </button>
        </div>
      )}

      <NewPlanDialog open={showForm} onClose={() => setShowForm(false)} onCreate={onCreate} />
    </div>
  );
};
