import { useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  Lightbulb,
  Lock,
  Plus,
  SearchX,
  Trash2,
  Upload
} from 'lucide-react';
import type { CsvFile, CsvFileSummary } from '../types';
import { api } from '../lib/api';
import { formatRelativeDate } from '../lib/date';
import { triggerBlobDownload } from '../lib/csv';
import { Button, Dialog, EmptyState, IconButton, useConfirm, useToast } from '../components/ui';
import '../components/CsvManager/Csv.css';

interface Props {
  files: CsvFileSummary[];
  searchQuery: string;
  onOpen: (file: CsvFile) => void;
  onCreated: (file: CsvFile) => void;
  onDeleted: (id: string) => void;
}

export const CsvView = ({ files, searchQuery, onOpen, onCreated, onDeleted }: Props) => {
  const toast = useToast();
  const confirm = useConfirm();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCols, setNewCols] = useState('Name, Status, Notes');
  const [importName, setImportName] = useState('');
  const [importContent, setImportContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const q = searchQuery.trim().toLowerCase();
  const visible = files.filter(
    (f) =>
      !q ||
      f.name.toLowerCase().includes(q) ||
      (f.description ?? '').toLowerCase().includes(q) ||
      f.headers.some((h) => h.toLowerCase().includes(q))
  );

  const handleOpen = async (id: string) => {
    setOpeningId(id);
    try {
      const full = await api.csv.get(id);
      onOpen(full);
    } catch {
      toast({ kind: 'error', title: 'Could not open CSV file' });
    } finally {
      setOpeningId(null);
    }
  };

  const handleCreateBlank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      toast({ kind: 'error', title: 'Please enter a CSV file name' });
      return;
    }
    const headers = newCols
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const finalHeaders = headers.length ? headers : ['Column 1', 'Column 2'];

    setSubmitting(true);
    try {
      const created = await api.csv.create({
        name: newName.trim(),
        description: newDesc.trim() || undefined,
        headers: finalHeaders,
        rows: [finalHeaders.map(() => '')]
      });
      onCreated(created);
      onOpen(created);
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      setNewCols('Name, Status, Notes');
      toast({ title: 'CSV created', description: created.name });
    } catch (err) {
      toast({ kind: 'error', title: 'Could not create CSV', description: err instanceof Error ? err.message : undefined });
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importName.trim()) {
      toast({ kind: 'error', title: 'Please enter a file name' });
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.csv.create({
        name: importName.trim(),
        content: importContent
      });
      onCreated(created);
      onOpen(created);
      setImportOpen(false);
      setImportName('');
      setImportContent('');
      toast({ title: 'CSV imported into app scope', description: `${created.rowCount} rows loaded` });
    } catch (err) {
      toast({ kind: 'error', title: 'Could not import CSV', description: err instanceof Error ? err.message : undefined });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    try {
      const text = await picked.text();
      setImportName(picked.name);
      setImportContent(text);
      setImportOpen(true);
    } catch {
      toast({ kind: 'error', title: 'Could not read selected file' });
    }
  };

  const handleSnapshot = async (source: 'tasks' | 'notes') => {
    setSubmitting(true);
    try {
      const created = await api.csv.create({ source });
      onCreated(created);
      onOpen(created);
      toast({
        title: source === 'tasks' ? 'Tasks CSV created' : 'Notes CSV created',
        description: `${created.rowCount} rows from your ${source}`
      });
    } catch (err) {
      toast({ kind: 'error', title: 'Could not generate CSV', description: err instanceof Error ? err.message : undefined });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownload = async (file: CsvFileSummary) => {
    try {
      const blob = await api.csv.download(file.id);
      triggerBlobDownload(blob, file.name);
    } catch {
      toast({ kind: 'error', title: 'Could not download CSV' });
    }
  };

  const handleDelete = async (file: CsvFileSummary) => {
    const ok = await confirm({
      title: `Delete "${file.name}"?`,
      message: 'This CSV file will be permanently removed from your application workspace.',
      confirmLabel: 'Delete',
      danger: true
    });
    if (!ok) return;
    try {
      await api.csv.delete(file.id);
      onDeleted(file.id);
      toast({ kind: 'info', title: 'CSV deleted' });
    } catch {
      toast({ kind: 'error', title: 'Could not delete CSV' });
    }
  };

  return (
    <>
      <div className="csv-scope-banner">
        <Lock />
        <span>Closed to your application workspace · Private per account</span>
      </div>

      <div className="view-toolbar">
        <div className="csv-toolbar-actions">
          <Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>
            New CSV
          </Button>
          <Button variant="secondary" size="sm" icon={Upload} onClick={() => fileInputRef.current?.click()}>
            Import .csv
          </Button>
          <Button variant="soft" size="sm" icon={CheckSquare} disabled={submitting} onClick={() => handleSnapshot('tasks')}>
            From Tasks
          </Button>
          <Button variant="soft" size="sm" icon={Lightbulb} disabled={submitting} onClick={() => handleSnapshot('notes')}>
            From Notes
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: 'none' }}
            onChange={handleFilePicked}
          />
        </div>
        <span className="t-meta t-num">
          {visible.length} {visible.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      {visible.length === 0 ? (
        q ? (
          <EmptyState icon={SearchX} title="No matching CSV files" description="Try another search term." />
        ) : (
          <EmptyState
            icon={FileSpreadsheet}
            title="No CSV files yet"
            description="Create a new spreadsheet, import a .csv into your private app scope, or snapshot your Tasks or Notes."
            action={
              <Button variant="primary" icon={Plus} onClick={() => setCreateOpen(true)}>
                Create your first CSV
              </Button>
            }
          />
        )
      ) : (
        <div className="csv-grid">
          {visible.map((file, idx) => (
            <article
              key={file.id}
              className="csv-card"
              role="button"
              tabIndex={0}
              onClick={() => handleOpen(file.id)}
              onKeyDown={(e) => e.key === 'Enter' && handleOpen(file.id)}
              style={{ animationDelay: `${Math.min(idx, 12) * 30}ms` }}
            >
              <div className="csv-card-head">
                <div className="csv-card-title-wrap">
                  <span className="csv-card-icon">
                    <FileSpreadsheet />
                  </span>
                  <div>
                    <h3 className="csv-card-title">{file.name}</h3>
                    <span className="t-meta t-num">
                      {file.rowCount} {file.rowCount === 1 ? 'row' : 'rows'} · {file.colCount} {file.colCount === 1 ? 'col' : 'cols'}
                    </span>
                  </div>
                </div>
                {openingId === file.id && <span className="t-meta">Opening…</span>}
              </div>

              {file.description && <p className="csv-card-desc">{file.description}</p>}

              {file.headers.length > 0 && (
                <div className="csv-card-cols">
                  {file.headers.slice(0, 4).map((h, i) => (
                    <span key={i} className="csv-col-chip">
                      {h || `Col ${i + 1}`}
                    </span>
                  ))}
                  {file.headers.length > 4 && <span className="csv-col-chip">+{file.headers.length - 4}</span>}
                </div>
              )}

              <footer className="csv-card-foot">
                <span>Updated {formatRelativeDate(file.updatedAt)}</span>
                <div className="csv-card-actions" onClick={(e) => e.stopPropagation()}>
                  <IconButton icon={Download} label="Download .csv" size="sm" tipPos="top" onClick={() => handleDownload(file)} />
                  <IconButton icon={Trash2} label="Delete CSV" size="sm" tipPos="top" tone="danger" onClick={() => handleDelete(file)} />
                </div>
              </footer>
            </article>
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New CSV file"
        subtitle="Stored privately inside your application workspace"
        icon={FileSpreadsheet}
        width={460}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={submitting} onClick={handleCreateBlank}>
              Create CSV
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateBlank}>
          <div className="csv-form-field">
            <label htmlFor="csv-new-name">File name</label>
            <input
              id="csv-new-name"
              className="csv-form-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. sprint-tracker.csv"
              autoFocus
            />
          </div>
          <div className="csv-form-field">
            <label htmlFor="csv-new-cols">Columns (comma-separated)</label>
            <input
              id="csv-new-cols"
              className="csv-form-input"
              value={newCols}
              onChange={(e) => setNewCols(e.target.value)}
              placeholder="Name, Status, Priority, Notes"
            />
          </div>
          <div className="csv-form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="csv-new-desc">Description (optional)</label>
            <input
              id="csv-new-desc"
              className="csv-form-input"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="What this sheet tracks..."
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import CSV into app"
        subtitle="Parsed and stored inside your application scope"
        icon={Upload}
        width={520}
        footer={
          <>
            <Button variant="ghost" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" loading={submitting} onClick={handleImportSubmit}>
              Import CSV
            </Button>
          </>
        }
      >
        <form onSubmit={handleImportSubmit}>
          <div className="csv-form-field">
            <label htmlFor="csv-import-name">File name</label>
            <input
              id="csv-import-name"
              className="csv-form-input"
              value={importName}
              onChange={(e) => setImportName(e.target.value)}
              placeholder="imported-data.csv"
            />
          </div>
          <div className="csv-form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="csv-import-content">CSV content</label>
            <textarea
              id="csv-import-content"
              className="csv-form-textarea"
              rows={8}
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
              placeholder="Column 1,Column 2&#10;Value A,Value B"
            />
          </div>
        </form>
      </Dialog>
    </>
  );
};
