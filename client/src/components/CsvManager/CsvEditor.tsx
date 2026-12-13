import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  Columns3,
  Copy,
  Download,
  FileCode2,
  Rows3,
  Save,
  Table2,
  Trash2,
  AlertCircle
} from 'lucide-react';
import type { CsvFile } from '../../types';
import { api } from '../../lib/api';
import { parseCsvText, serializeCsvText, triggerBlobDownload } from '../../lib/csv';
import { Button, IconButton, SearchField, Segmented, useConfirm, useToast } from '../ui';
import './Csv.css';

interface Props {
  file: CsvFile;
  onUpdated: (file: CsvFile) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

type EditorMode = 'table' | 'raw';

export const CsvEditor = ({ file, onUpdated, onDelete, onClose }: Props) => {
  const toast = useToast();
  const confirm = useConfirm();

  const [name, setName] = useState(file.name);
  const [description, setDescription] = useState(file.description ?? '');
  const [headers, setHeaders] = useState<string[]>(file.headers);
  const [rows, setRows] = useState<string[][]>(file.rows);
  const [rawText, setRawText] = useState(file.content);
  const [mode, setMode] = useState<EditorMode>('table');
  const [rowFilter, setRowFilter] = useState('');
  const [sortCol, setSortCol] = useState<{ index: number; dir: 'asc' | 'desc' } | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [rawError, setRawError] = useState<string | null>(null);

  useEffect(() => {
    setName(file.name);
    setDescription(file.description ?? '');
    setHeaders(file.headers);
    setRows(file.rows);
    setRawText(file.content);
    setDirty(false);
    setRawError(null);
  }, [file.id, file.updatedAt]);

  const handleModeChange = (nextMode: EditorMode) => {
    if (nextMode === mode) return;
    if (nextMode === 'raw') {
      setRawText(serializeCsvText(headers, rows));
      setRawError(null);
      setMode('raw');
      return;
    }
    try {
      const parsed = parseCsvText(rawText);
      setHeaders(parsed.headers.length ? parsed.headers : ['Column 1']);
      setRows(parsed.headers.length ? parsed.rows : [['']]);
      setRawError(null);
      setMode('table');
    } catch (err) {
      setRawError(err instanceof Error ? err.message : 'Malformed CSV');
      toast({ kind: 'error', title: 'Fix CSV syntax before switching to Table view' });
    }
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast({ kind: 'error', title: 'CSV file name cannot be empty' });
      return;
    }
    setSaving(true);
    try {
      const payload =
        mode === 'raw'
          ? { name: trimmedName, description: description.trim() || null, content: rawText }
          : { name: trimmedName, description: description.trim() || null, headers, rows };

      const saved = await api.csv.update(file.id, payload);
      setName(saved.name);
      setDescription(saved.description ?? '');
      setHeaders(saved.headers);
      setRows(saved.rows);
      setRawText(saved.content);
      setDirty(false);
      setRawError(null);
      onUpdated(saved);
      toast({ title: 'CSV saved', description: `${saved.rowCount} rows · ${saved.colCount} columns` });
    } catch (err) {
      toast({ kind: 'error', title: 'Could not save CSV', description: err instanceof Error ? err.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/Cmd + S shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleDownload = async () => {
    try {
      const blob = await api.csv.download(file.id);
      triggerBlobDownload(blob, name || file.name);
    } catch {
      toast({ kind: 'error', title: 'Could not download CSV' });
    }
  };

  const handleDelete = async () => {
    const ok = await confirm({
      title: `Delete "${file.name}"?`,
      message: 'This CSV file will be permanently removed from your application workspace.',
      confirmLabel: 'Delete',
      danger: true
    });
    if (!ok) return;
    onDelete(file.id);
  };

  const updateCell = (rowIndex: number, colIndex: number, value: string) => {
    setRows((prev) => prev.map((r, ri) => (ri === rowIndex ? r.map((c, ci) => (ci === colIndex ? value : c)) : r)));
    setDirty(true);
  };

  const updateHeader = (colIndex: number, value: string) => {
    setHeaders((prev) => prev.map((h, ci) => (ci === colIndex ? value : h)));
    setDirty(true);
  };

  const addRow = () => {
    setRows((prev) => [...prev, headers.map(() => '')]);
    setDirty(true);
  };

  const duplicateRow = (rowIndex: number) => {
    setRows((prev) => {
      const copy = [...prev];
      copy.splice(rowIndex + 1, 0, [...prev[rowIndex]]);
      return copy;
    });
    setDirty(true);
  };

  const deleteRow = (rowIndex: number) => {
    setRows((prev) => prev.filter((_, ri) => ri !== rowIndex));
    setDirty(true);
  };

  const addColumn = () => {
    const nextIdx = headers.length + 1;
    setHeaders((prev) => [...prev, `Column ${nextIdx}`]);
    setRows((prev) => prev.map((r) => [...r, '']));
    setDirty(true);
  };

  const deleteColumn = async (colIndex: number) => {
    if (headers.length <= 1) {
      toast({ kind: 'info', title: 'At least one column is required' });
      return;
    }
    const ok = await confirm({
      title: `Remove column "${headers[colIndex] || `Column ${colIndex + 1}`}"?`,
      message: 'All cell values in this column will be removed.',
      confirmLabel: 'Remove',
      danger: true
    });
    if (!ok) return;
    setHeaders((prev) => prev.filter((_, ci) => ci !== colIndex));
    setRows((prev) => prev.map((r) => r.filter((_, ci) => ci !== colIndex)));
    if (sortCol?.index === colIndex) setSortCol(null);
    setDirty(true);
  };

  const toggleSort = (colIndex: number) => {
    const nextDir: 'asc' | 'desc' = sortCol?.index === colIndex && sortCol.dir === 'asc' ? 'desc' : 'asc';
    setSortCol({ index: colIndex, dir: nextDir });
    setRows((prev) =>
      [...prev].sort((a, b) => {
        const av = (a[colIndex] ?? '').trim();
        const bv = (b[colIndex] ?? '').trim();
        const an = Number(av);
        const bn = Number(bv);
        const bothNum = av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn);
        const cmp = bothNum ? an - bn : av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' });
        return nextDir === 'asc' ? cmp : -cmp;
      })
    );
    setDirty(true);
  };

  const filteredRowIndices = useMemo(() => {
    const q = rowFilter.trim().toLowerCase();
    if (!q) return rows.map((_, idx) => idx);
    return rows
      .map((r, idx) => ({ r, idx }))
      .filter(({ r }) => r.some((cell) => cell.toLowerCase().includes(q)))
      .map(({ idx }) => idx);
  }, [rows, rowFilter]);

  return (
    <div className="csv-editor">
      <div className="csv-editor-bar">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onClose}>
          All CSVs
        </Button>

        <Segmented<EditorMode>
          value={mode}
          onChange={handleModeChange}
          ariaLabel="CSV editor mode"
          items={[
            { value: 'table', label: 'Table', icon: Table2 },
            { value: 'raw', label: 'Raw CSV', icon: FileCode2 }
          ]}
        />

        <div className="note-bar-spacer" />

        <span className={`save-state ${dirty ? 'unsaved' : 'saved'}`}>
          {dirty ? <span className="save-dot" /> : <Check />}
          {saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}
        </span>

        <Button variant="primary" size="sm" icon={Save} loading={saving} onClick={handleSave} disabled={!dirty && !saving}>
          Save
        </Button>
        <IconButton icon={Download} label="Download .csv" size="sm" onClick={handleDownload} />
        <IconButton icon={Trash2} label="Delete CSV" size="sm" tone="danger" onClick={handleDelete} />
      </div>

      <div className="csv-editor-meta">
        <input
          className="csv-name-input"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
          }}
          placeholder="sheet-name.csv"
          aria-label="CSV file name"
        />
        <span className="t-meta t-num">
          {rows.length} {rows.length === 1 ? 'row' : 'rows'} · {headers.length} {headers.length === 1 ? 'column' : 'columns'}
        </span>
      </div>

      <input
        className="csv-desc-input"
        value={description}
        onChange={(e) => {
          setDescription(e.target.value);
          setDirty(true);
        }}
        placeholder="Add an optional description for this app-scoped CSV..."
        aria-label="CSV description"
      />

      {mode === 'table' ? (
        <>
          <div className="csv-table-controls">
            <SearchField value={rowFilter} onChange={setRowFilter} placeholder="Filter rows..." />
            <div className="csv-toolbar-actions">
              <Button variant="secondary" size="sm" icon={Rows3} onClick={addRow}>
                Add row
              </Button>
              <Button variant="secondary" size="sm" icon={Columns3} onClick={addColumn}>
                Add column
              </Button>
            </div>
          </div>

          <div className="csv-table-wrap">
            <table className="csv-table">
              <thead>
                <tr>
                  <th className="csv-row-num-col">#</th>
                  {headers.map((h, ci) => (
                    <th key={ci}>
                      <div className="csv-th-inner">
                        <input
                          className="csv-th-input"
                          value={h}
                          onChange={(e) => updateHeader(ci, e.target.value)}
                          aria-label={`Column ${ci + 1} header`}
                        />
                        <IconButton
                          icon={ArrowUpDown}
                          label={`Sort by ${h || `Column ${ci + 1}`}`}
                          size="sm"
                          active={sortCol?.index === ci}
                          onClick={() => toggleSort(ci)}
                        />
                        <IconButton
                          icon={Trash2}
                          label={`Remove column ${h || ci + 1}`}
                          size="sm"
                          tone="danger"
                          onClick={() => deleteColumn(ci)}
                        />
                      </div>
                    </th>
                  ))}
                  <th className="csv-row-actions-col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRowIndices.length === 0 ? (
                  <tr>
                    <td colSpan={headers.length + 2} style={{ padding: '28px', textAlign: 'center', color: 'var(--text-3)' }}>
                      {rows.length === 0 ? 'No rows yet. Click "Add row" to start adding data.' : 'No rows match your filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredRowIndices.map((ri) => (
                    <tr key={ri}>
                      <td className="csv-row-num-col">{ri + 1}</td>
                      {headers.map((_, ci) => (
                        <td key={ci}>
                          <input
                            className="csv-cell-input"
                            value={rows[ri]?.[ci] ?? ''}
                            onChange={(e) => updateCell(ri, ci, e.target.value)}
                            aria-label={`Row ${ri + 1} ${headers[ci] || `Column ${ci + 1}`}`}
                          />
                        </td>
                      ))}
                      <td className="csv-row-actions-col">
                        <div style={{ display: 'inline-flex', gap: 2 }}>
                          <IconButton icon={Copy} label="Duplicate row" size="sm" onClick={() => duplicateRow(ri)} />
                          <IconButton icon={Trash2} label="Delete row" size="sm" tone="danger" onClick={() => deleteRow(ri)} />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="csv-raw-wrap">
          {rawError && (
            <div className="csv-raw-error" role="alert">
              <AlertCircle size={15} />
              <span>{rawError}</span>
            </div>
          )}
          <textarea
            className="csv-raw-textarea"
            value={rawText}
            onChange={(e) => {
              const val = e.target.value;
              setRawText(val);
              setDirty(true);
              try {
                parseCsvText(val);
                setRawError(null);
              } catch (err) {
                setRawError(err instanceof Error ? err.message : 'Malformed CSV');
              }
            }}
            spellCheck={false}
            aria-label="Raw CSV content"
          />
        </div>
      )}
    </div>
  );
};
