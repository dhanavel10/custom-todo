import { useEffect, useState } from 'react';
import { GraduationCap, Sparkles } from 'lucide-react';
import type { NewPlanItem } from '../../types';
import { parseConcepts } from '../../lib/plans';
import { Button, Dialog } from '../ui';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreate: (body: { title: string; description?: string; items: NewPlanItem[] }) => Promise<void>;
}

const PREVIEW_MAX = 10;

export const NewPlanDialog = ({ open, onClose, onCreate }: Props) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [concepts, setConcepts] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setError('');
  }, [open]);

  const preview = concepts.trim() ? parseConcepts(concepts) : [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Give your topic a name.');
      return;
    }
    if (preview.length === 0) {
      setError('Add at least one concept (one per line).');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreate({ title: title.trim(), description: description.trim() || undefined, items: preview });
      setTitle('');
      setDescription('');
      setConcepts('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create topic');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      width={720}
      icon={GraduationCap}
      title="New study topic"
      subtitle="Add a topic and list the concepts you want to master."
      footer={
        <>
          {error ? (
            <span className="t-caption" style={{ color: 'var(--coral)' }}>
              {error}
            </span>
          ) : (
            <span className="t-meta">{preview.length ? `${preview.length} ${preview.length === 1 ? 'concept' : 'concepts'} ready` : 'Paste or type concepts one per line'}</span>
          )}
          <span className="spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="new-plan-form" loading={saving}>
            Create topic
          </Button>
        </>
      }
    >
      <form id="new-plan-form" onSubmit={submit} className="new-plan">
        <div className="new-plan-form">
          <div className="field">
            <label className="field-label" htmlFor="plan-title">
              Topic name
            </label>
            <input id="plan-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. System Design, React Internals" autoFocus />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="plan-desc">
              Goal or notes <span className="muted">(optional)</span>
            </label>
            <input id="plan-desc" className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What do you want to understand?" />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="plan-concepts">
              Concepts <span className="muted">— one per line</span>
            </label>
            <textarea
              id="plan-concepts"
              className="textarea"
              rows={9}
              value={concepts}
              onChange={(e) => setConcepts(e.target.value)}
              placeholder={'Load balancing\nCaching strategies\nDatabase sharding\nMessage queues'}
            />
            <span className="field-hint">Prefixes like “1.” or “-” are cleaned automatically. You can add or reorder concepts later.</span>
          </div>
        </div>

        <aside className="new-plan-preview" aria-label="Concepts preview">
          <div className="t-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={12} /> Concept list
          </div>
          {preview.length === 0 ? (
            <div className="preview-empty">Your concepts will appear here in order as you type.</div>
          ) : (
            <ol className="preview-list">
              {preview.slice(0, PREVIEW_MAX).map((it, i) => (
                <li key={i} style={{ animationDelay: `${i * 25}ms` }}>
                  <span className="preview-day">{i + 1}</span>
                  <span className="preview-title">{it.title}</span>
                </li>
              ))}
              {preview.length > PREVIEW_MAX && <li className="preview-more">+ {preview.length - PREVIEW_MAX} more</li>}
            </ol>
          )}
        </aside>
      </form>
    </Dialog>
  );
};
