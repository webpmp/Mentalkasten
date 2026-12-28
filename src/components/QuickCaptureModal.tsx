import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconBook,
  IconBrush,
  IconChevronDown,
  IconCircleCheck,
  IconLink,
  IconStack2,
  IconX,
} from '@tabler/icons-react';
import {
  generateNoteId,
  NOTE_TYPE_META,
  RELATIONSHIP_META,
  sortNotesForDeck,
  validateNoteId,
} from '../lib/zettel';
import {
  CardIdSettings,
  LinkRelationship,
  Note,
  NoteLink,
  NoteSketch,
  NoteType,
} from '../types/note';
import {
  EditorToolbarAction,
  MarkdownEditorToolbar,
} from './MarkdownEditorToolbar';
import { NoteLinkInsertMode, NoteLinkPickerSheet } from './NoteLinkPickerSheet';
import { NoteTypeIcon } from './NoteTypeIcon';
import { SketchCanvas, SketchCanvasHandle } from './SketchCanvas';
import { SketchGallery } from './SketchGallery';
import { TouchSelect, TouchSelectOption } from './TouchSelect';

interface QuickCaptureModalProps {
  isOpen: boolean;
  defaultType: NoteType;
  existingNotes: Note[];
  noteOrder: string[];
  idSettings: CardIdSettings;
  onClose: () => void;
  onCreateNote: (note: Note) => void;
  onOpenSettings: () => void;
}

const RELATIONSHIP_ICON: Record<
  LinkRelationship,
  React.ComponentType<{
    className?: string;
    style?: React.CSSProperties;
    stroke?: number;
  }>
> = {
  supports: IconCircleCheck,
  disagrees: IconAlertTriangle,
  structure: IconStack2,
  related: IconLink,
};

