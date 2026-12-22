import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowDownToLine,
  Clock3,
  CloudUpload,
  DatabaseBackup,
  FileArchive,
  HardDrive,
  Paperclip,
  Plus,
  Rows3,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  EmptyState,
  ErrorState,
  FormField,
  Input,
  Skeleton,
  cn,
  useToast,
} from '../../components/ui';
import { api, apiFetch } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { errorMessage } from '../tickets/api';

export interface BackupSummary {
  id: string;
  filename: string;
  sizeBytes: number;
  createdAt: string;
  createdBy: string;
  tables: number;
  rows: number;
  attachments: number;
  missingAttachments: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AdminBackupsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BackupSummary | null>(null);

  const backups = useQuery({
    queryKey: ['admin', 'backups'],
    queryFn: () => api.get<{ backups: BackupSummary[] }>('/api/v1/admin/backups'),
  });

  const status = useQuery({
    queryKey: ['admin', 'backups', 'status'],
    queryFn: () => api.get<{ restoreInProgress: boolean }>('/api/v1/admin/backups/status'),
    refetchInterval: 10_000,
  });

  const createBackup = useMutation({
    mutationFn: () => api.post<{ backup: BackupSummary }>('/api/v1/admin/backups'),
    onSuccess: (result) => {
      toast.push({
        tone: 'success',
        title: 'Backup created',
        description: `${result.backup.rows} rows and ${result.backup.attachments} attachments saved.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'backups'] });
    },
    onError: (error) => {
      toast.push({ tone: 'error', title: 'Backup failed', description: errorMessage(error) });
    },
  });

  const deleteBackup = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/admin/backups/${id}`),
    onSuccess: () => {
      setDeleteTarget(null);
      toast.push({ tone: 'success', title: 'Backup deleted' });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'backups'] });
    },
    onError: (error) => {
      toast.push({ tone: 'error', title: 'Delete failed', description: errorMessage(error) });
    },
  });

  const download = async (backup: BackupSummary) => {
    try {
      const blob = await apiFetch<Blob>(`/api/v1/admin/backups/${backup.id}/download`, {
        raw: true,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = backup.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.push({ tone: 'error', title: 'Download failed', description: errorMessage(error) });
    }
  };

  const items = backups.data?.backups ?? [];
  const latest = items[0];
  const totalBytes = items.reduce((total, backup) => total + backup.sizeBytes, 0);
  const restoreRunning = status.data?.restoreInProgress ?? false;

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5 shadow-sm sm:p-6 dark:border-indigo-500/20 dark:from-indigo-500/10 dark:via-slate-900 dark:to-violet-500/10">
        <div
          className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-indigo-200/40 blur-3xl dark:bg-indigo-500/10"
          aria-hidden
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 p-2.5 text-white shadow-lg shadow-indigo-500/25">
              <DatabaseBackup className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Backup &amp; restore
              </h1>
              <p className="max-w-xl text-sm text-slate-600 dark:text-slate-300">
                One archive holds every table and every attachment. Restoring
                one puts the whole platform back exactly as it was.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="warning"
              onClick={() => setRestoreOpen(true)}
              icon={<ArrowDownToLine className="h-4 w-4" />}
            >
              Restore
            </Button>
            <Button
              onClick={() => createBackup.mutate()}
              loading={createBackup.isPending}
              icon={<Plus className="h-4 w-4" />}
            >
              Create backup
            </Button>
          </div>
        </div>
      </header>

      {restoreRunning ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <span className="relative flex h-2.5 w-2.5" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
          </span>
          A restore is running. The background worker is paused until it
          finishes.
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={Archive}
          label="Stored backups"
          value={String(items.length)}
          hint={items.length === 1 ? 'One archive available' : 'Archives available'}
        />
        <StatTile
          icon={HardDrive}
          label="Total size"
          value={formatBytes(totalBytes)}
          hint="Across every stored archive"
        />
        <StatTile
          icon={Clock3}
          label="Latest backup"
          value={
            latest
              ? new Date(latest.createdAt).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })
              : '–'
          }
          hint={latest ? new Date(latest.createdAt).toLocaleTimeString(undefined, {
            hour: '2-digit',
            minute: '2-digit',
          }) : 'No backup yet'}
        />
        <StatTile
          icon={Rows3}
          label="Latest snapshot"
          value={latest ? latest.rows.toLocaleString() : '–'}
          hint={
            latest
              ? `${latest.tables} tables · ${latest.attachments} attachments`
              : 'Create a backup to see it here'
          }
        />
      </div>

      <Card>
        <CardHeader
          title="Stored backups"
          description="Newest first. The oldest archive is pruned automatically when the limit is reached."
          action={<Badge tone="info">{items.length} archive(s)</Badge>}
        />
        {backups.isLoading ? (
          <div className="space-y-4 px-5 py-4">
            {[0, 1, 2].map((key) => (
              <div key={key} className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-7 w-24 rounded-lg" />
              </div>
            ))}
          </div>
        ) : backups.isError ? (
          <CardBody>
            <ErrorState description={errorMessage(backups.error)} />
          </CardBody>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Archive className="h-5 w-5" />}
            title="No backups yet"
            description="Create one before you need it. A backup captures every table and attachment in a single archive."
            action={
              <Button
                onClick={() => createBackup.mutate()}
                loading={createBackup.isPending}
                icon={<Plus className="h-4 w-4" />}
              >
                Create the first backup
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((backup) => (
              <li
                key={backup.id}
                className="flex flex-wrap items-center gap-3 px-5 py-4 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
              >
                <span className="rounded-xl bg-indigo-50 p-2.5 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
                  <FileArchive className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {backup.filename}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {formatDateTime(backup.createdAt)} · taken by {backup.createdBy}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>{backup.tables} tables</Badge>
                  <Badge>{backup.rows.toLocaleString()} rows</Badge>
                  <Badge>
                    <Paperclip className="mr-1 h-3 w-3" aria-hidden />
                    {backup.attachments}
                  </Badge>
                  {backup.missingAttachments > 0 ? (
                    <Badge tone="warning">{backup.missingAttachments} missing</Badge>
                  ) : null}
                  <Badge tone="info">{formatBytes(backup.sizeBytes)}</Badge>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void download(backup)}
                    icon={<ArrowDownToLine className="h-3.5 w-3.5" />}
                  >
                    Download
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    onClick={() => setDeleteTarget(backup)}
                    icon={<Trash2 className="h-3.5 w-3.5" />}
                    aria-label={`Delete backup ${backup.filename}`}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <RestoreDialog
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        onRestored={() => {
          setRestoreOpen(false);
          toast.push({ tone: 'success', title: 'The platform has been restored' });
          void queryClient.invalidateQueries();
        }}
      />

      <DeleteBackupDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteBackup.mutate(deleteTarget.id);
        }}
        pending={deleteBackup.isPending}
      />
    </div>
  );
}

