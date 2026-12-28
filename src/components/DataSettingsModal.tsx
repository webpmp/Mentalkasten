import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertCircle,
  IconBrandGoogleDrive,
  IconCheck,
  IconCloudDownload,
  IconCloudUpload,
  IconDownload,
  IconFileText,
  IconPalette,
  IconPrinter,
  IconRotate,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import { buildMarkdownZipBlob } from '../lib/markdownZip';
import {
  exportWorkspaceJson,
  loadLastBackupAt,
  ParsedWorkspaceBackup,
  parseImportedWorkspaceJson,
  saveLastBackupAt,
} from '../lib/storage';
import { THEME_OPTIONS, ThemeId } from '../lib/theme';
import {
  downloadBackup,
  DriveBackupFile,
  DriveSyncStatus,
  getAccessToken,
  hasValidAccessToken,
  isGoogleDriveConfigured,
  listRecentBackups,
  uploadBackup,
  uploadZipBackup,
} from '../utils/googleDrive';
import { AppSettings, Note, WorkbenchDraft } from '../types/note';
import { NoteTypeIcon } from './NoteTypeIcon';

interface DataSettingsModalProps {
  isOpen: boolean;
  notes: Note[];
  noteOrder: string[];
  draft: WorkbenchDraft;
  settings: AppSettings;
  activeTheme: ThemeId;
  autoSaveToDrive: boolean;
  driveSyncStatus: DriveSyncStatus;
  driveSyncMessage: string | null;
  onToggleAutoSaveToDrive: (next: boolean) => void;
  onDriveSyncStatusChange: (status: DriveSyncStatus, message?: string | null) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onClose: () => void;
  onImportData: (
    backup: ParsedWorkspaceBackup,
    mode: 'replace' | 'merge'
  ) => { importedCount: number; skippedCount: number };
  onRestoreBackup: (backup: ParsedWorkspaceBackup) => void;
  onResetDemoData: () => void;
  onClearAllNotes?: () => void;
  onOpenPrintModal: () => void;
}

function getLocalDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateTime(value: number | string): string {
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return 'an unknown date';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const DataSettingsModal: React.FC<DataSettingsModalProps> = ({
  isOpen,
  notes,
  noteOrder,
  draft,
  settings,
  activeTheme,
  autoSaveToDrive,
  driveSyncStatus,
  driveSyncMessage,
  onToggleAutoSaveToDrive,
  onDriveSyncStatusChange,
  onSelectTheme,
  onClose,
  onImportData,
  onRestoreBackup,
  onResetDemoData,
  onClearAllNotes,
  onOpenPrintModal,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => loadLastBackupAt());
  const [pendingRestore, setPendingRestore] = useState<{
    fileName: string;
    backup: ParsedWorkspaceBackup;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Google Drive backup/restore state
  const driveConfigured = isGoogleDriveConfigured();
  const [driveBusy, setDriveBusy] = useState<'backup' | 'restore' | null>(null);
  const [includeMarkdownInDrive, setIncludeMarkdownInDrive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('mentalkasten_drive_include_zip_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [driveStatus, setDriveStatus] = useState<{
    kind: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [driveBackupList, setDriveBackupList] = useState<DriveBackupFile[]>([]);
  const [selectedDriveFileId, setSelectedDriveFileId] = useState<string | null>(null);
  const [drivePreviewCache, setDrivePreviewCache] = useState<
    Record<string, ParsedWorkspaceBackup>
  >({});
  const [drivePreviewLoading, setDrivePreviewLoading] = useState(false);

  const handleToggleIncludeMarkdownInDrive = (next: boolean) => {
    setIncludeMarkdownInDrive(next);
    try {
      window.localStorage.setItem('mentalkasten_drive_include_zip_v1', String(next));
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setConfirmReset(false);
    setPendingRestore(null);
    setFeedback(null);
    setDriveBackupList([]);
    setSelectedDriveFileId(null);
    setDrivePreviewCache({});
    setDriveStatus(null);
    setLastBackupAt(loadLastBackupAt());
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (pendingRestore) {
          setPendingRestore(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, pendingRestore, onClose]);

  const stats = useMemo(() => {
    const active = notes.filter((n) => n.status === 'active');
    const linkCount = notes.reduce((sum, n) => sum + n.links.length, 0);
    return {
      total: notes.length,
      fleeting: active.filter((n) => n.type === 'fleeting').length,
      literature: active.filter((n) => n.type === 'literature').length,
      permanent: active.filter((n) => n.type === 'permanent').length,
      archived: notes.filter((n) => n.status === 'archived').length,
      links: linkCount,
    };
  }, [notes]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!driveStatus || driveStatus.kind !== 'success') return;
    const timer = window.setTimeout(() => setDriveStatus(null), 5000);
    return () => window.clearTimeout(timer);
  }, [driveStatus]);

  if (!isOpen) return null;

  const lastBackupLabel = lastBackupAt ? formatDateTime(lastBackupAt) : 'Never';

  const handleBackupJson = () => {
    const stamp = getLocalDateStamp();
    const filename = `mentalkasten-backup-${stamp}.json`;
    const json = exportWorkspaceJson({
      notes,
      draft,
      noteOrder,
      settings,
      theme: activeTheme,
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    triggerBlobDownload(blob, filename);
    const savedAt = saveLastBackupAt();
    setLastBackupAt(savedAt);
    setPendingRestore(null);
    setFeedback({
      kind: 'success',
      message: `Saved complete backup (${notes.length} ${
        notes.length === 1 ? 'card' : 'cards'
      }) as ${filename}.`,
    });
  };

  const handleExportMarkdownZip = () => {
    const stamp = getLocalDateStamp();
    const filename = `mentalkasten-markdown-${stamp}.zip`;
    const blob = buildMarkdownZipBlob(notes, draft);
    triggerBlobDownload(blob, filename);
    setFeedback({
      kind: 'success',
      message: `Exported ${notes.length} Markdown ${
        notes.length === 1 ? 'file' : 'files'
      } as ${filename}.`,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const result = parseImportedWorkspaceJson(text);
      if ('error' in result) {
        setPendingRestore(null);
        setFeedback({ kind: 'error', message: result.error });
      } else {
        setFeedback(null);
        setPendingRestore({ fileName: file.name, backup: result });
      }
    } catch {
      setPendingRestore(null);
      setFeedback({
        kind: 'error',
        message: 'Could not read the selected file.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = (mode: 'replace' | 'merge') => {
    if (!pendingRestore) return;
    const { backup } = pendingRestore;
    const { importedCount, skippedCount } = onImportData(backup, mode);
    setPendingRestore(null);

    if (mode === 'replace') {
      setFeedback({
        kind: 'success',
        message: `Restored ${importedCount} ${
          importedCount === 1 ? 'card' : 'cards'
        } from backup and replaced the current library.`,
      });
    } else if (importedCount === 0) {
      setFeedback({
        kind: 'success',
        message: `All ${backup.notes.length} ${
          backup.notes.length === 1 ? 'card' : 'cards'
        } in this backup are already in your library.`,
      });
    } else if (skippedCount > 0) {
      setFeedback({
        kind: 'success',
        message: `Merged ${importedCount} new ${
          importedCount === 1 ? 'card' : 'cards'
        } (${skippedCount} existing ${skippedCount === 1 ? 'card' : 'cards'} kept).`,
      });
    } else {
      setFeedback({
        kind: 'success',
        message: `Merged ${importedCount} new ${
          importedCount === 1 ? 'card' : 'cards'
        } into your library.`,
      });
    }
  };

  const handleReset = () => {
    onResetDemoData();
    setConfirmReset(false);
    setPendingRestore(null);
    setFeedback({
      kind: 'success',
      message: 'Restored default Mentalkasten demo notes and draft.',
    });
  };

  const handleDriveBackup = async () => {
    if (!driveConfigured || driveBusy) return;
    setDriveBackupList([]);
    setSelectedDriveFileId(null);
    setDriveBusy('backup');
    setDriveStatus(null);
    onDriveSyncStatusChange('syncing', null);
    try {
      const token = await getAccessToken();
      const serialized = exportWorkspaceJson({
        notes,
        draft,
        noteOrder,
        settings,
        theme: activeTheme,
      });
      const uploaded = await uploadBackup(token, serialized);
      if (includeMarkdownInDrive) {
        const zipBlob = buildMarkdownZipBlob(notes, draft);
        await uploadZipBackup(token, zipBlob);
      }
      const savedAt = saveLastBackupAt();
      setLastBackupAt(savedAt);
      onDriveSyncStatusChange('synced', null);
      setDriveStatus({
        kind: 'success',
        message: includeMarkdownInDrive
          ? 'Backed up JSON & Markdown (.zip)'
          : 'Backed up JSON',
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not back up to Google Drive. Please try again.';
      onDriveSyncStatusChange('error', message);
      setDriveStatus({
        kind: 'error',
        message,
      });
    } finally {
      setDriveBusy(null);
    }
  };

  const loadDrivePreview = async (fileId: string) => {
    if (drivePreviewCache[fileId]) return;
    setDrivePreviewLoading(true);
    try {
      const token = await getAccessToken();
      const raw = await downloadBackup(token, fileId);
      const parsed = parseImportedWorkspaceJson(JSON.stringify(raw));
      if ('error' in parsed) {
        setDriveStatus({ kind: 'error', message: parsed.error });
        return;
      }
      setDrivePreviewCache((prev) => ({ ...prev, [fileId]: parsed }));
    } catch (err) {
      setDriveStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not load backup preview from Google Drive.',
      });
    } finally {
      setDrivePreviewLoading(false);
    }
  };

  const handleDriveRestoreStart = async () => {
    if (!driveConfigured || driveBusy) return;
    setDriveBackupList([]);
    setSelectedDriveFileId(null);
    setDriveBusy('restore');
    setDriveStatus(null);
    try {
      const token = await getAccessToken();
      if (driveSyncStatus !== 'synced') {
        onDriveSyncStatusChange('synced', null);
      }
      const files = await listRecentBackups(token, 5);
      if (files.length === 0) {
        setDriveStatus({
          kind: 'info',
          message: 'No backups found in Mentalkasten/Notes on Google Drive yet.',
        });
        return;
      }
      setDriveBackupList(files);
      const newestId = files[0].id;
      setSelectedDriveFileId(newestId);
      void loadDrivePreview(newestId);
    } catch (err) {
      setDriveStatus({
        kind: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not restore from Google Drive. Please try again.',
      });
    } finally {
      setDriveBusy(null);
    }
  };

  const handleSelectDriveBackup = (fileId: string) => {
    setSelectedDriveFileId(fileId);
    setDriveStatus(null);
    void loadDrivePreview(fileId);
  };

  const handleConfirmDriveRestore = async () => {
    if (!selectedDriveFileId) return;
    const selectedFile = driveBackupList.find((f) => f.id === selectedDriveFileId);
    let backup = drivePreviewCache[selectedDriveFileId];
    if (!backup) {
      setDriveBusy('restore');
      try {
        const token = await getAccessToken();
        const raw = await downloadBackup(token, selectedDriveFileId);
        const parsed = parseImportedWorkspaceJson(JSON.stringify(raw));
        if ('error' in parsed) {
          setDriveStatus({ kind: 'error', message: parsed.error });
          return;
        }
        backup = parsed;
      } catch (err) {
        setDriveStatus({
          kind: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Could not restore from Google Drive. Please try again.',
        });
        return;
      } finally {
        setDriveBusy(null);
      }
    }

    onRestoreBackup(backup);
    onDriveSyncStatusChange('synced', null);
    const timestampLabel = formatDateTime(
      backup.exportedAt ?? selectedFile?.modifiedTime ?? Date.now()
    );
    setDriveBackupList([]);
    setSelectedDriveFileId(null);
    const count = backup.notes.length;
    setDriveStatus({
      kind: 'success',
      message: `Restored ${count} ${count === 1 ? 'card' : 'cards'} from Drive · ${timestampLabel}`,
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-settings-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[560px] max-h-[88dvh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_24px_64px_-12px_rgba(0,0,0,0.22)] overflow-hidden">
        <div className="px-4 py-3 md:px-6 md:py-4 border-b border-[var(--border)] flex items-center justify-between shrink-0">
          <div>
            <h2
              id="data-settings-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              Archive & Data
            </h2>
            <p className="hidden md:block text-sm text-[var(--text-secondary)] mt-0.5">
              Back up, import, or export your local library.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-11 h-11 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer shrink-0"
            aria-label="Close settings modal"
          >
            <IconX className="w-5 h-5" stroke={1.75} />
          </button>
        </div>

        <div className="p-4 md:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-3.5 md:space-y-6 overflow-y-auto paper-scroll">
          {/* Inventory Grid */}
          <div>
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
              Library Summary
            </h3>
            <dl className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] py-2 px-2.5 md:p-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <NoteTypeIcon type="permanent" className="w-4 h-4" />
                  <span>Permanent</span>
                </dt>
                <dd className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {stats.permanent}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] py-2 px-2.5 md:p-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <NoteTypeIcon type="literature" className="w-4 h-4" />
                  <span>Literature</span>
                </dt>
                <dd className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {stats.literature}
                </dd>
              </div>
              <div className="rounded-xl bg-[var(--surface-muted)]/60 border border-[var(--border)] py-2 px-2.5 md:p-3.5">
                <dt className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <NoteTypeIcon type="fleeting" className="w-4 h-4" />
                  <span>Fleeting</span>
                </dt>
                <dd className="font-mono text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
                  {stats.fleeting}
                </dd>
              </div>
            </dl>
            <div className="mt-2.5 flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums px-0.5">
              <span>{stats.total} total notes</span>
              <span aria-hidden="true">·</span>
              <span>{stats.links} typed links</span>
              <span aria-hidden="true">·</span>
              <span>{stats.archived} archived</span>
            </div>
          </div>

          {/* Backup & Restore */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
              Backup &amp; Restore
            </h3>

            {/* Primary Tier: Google Drive Card */}
            <div className="rounded-xl bg-[var(--surface-muted)]/40 border border-[var(--border)] p-3.5 md:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <IconBrandGoogleDrive className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Google Drive</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                  Last backup:{' '}
                  <span className="font-medium text-[var(--text-primary)]">
                    {lastBackupLabel}
                  </span>
                </p>
              </div>

              {!driveConfigured && (
                <div
                  role="note"
                  className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-xs text-[var(--text-secondary)] leading-relaxed"
                >
                  <IconAlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-muted)]" stroke={1.75} aria-hidden="true" />
                  <p>
                    Google Drive sync is unavailable because{' '}
                    <code className="font-mono text-[var(--text-primary)]">
                      VITE_GOOGLE_CLIENT_ID
                    </code>{' '}
                    is not configured in this build. Use Local Files below anytime.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDriveBackup}
                  disabled={!driveConfigured || driveBusy !== null}
                  className="inline-flex items-center justify-center gap-2 px-3 min-h-[40px] md:min-h-[44px] text-sm font-medium theme-cta rounded-xl transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <IconCloudUpload className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>{driveBusy === 'backup' ? 'Backing up…' : 'Backup Now'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDriveRestoreStart}
                  disabled={!driveConfigured || driveBusy !== null}
                  className="inline-flex items-center justify-center gap-2 px-3 min-h-[40px] md:min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                >
                  <IconCloudDownload className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>{driveBusy === 'restore' ? 'Checking…' : 'Restore'}</span>
                </button>
              </div>

              {driveBackupList.length > 0 && (
                <div
                  role="region"
                  aria-label="Confirm Google Drive restore"
                  className="rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] p-3.5 space-y-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                      Choose a backup to restore
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Showing your {driveBackupList.length} most recent{' '}
                      {driveBackupList.length === 1 ? 'snapshot' : 'snapshots'}.
                    </p>
                  </div>

                  <fieldset className="space-y-1.5" aria-label="Available Google Drive backups">
                    {driveBackupList.map((file) => {
                      const isSelected = file.id === selectedDriveFileId;
                      return (
                        <label
                          key={file.id}
                          className={`flex items-start gap-2.5 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[var(--surface-muted)]/70 border-[var(--border-strong)]'
                              : 'bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-muted)]/40'
                          }`}
                        >
                          <input
                            type="radio"
                            name="drive-backup-selection"
                            value={file.id}
                            checked={isSelected}
                            onChange={() => handleSelectDriveBackup(file.id)}
                            className="mt-1 accent-[var(--text-primary)] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[var(--text-primary)]">
                              {file.modifiedTime
                                ? formatDateTime(file.modifiedTime)
                                : 'Unknown date'}
                            </div>
                            <div className="font-mono text-[11px] text-[var(--text-secondary)] truncate">
                              {file.name}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </fieldset>

                  {selectedDriveFileId && (
                    <p className="text-xs text-[var(--text-secondary)]">
                      {drivePreviewLoading && !drivePreviewCache[selectedDriveFileId] ? (
                        'Loading backup details…'
                      ) : drivePreviewCache[selectedDriveFileId] ? (
                        <>
                          <span className="font-mono tabular-nums font-medium text-[var(--text-primary)]">
                            {drivePreviewCache[selectedDriveFileId].notes.length}
                          </span>{' '}
                          {drivePreviewCache[selectedDriveFileId].notes.length === 1
                            ? 'card'
                            : 'cards'}
                          {drivePreviewCache[selectedDriveFileId].draft
                            ? ' + Workbench draft'
                            : ''}
                          . Overwrites your current local library.
                        </>
                      ) : (
                        'Select a backup above to preview and restore.'
                      )}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleConfirmDriveRestore()}
                      disabled={!selectedDriveFileId || driveBusy !== null}
                      className="inline-flex items-center justify-center px-3.5 min-h-[40px] text-sm font-medium theme-cta rounded-xl transition-colors cursor-pointer disabled:opacity-45"
                    >
                      Overwrite &amp; Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDriveBackupList([]);
                        setSelectedDriveFileId(null);
                      }}
                      className="inline-flex items-center justify-center px-3.5 min-h-[40px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-xl transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {driveStatus && (
                <p
                  role={driveStatus.kind === 'error' ? 'alert' : 'status'}
                  aria-live="polite"
                  className="text-xs font-medium flex items-center gap-2"
                  style={{
                    color:
                      driveStatus.kind === 'error'
                        ? 'var(--danger-fg)'
                        : 'var(--text-secondary)',
                  }}
                >
                  {driveStatus.kind === 'success' ? (
                    <IconCheck className="w-4 h-4 shrink-0 text-emerald-600" stroke={1.75} aria-hidden="true" />
                  ) : (
                    <IconAlertCircle className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  )}
                  <span>{driveStatus.message}</span>
                </p>
              )}

              {!driveStatus &&
                driveSyncStatus === 'error' &&
                driveSyncMessage &&
                !hasValidAccessToken() && (
                <p
                  role="alert"
                  aria-live="polite"
                  className="text-xs font-medium flex items-center gap-2"
                  style={{ color: 'var(--danger-fg)' }}
                >
                  <IconAlertCircle className="w-4 h-4 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>{driveSyncMessage}</span>
                </p>
              )}

              {/* Compact Drive Preferences */}
              <div className="border-t border-[var(--border)]/60 pt-2.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <label
                      htmlFor="auto-save-drive-toggle"
                      className="text-xs font-medium text-[var(--text-primary)] block cursor-pointer"
                    >
                      Auto-save to Google Drive
                    </label>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {driveConfigured
                        ? 'Automatically backs up JSON while connected in this session.'
                        : 'Requires VITE_GOOGLE_CLIENT_ID to be configured.'}
                    </p>
                  </div>
                  <button
                    id="auto-save-drive-toggle"
                    type="button"
                    role="switch"
                    aria-checked={autoSaveToDrive}
                    disabled={!driveConfigured || driveBusy !== null}
                    onClick={() => onToggleAutoSaveToDrive(!autoSaveToDrive)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed mt-0.5 ${
                      autoSaveToDrive
                        ? 'bg-[var(--text-primary)] border-[var(--text-primary)]'
                        : 'bg-[var(--surface)] border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[var(--surface)] transition-transform ${
                        autoSaveToDrive ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <label
                      htmlFor="include-markdown-drive-toggle"
                      className="text-xs font-medium text-[var(--text-primary)] block cursor-pointer"
                    >
                      Include Markdown (.zip) in Drive backups
                    </label>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      Saves <span className="font-mono">mentalkasten-markdown-YYYY-MM-DD.zip</span> on manual Backup Now.
                    </p>
                  </div>
                  <button
                    id="include-markdown-drive-toggle"
                    type="button"
                    role="switch"
                    aria-checked={includeMarkdownInDrive}
                    disabled={!driveConfigured || driveBusy !== null}
                    onClick={() => handleToggleIncludeMarkdownInDrive(!includeMarkdownInDrive)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed mt-0.5 ${
                      includeMarkdownInDrive
                        ? 'bg-[var(--text-primary)] border-[var(--text-primary)]'
                        : 'bg-[var(--surface)] border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[var(--surface)] transition-transform ${
                        includeMarkdownInDrive ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Secondary Tier: Local Files */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-[var(--text-secondary)]">
                Local Files
              </h4>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleBackupJson}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[38px] text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconDownload className="w-3.5 h-3.5 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Export JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[38px] text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconUpload className="w-3.5 h-3.5 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Import JSON</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportMarkdownZip}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[38px] text-xs font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <IconFileText className="w-3.5 h-3.5 shrink-0" stroke={1.75} aria-hidden="true" />
                  <span>Export .zip</span>
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {/* Safe Restore Confirmation */}
            {pendingRestore && (
              <div
                role="region"
                aria-label="Confirm backup restore"
                className="rounded-xl bg-[var(--surface-muted)]/80 border border-[var(--border-strong)] p-4 space-y-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                    Found {pendingRestore.backup.notes.length}{' '}
                    {pendingRestore.backup.notes.length === 1 ? 'card' : 'cards'} and{' '}
                    {pendingRestore.backup.linkCount}{' '}
                    {pendingRestore.backup.linkCount === 1 ? 'link' : 'links'} from{' '}
                    {pendingRestore.backup.exportedAt
                      ? formatDateTime(pendingRestore.backup.exportedAt)
                      : 'an unknown date'}
                    .
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    File: <span className="font-mono">{pendingRestore.fileName}</span>. Replace
                    overwrites your current library; Merge adds only new card IDs.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmRestore('replace')}
                    className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-medium theme-cta rounded-xl transition-colors cursor-pointer"
                  >
                    Replace Library
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmRestore('merge')}
                    className="inline-flex items-center justify-center px-4 min-h-[44px] text-sm font-medium text-[var(--text-primary)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] border border-[var(--border)] rounded-xl transition-colors cursor-pointer"
                  >
                    Merge
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="inline-flex items-center justify-center px-3 min-h-[44px] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Start fresh / Clear all notes */}
          {onClearAllNotes && notes.length > 0 && (
            <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  Start fresh
                </div>
                <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                  Clear all local notes so you can start your own Zettelkasten at ID 1. Back up first if you want to keep anything.
                </p>
              </div>
              {confirmClear ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllNotes();
                      setConfirmClear(false);
                      setFeedback({
                        kind: 'success',
                        message: 'All notes cleared. Create your first note at ID 1.',
                      });
                    }}
                    className="px-4 min-h-[44px] text-sm font-medium text-white rounded-full cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: 'var(--danger-fg)' }}
                  >
                    Clear all notes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-4 min-h-[44px] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 min-h-[40px] md:min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--danger-fg)] border border-[var(--border)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Clear all notes</span>
                </button>
              )}
            </div>
          )}

          {/* Reset to Demo Data / Load sample notes */}
          <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {notes.length === 0 ? 'Load sample notes' : 'Reset to Demo Data'}
              </div>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                {notes.length === 0
                  ? 'Bring back the 9 sample notes and starter workbench draft.'
                  : 'Restore the 9 sample notes and starter workbench draft.'}
              </p>
            </div>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-4 min-h-[44px] text-sm font-medium text-white rounded-full cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--danger-fg)' }}
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-4 min-h-[44px] text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 min-h-[40px] md:min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--danger-fg)] border border-[var(--border)] hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <IconRotate className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                <span>Reset Demo</span>
              </button>
            )}
          </div>

          {feedback && (
            <div
              role={feedback.kind === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              className={`px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-between gap-2 border ${
                feedback.kind === 'success'
                  ? 'bg-[var(--surface-muted)]/60 border-[var(--border)] text-[var(--text-primary)]'
                  : ''
              }`}
              style={
                feedback.kind === 'error'
                  ? {
                      backgroundColor: 'var(--danger-bg)',
                      borderColor: 'var(--danger-border)',
                      color: 'var(--danger-fg)',
                    }
                  : undefined
              }
            >
              <div className="flex items-center gap-2 min-w-0">
                {feedback.kind === 'success' && (
                  <IconCheck
                    className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]"
                    stroke={1.75}
                    aria-hidden="true"
                  />
                )}
                <span>{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="Dismiss message"
                className="w-6 h-6 -mr-1 inline-flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)] transition-colors cursor-pointer shrink-0"
              >
                <IconX className="w-3.5 h-3.5" stroke={1.75} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
