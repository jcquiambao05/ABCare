import { useState } from 'react';
import { FileText, ImageIcon, Trash2, Upload } from 'lucide-react';
import { toast } from '../hooks/useToast';
import { formatDate } from '../lib/format';
import type { ChartImage } from '../types/index';
import { buttonClass, Card, ConfirmDialog, EmptyState, KebabMenu, Modal, Notice, Spinner } from './ui';

/** Photos and PDF scans of the paper chart */
export default function RecordFiles({ patientId, files, token, canEdit, onChanged }: {
  patientId: string;
  files: ChartImage[];
  token: string;
  canEdit: boolean;
  onChanged: () => Promise<void>;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<ChartImage | null>(null);
  const [deleting, setDeleting] = useState<ChartImage | null>(null);

  // Not api(): it sends JSON, and an upload needs the browser to set the form headers
  const request = async (path: string, init: RequestInit) => {
    const res = await fetch(path, { ...init, headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Server error ${res.status}`);
  };

  const upload = async (file: File) => {
    setUploading(true); setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      await request(`/api/patients/${patientId}/chart-image`, { method: 'POST', body });
      await onChanged();
    } catch (err) { setError((err as Error).message); }
    finally { setUploading(false); }
  };

  const remove = async (file: ChartImage) => {
    setDeleting(null);
    try {
      await request(`/api/chart-images/${file.id}`, { method: 'DELETE' });
      await onChanged();
      toast.success('File deleted.');
    } catch (err) { toast.error(`The file was not deleted: ${(err as Error).message}`); }
  };

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <label className={`${buttonClass()} self-start focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}>
          {uploading ? <Spinner /> : <Upload aria-hidden />} {uploading ? 'Uploading…' : 'Upload file'}
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={uploading}
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) upload(file); }} />
        </label>
      )}
      {error && <Notice tone="danger">{error}</Notice>}
      {!files.length ? <EmptyState icon={FileText} title="No files yet" message="Photos and PDF scans of the paper chart appear here." /> : (
        <ul className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-3">
          {files.map(f => {
            const isPdf = f.file_type === 'application/pdf';
            const name = `${isPdf ? 'PDF chart' : 'Chart image'}, ${formatDate(f.uploaded_at)}`;
            const Icon = isPdf ? FileText : ImageIcon;
            return (
              <li key={f.id}>
                <Card className="overflow-hidden">
                  {isPdf ? (
                    <a href={`/${f.file_path}`} target="_blank" rel="noopener noreferrer" className="flex h-36 flex-col items-center justify-center gap-2 bg-muted-bg text-13 text-text-3 hover:text-text">
                      <FileText aria-hidden className="size-[18px]" /> Open PDF
                    </a>
                  ) : (
                    <button type="button" aria-label={`View ${name}`} onClick={() => setPreview(f)} className="block w-full cursor-zoom-in">
                      <img src={`/${f.file_path}`} alt="" loading="lazy" className="h-36 w-full bg-muted-bg object-cover" />
                    </button>
                  )}
                  <div className="flex items-center gap-2 border-t border-border px-3 py-2 text-13">
                    <Icon aria-hidden className="size-4 shrink-0 text-text-muted" />
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {canEdit && <KebabMenu size="sm" label={`Actions for ${name}`} items={[{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => setDeleting(f) }]} />}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {preview && (
        <Modal size="xl" closeOnBackdrop title={`Chart image, ${formatDate(preview.uploaded_at)}`} onClose={() => setPreview(null)}
          footer={<a href={`/${preview.file_path}`} target="_blank" rel="noopener noreferrer" className={buttonClass()}>Open full size</a>}>
          <img src={`/${preview.file_path}`} alt={`Chart uploaded ${formatDate(preview.uploaded_at)}`} className="mx-auto max-h-[65vh] object-contain" />
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog danger title="Delete this file?" confirmLabel="Delete file" onCancel={() => setDeleting(null)} onConfirm={() => remove(deleting)}
          message={`The file uploaded on ${formatDate(deleting.uploaded_at)} will be removed. This cannot be undone.`} />
      )}
    </div>
  );
}