const RELATIONSHIP_SELECT_OPTIONS: Array<TouchSelectOption<LinkRelationship>> = (
  ['related', 'supports', 'disagrees', 'structure'] as LinkRelationship[]
).map((rel) => {
  const Icon = RELATIONSHIP_ICON[rel];
  return {
    value: rel,
    label: RELATIONSHIP_META[rel].label,
    icon: (
      <Icon
        className="w-4 h-4 shrink-0"
        stroke={1.75}
        style={{ color: RELATIONSHIP_META[rel].colorVar }}
        aria-hidden="true"
      />
    ),
  };
});

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = ({
  isOpen,
  defaultType,
  existingNotes,
  noteOrder,
  idSettings,
  onClose,
  onCreateNote,
  onOpenSettings,
}) => {
  const [noteType, setNoteType] = useState<NoteType>(defaultType);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [source, setSource] = useState('');
  const [sketches, setSketches] = useState<NoteSketch[]>([]);
  const [tagsRaw, setTagsRaw] = useState('');
  const [linkRows, setLinkRows] = useState<
    Array<{ relationship: LinkRelationship; targetId: string }>
  >([{ relationship: 'related', targetId: '' }]);
  const [attachedLinks, setAttachedLinks] = useState<NoteLink[]>([]);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [isSketching, setIsSketching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [activeTagIndex, setActiveTagIndex] = useState(0);
  const [wikiTrigger, setWikiTrigger] = useState<{
    start: number;
    end: number;
    query: string;
  } | null>(null);
  const [wikiActiveIndex, setWikiActiveIndex] = useState(0);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const typeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!typeMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (typeMenuRef.current && !typeMenuRef.current.contains(e.target as Node)) {
        setTypeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setTypeMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [typeMenuOpen]);

  const isCoarsePointer = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(pointer: coarse)').matches;
  }, []);

  const [viewportStyle, setViewportStyle] = useState<{
    height?: string;
    transform?: string;
  }>({});

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined' || !window.visualViewport) {
      setViewportStyle({});
      return;
    }

    const vv = window.visualViewport;
    const syncViewport = () => {
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        transform: `translateY(${Math.round(vv.offsetTop)}px)`,
      });
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, [isOpen]);

  const titleInputRef = useRef<HTMLTextAreaElement | null>(null);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const tagsInputRef = useRef<HTMLInputElement | null>(null);
  const lastSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const sketchCanvasRef = useRef<SketchCanvasHandle | null>(null);
  const idInputRef = useRef<HTMLInputElement | null>(null);

  const [placementMode, setPlacementMode] = useState<'new' | 'branch'>('new');
  const [branchParentId, setBranchParentId] = useState('');
  const [branchPickerOpen, setBranchPickerOpen] = useState(false);
  const [branchQuery, setBranchQuery] = useState('');
  const branchPickerRef = useRef<HTMLDivElement | null>(null);
  const branchSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [customId, setCustomId] = useState<string | null>(null);
  const [isEditingId, setIsEditingId] = useState(false);
  const [isBodyFocused, setIsBodyFocused] = useState(false);
  const [idDraft, setIdDraft] = useState('');
  const [idError, setIdError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setNoteType(defaultType);
    setTitle('');
    setContent('');
    setSource('');
    setSketches([]);
    setTagsRaw('');
    setLinkRows([{ relationship: 'related', targetId: '' }]);
    setAttachedLinks([]);
    setLinkPickerOpen(false);
    setIsSketching(false);
    setErrorMsg(null);
    setTagMenuOpen(false);
    setActiveTagIndex(0);
    setWikiTrigger(null);
    setWikiActiveIndex(0);
    setTypeMenuOpen(false);
    setPlacementMode('new');
    setBranchParentId('');
    setBranchPickerOpen(false);
    setBranchQuery('');
    setCustomId(null);
    setIsEditingId(false);
    setIdDraft('');
    setIdError(null);
    lastSelectionRef.current = null;
    requestAnimationFrame(() => {
      if (titleInputRef.current) {
        titleInputRef.current.style.height = 'auto';
        titleInputRef.current.focus();
      }
    });
  }, [isOpen, defaultType]);

  const handleTypeSelect = (nextType: NoteType) => {
    setNoteType(nextType);
  };

  const previewId = useMemo(() => {
    const parentId =
      idSettings.format === 'folgezettel' &&
      placementMode === 'branch' &&
      branchParentId
        ? branchParentId
        : undefined;
    return generateNoteId(noteType, existingNotes, parentId, idSettings);
  }, [noteType, existingNotes, idSettings, placementMode, branchParentId]);

  const effectiveId = customId ?? previewId;

  useEffect(() => {
    if (!branchPickerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        branchPickerRef.current &&
        !branchPickerRef.current.contains(e.target as Node)
      ) {
        setBranchPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    requestAnimationFrame(() => branchSearchInputRef.current?.focus());
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [branchPickerOpen]);

  const sortedTargets = useMemo(
    () =>
      sortNotesForDeck(
        existingNotes.filter((n) => n.status === 'active'),
        noteOrder
      ),
    [existingNotes, noteOrder]
  );

  const branchParentNote = useMemo(
    () => sortedTargets.find((n) => n.id === branchParentId) ?? null,
    [sortedTargets, branchParentId]
  );

  const branchMatches = useMemo(() => {
    const q = branchQuery.trim().toLowerCase();
    const filtered = q
      ? sortedTargets.filter(
          (n) =>
            n.id.toLowerCase().includes(q) ||
            (n.title || '').toLowerCase().includes(q)
        )
      : sortedTargets;

    const scored = q
      ? [...filtered].sort((a, b) => {
          const aId = a.id.toLowerCase();
          const bId = b.id.toLowerCase();
          const aRank = aId === q ? 0 : aId.startsWith(q) ? 1 : 2;
          const bRank = bId === q ? 0 : bId.startsWith(q) ? 1 : 2;
          if (aRank !== bRank) return aRank - bRank;
          return 0;
        })
      : filtered;

    return {
      total: scored.length,
      items: scored.slice(0, 10),
    };
  }, [sortedTargets, branchQuery]);

  const targetNoteOptions = useMemo<Array<TouchSelectOption<string>>>(
    () => [
      { value: '', label: 'None' },
      ...sortedTargets.map((n) => ({
        value: n.id,
        label: n.title || 'Untitled note',
        icon: <NoteTypeIcon type={n.type} className="w-4 h-4" />,
      })),
    ],
    [sortedTargets]
  );

  // Lock background scroll & dismiss on Escape (bubble phase so open TouchSelect menus close first)
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const existingTagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of existingNotes) {
      for (const raw of note.tags ?? []) {
        const tag = raw.trim().toLowerCase().replace(/^#/, '');
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [existingNotes]);

  const { activeTagQuery, matchingTagSuggestions } = useMemo(() => {
    const parts = tagsRaw.split(',');
    const lastPart = parts[parts.length - 1] ?? '';
    const query = lastPart.trim().toLowerCase().replace(/^#/, '');
    const alreadyAdded = new Set(
      parts
        .slice(0, -1)
        .map((t) => t.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-'))
        .filter(Boolean)
    );
    const matches = existingTagCounts.filter(
      ({ tag }) =>
        !alreadyAdded.has(tag) && (query === '' || tag.includes(query))
    );
    return { activeTagQuery: query, matchingTagSuggestions: matches };
  }, [tagsRaw, existingTagCounts]);

  const showTagSuggestions =
    tagMenuOpen &&
    activeTagQuery.length > 0 &&
    matchingTagSuggestions.length > 0;

  const selectTagSuggestion = (tag: string) => {
    const parts = tagsRaw.split(',');
    const prior = parts
      .slice(0, -1)
      .map((t) => t.trim())
      .filter(Boolean);
    const nextValue = prior.length > 0 ? `${prior.join(', ')}, ${tag}, ` : `${tag}, `;
    setTagsRaw(nextValue);
    setTagMenuOpen(false);
    setActiveTagIndex(0);
    requestAnimationFrame(() => {
      const el = tagsInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextValue.length, nextValue.length);
      }
    });
  };

  const notesMap = useMemo(
    () => new Map(existingNotes.map((n) => [n.id, n])),
    [existingNotes]
  );

  const linkedIdSet = useMemo(() => {
    const set = new Set<string>(attachedLinks.map((l) => l.targetId));
    for (const row of linkRows) {
      if (row.targetId) set.add(row.targetId);
    }
    return set;
  }, [attachedLinks, linkRows]);

  const wikiSuggestions = useMemo(() => {
    if (!wikiTrigger) return [];
    const q = wikiTrigger.query.trim().toLowerCase();
    return sortedTargets.filter((n) => {
      if (!q) return true;
      return (
        n.id.toLowerCase().includes(q) ||
        (n.title || '').toLowerCase().includes(q)
      );
    });
  }, [wikiTrigger, sortedTargets]);

  if (!isOpen) return null;

  const meta = NOTE_TYPE_META[noteType];

  const recordBodySelection = () => {
    const el = bodyTextareaRef.current;
    if (!el) return;
    lastSelectionRef.current = {
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  };

  const detectWikiTrigger = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const match = before.match(/\[\s?\[([^\[\]\n]*)$/);
    if (!match) {
      setWikiTrigger(null);
      return;
    }
    const start = caret - match[0].length;
    setWikiTrigger({
      start,
      end: caret,
      query: match[1] ?? '',
    });
    setWikiActiveIndex(0);
  };

  const focusBodyWithCaret = (nextValue: string, caretPos: number) => {
    setContent(nextValue);
    lastSelectionRef.current = { start: caretPos, end: caretPos };
    requestAnimationFrame(() => {
      const el = bodyTextareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caretPos, caretPos);
    });
  };

  const insertWikiLink = (target: Note) => {
    if (!wikiTrigger) return;
    const displayTitle = (target.title || target.id)
      .replace(/[\[\]|]/g, '')
      .trim();
    const token = `[[${target.id}|${displayTitle}]] `;
    const nextContent = `${content.slice(0, wikiTrigger.start)}${token}${content.slice(
      wikiTrigger.end
    )}`;
    const nextPos = wikiTrigger.start + token.length;
    setWikiTrigger(null);
    setWikiActiveIndex(0);
    focusBodyWithCaret(nextContent, nextPos);
  };

  const getBodySelection = () => {
    const el = bodyTextareaRef.current;
    if (el && document.activeElement === el) {
      return { start: el.selectionStart, end: el.selectionEnd };
    }
    const sel = lastSelectionRef.current;
    const start = Math.max(0, Math.min(sel?.start ?? content.length, content.length));
    const end = Math.max(start, Math.min(sel?.end ?? start, content.length));
    return { start, end };
  };

  const wrapBodySelection = (prefix: string, suffix: string) => {
    const { start, end } = getBodySelection();
    const selected = content.slice(start, end);
    const nextValue = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    const nextPos = selected ? start + prefix.length + selected.length + suffix.length : start + prefix.length;
    focusBodyWithCaret(nextValue, nextPos);
  };

  const prefixBodyLine = (prefix: string) => {
    const { start, end } = getBodySelection();
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    const nextValue = `${content.slice(0, lineStart)}${prefix}${content.slice(lineStart)}`;
    const delta = prefix.length;
    focusBodyWithCaret(nextValue, end + delta);
  };

  const insertBodyText = (text: string, openWikiAfter = false) => {
    const { start, end } = getBodySelection();
    const nextValue = `${content.slice(0, start)}${text}${content.slice(end)}`;
    const nextPos = start + text.length;
    focusBodyWithCaret(nextValue, nextPos);
    if (openWikiAfter) {
      setWikiTrigger({ start, end: nextPos, query: '' });
      setWikiActiveIndex(0);
    }
  };

  const handleBodyBackspace = () => {
    const { start, end } = getBodySelection();
    if (start !== end) {
      const nextValue = `${content.slice(0, start)}${content.slice(end)}`;
      focusBodyWithCaret(nextValue, start);
      detectWikiTrigger(nextValue, start);
      return;
    }
    if (start === 0) return;
    const nextValue = `${content.slice(0, start - 1)}${content.slice(end)}`;
    focusBodyWithCaret(nextValue, start - 1);
    detectWikiTrigger(nextValue, start - 1);
  };

  const handleBodyDeleteWord = () => {
    const { start, end } = getBodySelection();
    if (start !== end) {
      const nextValue = `${content.slice(0, start)}${content.slice(end)}`;
      focusBodyWithCaret(nextValue, start);
      detectWikiTrigger(nextValue, start);
      return;
    }
    if (start === 0) return;
    const before = content.slice(0, start);
    const trimmed = before.replace(/\s+$/, '');
    const wordStart = trimmed.search(/\S+$/);
    const cutStart =
      wordStart >= 0
        ? trimmed.lastIndexOf(' ', trimmed.length - 1) + 1
        : 0;
    const finalStart = Math.max(0, Math.min(cutStart, start - 1));
    const nextValue = `${content.slice(0, finalStart)}${content.slice(end)}`;
    focusBodyWithCaret(nextValue, finalStart);
    detectWikiTrigger(nextValue, finalStart);
  };

  const handleEditorToolbarAction = (action: EditorToolbarAction) => {
    switch (action) {
      case 'bold':
        wrapBodySelection('**', '**');
        break;
      case 'italic':
        wrapBodySelection('*', '*');
        break;
      case 'highlight':
        wrapBodySelection('==', '==');
        break;
      case 'code':
        wrapBodySelection('`', '`');
        break;
      case 'heading':
        prefixBodyLine('### ');
        break;
      case 'bullet':
        prefixBodyLine('- ');
        break;
      case 'numbered':
        prefixBodyLine('1. ');
        break;
      case 'quote':
        prefixBodyLine('> ');
        break;
      case 'link':
        insertBodyText('[[', true);
        break;
      case 'newline':
        insertBodyText('\n');
        break;
      case 'backspace':
        handleBodyBackspace();
        break;
      case 'deleteWord':
        handleBodyDeleteWord();
        break;
    }
  };

  const handleInsertSketch = (sketch: NoteSketch) => {
    setSketches((prev) => [...prev, sketch]);
    setIsSketching(false);
  };

  const handleSelectLinkedNote = (
    target: Note,
    relationship: LinkRelationship,
    mode: NoteLinkInsertMode
  ) => {
    setAttachedLinks((prev) => {
      const filtered = prev.filter((l) => l.targetId !== target.id);
      return [...filtered, { targetId: target.id, relationship }];
    });

    if (mode === 'inline') {
      const displayTitle = (target.title || target.id)
        .replace(/[\[\]|]/g, '')
        .trim();
      const sel = lastSelectionRef.current;
      const start = Math.max(0, Math.min(sel?.start ?? content.length, content.length));
      const end = Math.max(start, Math.min(sel?.end ?? start, content.length));
      const before = content.slice(0, start);
      const after = content.slice(end);
      const needsLeadingSpace = before.length > 0 && !/[\s(\[{]$/.test(before);
      const needsTrailingSpace =
        after.length === 0 || !/^[\s.,;:!?)}\]]/.test(after);
      const token = `${needsLeadingSpace ? ' ' : ''}[[${displayTitle}]]${
        needsTrailingSpace ? ' ' : ''
      }`;
      const nextContent = `${before}${token}${after}`;
      const nextPos = before.length + token.length;

      setContent(nextContent);
      lastSelectionRef.current = { start: nextPos, end: nextPos };

      requestAnimationFrame(() => {
        if (bodyTextareaRef.current) {
          bodyTextareaRef.current.focus();
          bodyTextareaRef.current.setSelectionRange(nextPos, nextPos);
        }
      });
    } else {
      requestAnimationFrame(() => {
        bodyTextareaRef.current?.focus();
      });
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Give this note a concise title before saving.');
      titleInputRef.current?.focus();
      return;
    }

    const candidateId = isEditingId ? idDraft : effectiveId;
    const idValidation = validateNoteId(candidateId, '__new__', existingNotes);
    if (!idValidation.ok) {
      setIdError(idValidation.error);
      setIsEditingId(true);
      if (!isEditingId) setIdDraft(candidateId);
      requestAnimationFrame(() => idInputRef.current?.focus());
      return;
    }
    const generatedId = idValidation.newId;

    // If saving while sketching with active strokes, auto-export and attach the drawing
    let finalSketches = sketches;
    if (isSketching && sketchCanvasRef.current?.hasStrokes()) {
      const activeSketch = sketchCanvasRef.current.exportSketch();
      if (activeSketch) {
        finalSketches = [...sketches, activeSketch];
      }
    }

    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-'))
      .filter(Boolean);

    const combinedLinks: NoteLink[] = [...attachedLinks];
    for (const row of linkRows) {
      if (
        row.targetId &&
        !combinedLinks.some((l) => l.targetId === row.targetId)
      ) {
        combinedLinks.push({
          targetId: row.targetId,
          relationship: row.relationship,
        });
      }
    }

    const now = Date.now();
    const newNote: Note = {
      id: generatedId,
      type: noteType,
      title: trimmedTitle,
      content: content.trim(),
      source: source.trim() ? source.trim() : undefined,
      sketches: finalSketches.length > 0 ? finalSketches : undefined,
      tags: Array.from(new Set(tags)),
      links: combinedLinks,
      createdAt: now,
      updatedAt: now,
      status: 'active',
    };

    onCreateNote(newNote);
    onClose();
  };

  const handleFormKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  const typeSegmentedControl = (
    <div
      className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]/70"
      role="radiogroup"
      aria-label="Note type"
    >
      {(['fleeting', 'literature', 'permanent'] as NoteType[]).map((t) => {
        const active = noteType === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => handleTypeSelect(t)}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-[40px] sm:min-h-[44px] text-sm font-medium rounded-full transition-all cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <NoteTypeIcon type={t} className="w-4 h-4" />
            <span>{NOTE_TYPE_META[t].label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={handleFormKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-capture-heading"
      className="no-print fixed inset-0 z-50 bg-[var(--canvas)] text-[var(--text-primary)] overflow-hidden"
    >
      <div
        style={viewportStyle}
        className="w-full h-full flex flex-col bg-[var(--canvas)]"
      >
      {/* Sticky Full-Width Top Bar */}
      <header className="bg-[var(--surface)]/90 backdrop-blur-md shrink-0">
        {/* Phone & Portrait iPad (< lg): Single-Row Header */}
        <div className="flex lg:hidden items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border)]/70">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] min-h-[40px] px-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            Cancel
          </button>

          <div ref={typeMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setTypeMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={typeMenuOpen}
              aria-label={`Note type: ${NOTE_TYPE_META[noteType].label}`}
              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-sm font-medium text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              <NoteTypeIcon type={noteType} className="w-4 h-4 shrink-0" />
              <span>{NOTE_TYPE_META[noteType].label}</span>
              <IconChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" stroke={1.75} aria-hidden="true" />
            </button>

            {typeMenuOpen && (
              <div
                role="menu"
                aria-label="Note type"
                className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-[60] min-w-[160px] bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-xl p-1"
              >
                {(['fleeting', 'literature', 'permanent'] as NoteType[]).map((t) => {
                  const active = noteType === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        handleTypeSelect(t);
                        setTypeMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60 hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <NoteTypeIcon type={t} className="w-4 h-4 shrink-0" />
                      <span>{NOTE_TYPE_META[t].label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="px-4 h-9 rounded-full theme-cta text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Save Card
          </button>
        </div>

        {/* Wide Tablet & Desktop (lg+): Single-Row Header with Segmented Pill */}
        <div className="hidden lg:block px-4 sm:px-8 py-3 border-b border-[var(--border)]/70">
          <div className="flex items-center justify-between gap-3">
            {/* Left: Clean Cancel Action (no cramped title beside action) */}
            <div className="flex items-center shrink-0">
              <h2 id="quick-capture-heading" className="sr-only">
                Quick Capture
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center px-2 md:px-3.5 min-h-[44px] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] rounded-full transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
            </div>

            {/* Center (Wide Tablet / Desktop): Note Type Segmented Pill */}
            <div className="hidden lg:flex items-center justify-center shrink-0">
              {typeSegmentedControl}
            </div>

            {/* Right: Primary Save Card CTA */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                className="px-5 min-h-[44px] text-sm font-medium theme-cta rounded-full transition-colors cursor-pointer whitespace-nowrap"
              >
                Save Card
              </button>
            </div>
          </div>

          {/* Compact Centered Note Type Segmented Pill Row for Portrait iPad */}
          <div className="lg:hidden mt-2.5 flex justify-center overflow-x-auto no-scrollbar">
            {typeSegmentedControl}
          </div>
        </div>
      </header>

      {/* Generous Full-Height Centered Writing Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll flex flex-col">
        <div className="w-full max-w-4xl mx-auto px-5 sm:px-10 pt-4 sm:pt-4 pb-6 sm:pb-8 pb-10 md:pb-[max(1.5rem,env(safe-area-inset-bottom))] flex-1 flex flex-col gap-5">
          {/* Editorial Title Input */}
          <div className="pb-3 border-b border-[var(--border)]/70">
            <div className="mb-4 flex flex-col gap-1">
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                {idSettings.format === 'folgezettel' && (
                  <>
                    <div
                      role="group"
                      aria-label="Card placement"
                      className="order-1 inline-flex items-center bg-[var(--surface-muted)] border border-[var(--border)] rounded-lg p-0.5 text-xs font-sans shrink-0"
                    >
                      <button
                        type="button"
                        aria-pressed={placementMode === 'new'}
                        onClick={() => {
                          setPlacementMode('new');
                          setBranchPickerOpen(false);
                          setCustomId(null);
                          setIdError(null);
                          setIsEditingId(false);
                        }}
                        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                          placementMode === 'new'
                            ? 'bg-[var(--surface)] text-[var(--text-primary)] font-medium border border-[var(--border)]/80 shadow-xs'
                            : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]/50'
                        }`}
                      >
                        New topic
                      </button>
                      <button
                        type="button"
                        aria-pressed={placementMode === 'branch'}
                        onClick={() => {
                          setPlacementMode('branch');
                          setCustomId(null);
                          setIdError(null);
                          setIsEditingId(false);
                          if (!branchParentId && sortedTargets.length > 0) {
                            setBranchParentId(sortedTargets[0].id);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                          placementMode === 'branch'
                            ? 'bg-[var(--surface)] text-[var(--text-primary)] font-medium border border-[var(--border)]/80 shadow-xs'
                            : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface)]/50'
                        }`}
                      >
                        Follow-up
                      </button>
                    </div>

                    {placementMode === 'branch' && (
                      <div
                        ref={branchPickerRef}
                        className="relative order-3 w-full sm:order-2 sm:w-auto font-sans"
                      >
                        <button
                          type="button"
                          aria-haspopup="listbox"
                          aria-expanded={branchPickerOpen}
                          onClick={() => {
                            setBranchQuery('');
                            setBranchPickerOpen((prev) => !prev);
                          }}
                          className="w-full sm:w-auto inline-flex items-center justify-between sm:justify-start gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 sm:py-0.5 text-xs text-[var(--text-primary)] sm:max-w-[16rem] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                        >
                          <span className="truncate">
                            {branchParentNote
                              ? `${branchParentNote.id} — ${branchParentNote.title || 'Untitled'}`
                              : 'Pick a card…'}
                          </span>
                          <IconChevronDown className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                        </button>

                        {branchPickerOpen && (
                          <div
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                setBranchPickerOpen(false);
                              }
                            }}
                            className="absolute left-0 top-[calc(100%+4px)] z-50 w-72 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_16px_40px_-12px_rgba(0,0,0,0.22)] p-1.5"
                          >
                            <input
                              ref={branchSearchInputRef}
                              type="text"
                              value={branchQuery}
                              onChange={(e) => setBranchQuery(e.target.value)}
                              placeholder="Search by ID or title…"
                              aria-label="Search parent card"
                              className="w-full px-2.5 py-1.5 mb-1 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--text-primary)]/10"
                            />
                            <ul
                              role="listbox"
                              aria-label="Parent card options"
                              className="max-h-56 overflow-y-auto overscroll-contain space-y-0.5"
                            >
                              {branchMatches.items.length === 0 ? (
                                <li className="px-2.5 py-2 text-xs text-[var(--text-muted)]">
                                  No matching cards.
                                </li>
                              ) : (
                                branchMatches.items.map((n) => {
                                  const selected = n.id === branchParentId;
                                  return (
                                    <li key={n.id} role="option" aria-selected={selected}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setBranchParentId(n.id);
                                          setCustomId(null);
                                          setIdError(null);
                                          setIsEditingId(false);
                                          setBranchPickerOpen(false);
                                        }}
                                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                                          selected
                                            ? 'bg-[var(--surface-muted)] text-[var(--text-primary)] font-medium'
                                            : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60 hover:text-[var(--text-primary)]'
                                        }`}
                                      >
                                        <span className="font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                                          {n.id}
                                        </span>
                                        <span className="truncate">
                                          {n.title || 'Untitled'}
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })
                              )}
                            </ul>
                            {branchMatches.total > 10 && (
                              <div className="px-2.5 pt-1.5 pb-0.5 text-[11px] text-[var(--text-muted)] border-t border-[var(--border)]/50 mt-1">
                                Type to search all {branchMatches.total} notes…
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}

                <div className="order-2 sm:order-3 sm:ml-auto flex items-center gap-1 shrink-0">
                  <span>ID:</span>
                  {isEditingId ? (
                    <input
                      ref={idInputRef}
                      type="text"
                      value={idDraft}
                      aria-label="Edit note ID"
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setIdDraft(nextVal);
                        const validation = validateNoteId(nextVal, '__new__', existingNotes);
                        setIdError(validation.ok ? null : validation.error);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const validation = validateNoteId(idDraft, '__new__', existingNotes);
                          if (!validation.ok) {
                            setIdError(validation.error);
                            return;
                          }
                          setCustomId(validation.newId === previewId ? null : validation.newId);
                          setIdError(null);
                          setIsEditingId(false);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setIdDraft(effectiveId);
                          setIdError(null);
                          setIsEditingId(false);
                        }
                      }}
                      onBlur={() => {
                        const validation = validateNoteId(idDraft, '__new__', existingNotes);
                        if (!validation.ok) {
                          setIdError(validation.error);
                          return;
                        }
                        setCustomId(validation.newId === previewId ? null : validation.newId);
                        setIdError(null);
                        setIsEditingId(false);
                      }}
                      className={`bg-transparent border-0 border-b rounded-none px-0.5 py-0 outline-none font-mono text-xs tabular-nums text-[var(--text-primary)] min-w-[3.5rem] max-w-[10rem] w-24 ${
                        idError
                          ? 'border-red-500/70 focus:border-red-500'
                          : 'border-[var(--border)] focus:border-[var(--accent)]'
                      }`}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIdDraft(effectiveId);
                        setIdError(null);
                        setIsEditingId(true);
                        requestAnimationFrame(() => {
                          idInputRef.current?.focus();
                          idInputRef.current?.select();
                        });
                      }}
                      title="Click to edit note ID"
                      className="font-mono text-xs tabular-nums text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline underline-offset-2 transition-colors cursor-pointer"
                    >
                      {effectiveId}
                    </button>
                  )}
                </div>
              </div>
              {idError && (
                <span
                  role="alert"
                  className="text-[11px] leading-tight text-red-600 dark:text-red-400"
                >
                  {idError}
                </span>
              )}
            </div>
            <label htmlFor="capture-title" className="sr-only">
              Note Title
            </label>
            <textarea
              ref={titleInputRef}
              id="capture-title"
              rows={1}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setErrorMsg(null);
                e.currentTarget.style.height = 'auto';
                e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                  e.preventDefault();
                  bodyTextareaRef.current?.focus();
                }
              }}
              placeholder="Title"
              className="w-full resize-none overflow-hidden bg-transparent font-serif text-xl md:text-[30px] font-medium tracking-tight leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/65 focus:outline-none block"
            />
          </div>

          {/* Literature Source Citation Line */}
          {noteType === 'literature' && (
            <div className="flex items-center gap-2.5 pb-2.5 border-b border-[var(--border)]/50 shrink-0">
              <IconBook
                className="w-4 h-4 text-[var(--text-muted)] shrink-0"
                stroke={1.75}
                aria-hidden="true"
              />
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Add source citation (book, author, URL, page or timestamp)..."
                className="w-full bg-transparent text-base italic text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] focus:outline-none min-h-[40px]"
              />
            </div>
          )}

          {/* Expanding Writing Body or Sketch Canvas */}
          {isSketching ? (
            <div className="w-full h-auto self-start flex flex-col pb-4 md:pb-5">
              <SketchCanvas
                ref={sketchCanvasRef}
                onInsertSketch={handleInsertSketch}
                onCancel={() => setIsSketching(false)}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-[80px] relative">
              {/* Unified Formatting & Apple Pencil Helper Toolbar */}
              {isBodyFocused && (
                <MarkdownEditorToolbar
                  onAction={handleEditorToolbarAction}
                  onDone={() => {
                    (document.activeElement as HTMLElement | null)?.blur();
                    setIsBodyFocused(false);
                  }}
                  className="mb-0.5"
                />
              )}

              {/* Inline [[ / [ [ Card-Link Autocomplete Popover */}
              {wikiTrigger && wikiSuggestions.length > 0 && (
                <ul
                  role="listbox"
                  aria-label="Link to card"
                  className="absolute left-0 right-0 top-12 z-[60] bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-xl max-h-56 overflow-y-auto py-1"
                >
                  {wikiSuggestions.map((note, idx) => {
                    const active = idx === wikiActiveIndex;
                    return (
                      <li key={note.id} role="option" aria-selected={active}>
                        <button
                          type="button"
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => insertWikiLink(note)}
                          onMouseEnter={() => setWikiActiveIndex(idx)}
                          className={`w-full px-3.5 py-2 text-left text-sm flex items-center gap-2 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60 hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <NoteTypeIcon type={note.type} className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            <span className="font-mono text-xs text-[var(--text-muted)] mr-1.5">
                              {note.id} —
                            </span>
                            <span className="font-medium text-[var(--text-primary)]">
                              {note.title || 'Untitled note'}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <label htmlFor="capture-body" className="sr-only">
                Note Content
              </label>
              <textarea
                ref={bodyTextareaRef}
                id="capture-body"
                value={content}
                onFocus={() => setIsBodyFocused(true)}
                onBlur={() => {
                  recordBodySelection();
                  window.setTimeout(() => {
                    setIsBodyFocused(
                      document.activeElement === bodyTextareaRef.current
                    );
                  }, 0);
                }}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  const caret = e.target.selectionStart;
                  setContent(nextVal);
                  lastSelectionRef.current = {
                    start: caret,
                    end: e.target.selectionEnd,
                  };
                  detectWikiTrigger(nextVal, caret);
                }}
                onKeyDown={(e) => {
                  if (!wikiTrigger || wikiSuggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setWikiActiveIndex((prev) =>
                      (prev + 1) % wikiSuggestions.length
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setWikiActiveIndex((prev) =>
                      (prev - 1 + wikiSuggestions.length) %
                      wikiSuggestions.length
                    );
                  } else if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault();
                    e.stopPropagation();
                    const chosen =
                      wikiSuggestions[wikiActiveIndex] ?? wikiSuggestions[0];
                    if (chosen) insertWikiLink(chosen);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    setWikiTrigger(null);
                  }
                }}
                onSelect={recordBodySelection}
                onKeyUp={recordBodySelection}
                onClick={recordBodySelection}
                placeholder="Write..."
                className="w-full flex-1 min-h-[80px] mt-1 bg-transparent resize-none text-base sm:text-[17px] leading-relaxed text-[var(--text-primary)]/90 placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] text-right pt-1 shrink-0">
                {content.length > 500
                  ? `${content.length} / 500 chars · ${Math.ceil(content.length / 500)} cards`
                  : `${content.length} / 500 chars`}
              </div>
            </div>
          )}

          {/* Attached Transparent Sketches (cleanly above bottom metadata row) */}
          {!isSketching && sketches.length > 0 && (
            <SketchGallery
              sketches={sketches}
              noteTitle={title.trim() || undefined}
              editable
              onRemoveSketch={(sketchId) =>
                setSketches((prev) => prev.filter((s) => s.id !== sketchId))
              }
            />
          )}

          {errorMsg && (
            <p className="text-sm font-medium shrink-0" style={{ color: 'var(--danger-fg)' }}>
              {errorMsg}
            </p>
          )}

          {/* Quiet Bottom Metadata Section (Tags, Links) */}
          <div className="shrink-0 pt-5 border-t border-[var(--border)]/70 space-y-4">
            <div className="space-y-4 text-sm">
              {/* Tags */}
              <div className="w-full relative">
                <label
                  htmlFor="capture-tags"
                  className="block text-[var(--text-secondary)] font-medium mb-1.5"
                >
                  Tags
                </label>
                {showTagSuggestions && (
                  <ul
                    role="listbox"
                    aria-label="Matching tags"
                    className="absolute bottom-full left-0 right-0 mb-1.5 z-50 bg-[var(--surface)] border border-[var(--border)] rounded-xl shadow-lg max-h-48 overflow-y-auto py-1"
                  >
                    {matchingTagSuggestions.map(({ tag, count }, idx) => {
                      const active = idx === activeTagIndex;
                      return (
                        <li
                          key={tag}
                          role="option"
                          aria-selected={active}
                        >
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectTagSuggestion(tag);
                            }}
                            onMouseEnter={() => setActiveTagIndex(idx)}
                            className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              active
                                ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/60 hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <span className="truncate font-medium">#{tag}</span>
                            <span className="text-xs text-[var(--text-muted)] tabular-nums shrink-0">
                              {count}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <input
                  ref={tagsInputRef}
                  id="capture-tags"
                  type="text"
                  autoComplete="off"
                  value={tagsRaw}
                  onChange={(e) => {
                    setTagsRaw(e.target.value);
                    setTagMenuOpen(true);
                    setActiveTagIndex(0);
                  }}
                  onFocus={() => setTagMenuOpen(true)}
                  onBlur={() => setTagMenuOpen(false)}
                  onKeyDown={(e) => {
                    if (!showTagSuggestions) return;
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setActiveTagIndex((prev) =>
                        (prev + 1) % matchingTagSuggestions.length
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setActiveTagIndex((prev) =>
                        (prev - 1 + matchingTagSuggestions.length) %
                        matchingTagSuggestions.length
                      );
                    } else if (e.key === 'Enter' || e.key === 'Tab') {
                      e.preventDefault();
                      e.stopPropagation();
                      const chosen =
                        matchingTagSuggestions[activeTagIndex] ??
                        matchingTagSuggestions[0];
                      if (chosen) selectTagSuggestion(chosen.tag);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopPropagation();
                      setTagMenuOpen(false);
                    }
                  }}
                  placeholder="inbox, cognition, reading"
                  className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-xl px-3.5 min-h-[44px] text-base md:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                />
              </div>

              {/* Links — Custom TouchSelect Dropdowns */}
              <div className="w-full">
                <label
                  htmlFor="capture-link-target-0"
                  className="block text-[var(--text-secondary)] font-medium mb-1.5"
                >
                  Links
                </label>
                <div className="space-y-2">
                  {linkRows.map((row, idx) => {
                    const selectedInOtherRows = new Set(
                      linkRows
                        .filter((_, i) => i !== idx)
                        .map((r) => r.targetId)
                        .filter(Boolean)
                    );
                    const rowTargetOptions = targetNoteOptions.filter(
                      (opt) => opt.value === '' || !selectedInOtherRows.has(opt.value)
                    );

                    return (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                      >
                        <TouchSelect
                          id={`capture-link-relationship-${idx}`}
                          options={RELATIONSHIP_SELECT_OPTIONS}
                          value={row.relationship}
                          onChange={(rel) =>
                            setLinkRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, relationship: rel } : item
                              )
                            )
                          }
                          ariaLabel="Relationship type"
                          menuMinWidth={190}
                          className="sm:shrink-0"
                          triggerClassName="w-full sm:w-auto inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                        />
                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                          <TouchSelect
                            id={`capture-link-target-${idx}`}
                            options={rowTargetOptions}
                            value={row.targetId}
                            onChange={(targetId) =>
                              setLinkRows((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, targetId } : item
                                )
                              )
                            }
                            ariaLabel="Link to note"
                            align="right"
                            menuMinWidth={280}
                            className="flex-1 min-w-0"
                            triggerClassName="w-full inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-3.5 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/10 focus:border-[var(--border-strong)]"
                          />
                          {row.targetId !== '' && (
                            <button
                              type="button"
                              onClick={() =>
                                setLinkRows((prev) =>
                                  prev.length <= 1
                                    ? [{ relationship: 'related', targetId: '' }]
                                    : prev.filter((_, i) => i !== idx)
                                )
                              }
                              aria-label="Remove link"
                              className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                            >
                              <IconX className="w-4 h-4" stroke={1.75} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {linkRows.some((l) => l.targetId !== '') && (
                    <button
                      type="button"
                      onClick={() =>
                        setLinkRows((prev) => [
                          ...prev,
                          { relationship: 'related', targetId: '' },
                        ])
                      }
                      className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] py-1 cursor-pointer transition-colors"
                    >
                      + Add link
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Desktop Keyboard Shortcut Hint */}
            {!isCoarsePointer && (
              <div className="hidden lg:flex justify-end pt-1">
                <span className="text-xs text-[var(--text-muted)]">
                  Press ⌘/Ctrl + Enter to save · Esc to cancel
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
      </div>
      <NoteLinkPickerSheet
        isOpen={linkPickerOpen}
        notes={sortedTargets}
        existingLinkedIds={linkedIdSet}
        defaultRelationship={linkRows[0]?.relationship ?? 'related'}
        onSelectNote={handleSelectLinkedNote}
        onClose={() => setLinkPickerOpen(false)}
      />
    </form>
  );
};