function StatTile({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Archive;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <Icon className="h-4 w-4 text-indigo-500 dark:text-indigo-400" aria-hidden />
        {label}
      </span>
      <span className="mt-2 block truncate text-xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
        {value}
      </span>
      <span className="mt-0.5 block truncate text-[11px] text-slate-400 dark:text-slate-500">
        {hint}
      </span>
    </div>
  );
}

/**
 * The restore confirmation. Restoring replaces every record, so the operator
 * has to pick the file and type the confirmation phrase.
 */
function RestoreDialog({
  open,
  onClose,
  onRestored,
}: {
  open: boolean;
  onClose: () => void;
  onRestored: () => void;
}) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) {
      setFile(null);
      setConfirmation('');
      setError(null);
      setDragging(false);
    }
  }, [open]);

  const confirmed = confirmation.trim().toUpperCase() === 'RESTORE';

  const submit = async () => {
    if (!file) {
      setError('Choose a backup archive first.');
      return;
    }
    if (!confirmed) {
      setError('Type RESTORE to confirm.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('archive', file);
      await api.post('/api/v1/admin/backups/restore', form);
      onRestored();
    } catch (caught) {
      const message = errorMessage(caught);
      setError(message);
      toast.push({ tone: 'error', title: 'Restore failed', description: message });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Restore the platform"
      description="Every record and every attachment is replaced with the contents of the archive."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={() => void submit()}
            loading={pending}
            disabled={!file || !confirmed}
            icon={<ShieldAlert className="h-4 w-4" />}
          >
            Restore now
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>This cannot be undone. Take a fresh backup before restoring.</p>
        </div>

        {error ? (
          <div role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Backup archive</p>
          <div
            role="button"
            tabIndex={0}
            aria-label="Choose a backup archive"
            onClick={() => fileInput.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const dropped = event.dataTransfer.files?.[0];
              if (dropped) setFile(dropped);
            }}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
              dragging
                ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/15'
                : 'border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:border-indigo-500 dark:hover:bg-indigo-500/10',
            )}
          >
            <CloudUpload className="h-7 w-7 text-indigo-500" aria-hidden />
            {file ? (
              <>
                <p className="max-w-full break-all text-sm font-medium text-slate-800">
                  {file.name}
                </p>
                <p className="text-xs text-slate-500">
                  {formatBytes(file.size)} · click or drop another file to replace it
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-800">
                  Drop the archive here, or click to browse
                </p>
                <p className="text-xs text-slate-500">
                  .tar.gz backup files up to the configured upload limit
                </p>
              </>
            )}
          </div>
          <input
            ref={fileInput}
            id="restore-file"
            type="file"
            accept=".gz,.tgz,application/gzip"
            className="sr-only"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </div>

        <FormField
          label="Type RESTORE to confirm"
          htmlFor="restore-confirmation"
          required
          hint={
            confirmation
              ? confirmed
                ? 'Confirmed.'
                : 'The word does not match yet.'
              : undefined
          }
        >
          <Input
            id="restore-confirmation"
            autoComplete="off"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            className={cn(
              confirmed && 'ring-2 ring-emerald-500 focus:ring-emerald-500',
            )}
          />
        </FormField>

        <p className="text-xs text-slate-500">
          The background worker is paused while the restore runs, so nothing is
          delivered against a half-restored system. Sign in again afterwards.
        </p>
      </div>
    </Dialog>
  );
}

function DeleteBackupDialog({
  target,
  onClose,
  onConfirm,
  pending,
}: {
  target: BackupSummary | null;
  onClose: () => void;
  onConfirm: () => void;
  pending: boolean;
}) {
  return (
    <Dialog
      open={target !== null}
      onClose={onClose}
      title="Delete this backup?"
      description={
        target
          ? `${target.filename} · ${formatBytes(target.sizeBytes)} · ${formatDateTime(target.createdAt)}`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} type="button">
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={onConfirm}
            icon={<Trash2 className="h-4 w-4" />}
          >
            Delete backup
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        The archive is removed from the server. This cannot be undone, but you
        can create a new backup at any time.
      </p>
    </Dialog>
  );
}
