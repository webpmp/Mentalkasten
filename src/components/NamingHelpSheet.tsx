import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { IconExternalLink, IconX } from '@tabler/icons-react';

interface NamingHelpSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

type GuideTab = 'naming' | 'ids' | 'linking' | 'tags';

const GUIDE_TABS: Array<{ id: GuideTab; label: string }> = [
  { id: 'naming', label: 'Naming' },
  { id: 'ids', label: 'IDs' },
  { id: 'linking', label: 'Linking' },
  { id: 'tags', label: 'Tags' },
];

const ID_ORGANIZATION_ROWS: Array<{
  goal: string;
  pattern: string;
  example: string;
}> = [
  {
    goal: 'New main topic',
    pattern: 'Next whole number',
    example: '1 → 2 → 3',
  },
  {
    goal: 'Direct follow-up / continuation',
    pattern: 'Append a letter',
    example: '2 → 2a → 2b',
  },
  {
    goal: 'Sub-branch / deeper detail',
    pattern: 'Alternate number & letter',
    example: '2a → 2a1 → 2a1a',
  },
  {
    goal: 'Parallel idea in same cluster',
    pattern: 'Increment last character',
    example: '2b → 2c',
  },
];

const NAMING_TEMPLATES: Array<{
  type: string;
  template: string;
  examples: string[];
}> = [
  {
    type: 'Permanent',
    template: '[Subject] + [Verb] + [Effect]',
    examples: ['Constraints boost creativity', 'Small batches reduce cycle time'],
  },
  {
    type: 'Concept',
    template: '[Core Noun Phrase]',
    examples: ['Pairwise comparison', 'Atomic note'],
  },
  {
    type: 'Structure / Hub',
    template: 'MOC - [Broad Topic] or § [Topic]',
    examples: ['MOC - DesignOps', '§ Systems Thinking'],
  },
  {
    type: 'Literature',
    template: '@[AuthorYear] - [Short Title]',
    examples: ['@Ahrens2017 - How to Take Smart Notes'],
  },
  {
    type: 'Process',
    template: '[Action] - [Target]',
    examples: ['Triage - Incoming design requests', 'Audit - Accessibility checklist'],
  },
];

export const NamingHelpSheet: React.FC<NamingHelpSheetProps> = ({
  isOpen,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<GuideTab>('naming');
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartYRef = useRef<number | null>(null);
  const dragStartTimeRef = useRef<number>(0);
  const dragYRef = useRef(0);
  const dismissTimerRef = useRef<number | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<GuideTab, HTMLButtonElement | null>>({
    naming: null,
    ids: null,
    linking: null,
    tags: null,
  });

  const handleSelectTab = (tab: GuideTab) => {
    setActiveTab(tab);
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  };

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIndex =
      e.key === 'ArrowRight'
        ? (index + 1) % GUIDE_TABS.length
        : (index - 1 + GUIDE_TABS.length) % GUIDE_TABS.length;
    const nextTab = GUIDE_TABS[nextIndex].id;
    handleSelectTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  // Close on Escape and lock background scroll while open
  useEffect(() => {
    if (!isOpen) {
      if (dismissTimerRef.current !== null) {
        window.clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
      }
      setDragY(0);
      dragYRef.current = 0;
      setIsDragging(false);
      dragStartYRef.current = null;
      setActiveTab('naming');
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const handleTouchStart = (e: TouchEvent, fromBody: boolean) => {
      if (window.innerWidth >= 768) return;
      if (fromBody && scrollBodyRef.current && scrollBodyRef.current.scrollTop > 0) {
        return;
      }
      dragStartYRef.current = e.touches[0].clientY;
      dragStartTimeRef.current = Date.now();
      dragYRef.current = 0;
      setIsDragging(true);
    };

    const handleTouchMove = (e: TouchEvent, fromBody: boolean) => {
      if (dragStartYRef.current === null) return;
      if (fromBody && scrollBodyRef.current && scrollBodyRef.current.scrollTop > 0) {
        dragStartYRef.current = null;
        setIsDragging(false);
        setDragY(0);
        dragYRef.current = 0;
        return;
      }
      const deltaY = Math.max(0, e.touches[0].clientY - dragStartYRef.current);
      if (deltaY > 0 && e.cancelable) {
        e.preventDefault();
      }
      dragYRef.current = deltaY;
      setDragY(deltaY);
    };

    const handleTouchEnd = () => {
      if (dragStartYRef.current === null) return;
      const currentDragY = dragYRef.current;
      const elapsed = Math.max(1, Date.now() - dragStartTimeRef.current);
      const velocity = currentDragY / elapsed;
      const shouldDismiss = currentDragY > 110 || (currentDragY > 45 && velocity > 0.5);

      dragStartYRef.current = null;
      setIsDragging(false);

      if (shouldDismiss) {
        setDragY(window.innerHeight);
        dismissTimerRef.current = window.setTimeout(() => {
          dismissTimerRef.current = null;
          onClose();
        }, 220);
      } else {
        dragYRef.current = 0;
        setDragY(0);
      }
    };

    const header = headerRef.current;
    const body = scrollBodyRef.current;
    const onHeaderStart = (e: TouchEvent) => handleTouchStart(e, false);
    const onHeaderMove = (e: TouchEvent) => handleTouchMove(e, false);
    const onBodyStart = (e: TouchEvent) => handleTouchStart(e, true);
    const onBodyMove = (e: TouchEvent) => handleTouchMove(e, true);

    header?.addEventListener('touchstart', onHeaderStart, { passive: true });
    header?.addEventListener('touchmove', onHeaderMove, { passive: false });
    header?.addEventListener('touchend', handleTouchEnd, { passive: true });
    header?.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    body?.addEventListener('touchstart', onBodyStart, { passive: true });
    body?.addEventListener('touchmove', onBodyMove, { passive: false });
    body?.addEventListener('touchend', handleTouchEnd, { passive: true });
    body?.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      header?.removeEventListener('touchstart', onHeaderStart);
      header?.removeEventListener('touchmove', onHeaderMove);
      header?.removeEventListener('touchend', handleTouchEnd);
      header?.removeEventListener('touchcancel', handleTouchEnd);

      body?.removeEventListener('touchstart', onBodyStart);
      body?.removeEventListener('touchmove', onBodyMove);
      body?.removeEventListener('touchend', handleTouchEnd);
      body?.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-start justify-center sm:p-6 sm:pt-[10vh] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="naming-help-sheet-title"
          onWheel={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onPointerMove={(e) => e.stopPropagation()}
        >
          {/* Dimmed Backdrop */}
          <motion.div
            key="help-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/35 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Borderless Spacious Slide-Up Sheet */}
          <motion.div
            key="help-panel"
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 32, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            style={{
              transform: `translateY(${dragY}px)`,
              transition: isDragging
                ? 'none'
                : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
            className="relative z-10 w-full max-w-3xl max-h-[85dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] shadow-[0_24px_64px_-16px_rgba(0,0,0,0.28)] overflow-hidden"
          >
            {/* Mobile Grab Handle + Swipeable Header + Tabs */}
            <div ref={headerRef} className="shrink-0 touch-pan-x border-b border-[var(--border)]/50">
              <div className="sm:hidden flex justify-center pt-3 pb-1">
                <span
                  className="w-10 h-1 rounded-full bg-[var(--border-strong)]/70"
                  aria-hidden="true"
                />
              </div>

              {/* Sheet Header */}
              <div className="px-6 sm:px-7 pt-4 pb-3 flex items-center justify-between gap-3">
                <h2
                  id="naming-help-sheet-title"
                  className="text-lg font-semibold text-[var(--text-primary)] truncate leading-snug"
                >
                  Mentalkasten Guide
                </h2>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Mentalkasten Guide"
                  className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer shrink-0"
                >
                  <IconX className="w-5 h-5" stroke={1.75} />
                </button>
              </div>

              {/* Segmented Tab Bar */}
              <div
                role="tablist"
                aria-label="Guide sections"
                className="px-6 sm:px-7 pb-3 flex items-center gap-1"
              >
                {GUIDE_TABS.map((tab, index) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        tabRefs.current[tab.id] = el;
                      }}
                      id={`guide-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-controls={`guide-panel-${tab.id}`}
                      tabIndex={isActive ? 0 : -1}
                      onClick={() => handleSelectTab(tab.id)}
                      onKeyDown={(e) => handleTabKeyDown(e, index)}
                      className={`px-4 min-h-[40px] rounded-xl text-sm transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[var(--surface-muted)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/40'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div
              ref={scrollBodyRef}
              onWheel={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain paper-scroll px-6 sm:px-7 py-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))]"
            >
              {/* Tab: IDs */}
              {activeTab === 'ids' && (
                <div
                  id="guide-panel-ids"
                  role="tabpanel"
                  aria-labelledby="guide-tab-ids"
                  className="space-y-6"
                >
                  <section className="space-y-3" aria-label="How IDs work">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      How IDs Work
                    </h3>

                    <div className="rounded-2xl bg-[var(--surface-muted)]/40 p-4 sm:p-5 space-y-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                      <p>
                        <span className="font-medium text-[var(--text-primary)]">
                          Folgezettel (addressing):
                        </span>{' '}
                        IDs place notes into branching clusters (for example,{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          1
                        </code>
                        ,{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          1a
                        </code>
                        ,{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          1b
                        </code>
                        ,{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          1a1
                        </code>
                        ) so related thoughts sit next to each other in the{' '}
                        <span className="font-medium text-[var(--text-primary)]">
                          Slip Box
                        </span>
                        .
                      </p>
                      <p className="pt-3 border-t border-[var(--border)]/50">
                        <span className="font-medium text-[var(--text-primary)]">
                          Not the same as{' '}
                          <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                            [[links]]
                          </code>
                          :
                        </span>{' '}
                        IDs control <em>where</em> a card lives in a sequence;{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [[wiki-links]]
                        </code>{' '}
                        connect cards across <em>any</em> branch.
                      </p>
                    </div>
                  </section>

                  <section className="space-y-3" aria-label="Editing a note ID">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      Editing a Note ID
                    </h3>

                    <ol className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          1. Open Edit mode:
                        </span>{' '}
                        IDs are read-only in Preview mode to prevent accidental changes.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          2. Click the ID badge:
                        </span>{' '}
                        Select the ID in the card header to open the inline underline editor, type the new ID, and press{' '}
                        <span className="font-medium text-[var(--text-primary)]">Enter</span> (or blur) to save (
                        <span className="font-medium text-[var(--text-primary)]">Escape</span> to cancel).
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          3. Automatic link updates:
                        </span>{' '}
                        Renaming an ID atomically rewrites{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [[oldId]]
                        </code>{' '}
                        and{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [[oldId|Alias]]
                        </code>{' '}
                        references in other notes, your Workbench draft, and card ordering.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          4. Unique &amp; safe characters:
                        </span>{' '}
                        Duplicate IDs (case-insensitive) and{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [ ] | / \
                        </code>{' '}
                        are blocked automatically.
                      </li>
                    </ol>
                  </section>

                  <section className="space-y-3" aria-label="How to organize IDs">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      How to Organize IDs
                    </h3>

                    <div className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden">
                      <div className="hidden sm:grid sm:grid-cols-3 gap-3 px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)]/60">
                        <span>Goal</span>
                        <span>Pattern</span>
                        <span>Example</span>
                      </div>

                      {ID_ORGANIZATION_ROWS.map((row) => (
                        <div
                          key={row.goal}
                          className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-3 px-4 py-3 text-sm items-start"
                        >
                          <div className="font-medium text-[var(--text-primary)]">
                            {row.goal}
                          </div>
                          <div className="text-[var(--text-secondary)]">
                            {row.pattern}
                          </div>
                          <div className="min-w-0">
                            <code className="font-mono text-[12.5px] text-[var(--text-primary)] bg-[var(--surface)] px-2 py-0.5 rounded-md inline-block leading-relaxed break-words max-w-full">
                              {row.example}
                            </code>
                          </div>
                        </div>
                      ))}
                    </div>

                    <p className="text-xs italic text-[var(--text-secondary)] leading-relaxed px-1">
                      IDs don&apos;t need to be perfect upfront—use{' '}
                      <span className="font-medium text-[var(--text-primary)]">
                        Folgezettel
                      </span>{' '}
                      to start, and edit an ID whenever a card clearly belongs under an existing branch.
                    </p>
                  </section>
                </div>
              )}

              {/* Tab 1: Linking */}
              {activeTab === 'linking' && (
                <div
                  id="guide-panel-linking"
                  role="tabpanel"
                  aria-labelledby="guide-tab-linking"
                  className="space-y-3"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                    Inline Linking
                  </h3>

                  <div className="rounded-2xl bg-[var(--surface-muted)]/40 p-4 sm:p-5 space-y-4">
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-[var(--text-secondary)]">
                        Direct link
                      </div>
                      <p className="text-[15px] leading-relaxed text-[var(--text-primary)]">
                        “This fails when teams over-index on velocity, which creates{' '}
                        <code className="font-mono text-[13.5px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [[Technical Debt]]
                        </code>
                        .”
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[var(--border)]/50 space-y-1.5">
                      <div className="text-xs font-medium text-[var(--text-secondary)]">
                        Alias link
                      </div>
                      <p className="text-[14px] leading-relaxed text-[var(--text-primary)]">
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-2 py-1 rounded-md text-[var(--text-primary)] break-all">
                          [[Full Note Title That Is Very Specific|short alias]]
                        </code>
                      </p>
                      <p className="text-sm text-[var(--text-secondary)] leading-relaxed pt-0.5">
                        Renders as{' '}
                        <span className="font-medium text-[var(--text-primary)] bg-[var(--surface)] px-1.5 py-0.5 rounded-md underline decoration-[var(--border-strong)] underline-offset-2">
                          short alias
                        </span>
                        .
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed px-1">
                    Type{' '}
                    <code className="font-mono text-[12px] bg-[var(--surface-muted)] px-1.5 py-0.5 rounded text-[var(--text-primary)]">
                      [[
                    </code>{' '}
                    or tap the link icon to insert a link. Highlight text first to turn it into an alias.
                  </p>

                  <section className="space-y-3 pt-3" aria-label="Link relationship types">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      Link Relationship Types
                    </h3>

                    <ul className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Related:
                        </span>{' '}
                        General connection or parallel idea across branches.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Supports:
                        </span>{' '}
                        Reinforces, provides evidence for, or builds on the target note.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Disagrees:
                        </span>{' '}
                        Contradicts, challenges, or offers a counter-argument to the target note.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Structure:
                        </span>{' '}
                        Places this note inside a topic hub, index, or outline (a{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          §
                        </code>{' '}
                        Structure Note).
                      </li>
                    </ul>
                  </section>
                </div>
              )}

              {/* Tab 2: Naming */}
              {activeTab === 'naming' && (
                <div
                  id="guide-panel-naming"
                  role="tabpanel"
                  aria-labelledby="guide-tab-naming"
                  className="space-y-6"
                >
                  <section className="space-y-3" aria-label="Naming templates">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      Naming Templates
                    </h3>

                    <div className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden">
                      <div className="hidden sm:grid sm:grid-cols-[120px_minmax(0,1.5fr)_minmax(0,1fr)] gap-3 px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] border-b border-[var(--border)]/60">
                        <span>Note Type</span>
                        <span>Template</span>
                        <span>Examples</span>
                      </div>

                      {NAMING_TEMPLATES.map((row) => (
                        <div
                          key={row.type}
                          className="grid grid-cols-1 sm:grid-cols-[120px_minmax(0,1.5fr)_minmax(0,1fr)] gap-1.5 sm:gap-3 px-4 py-3 text-sm items-start"
                        >
                          <div className="font-medium text-[var(--text-primary)]">
                            {row.type}
                          </div>
                          <div className="min-w-0">
                            <code className="font-mono text-[12.5px] text-[var(--text-primary)] bg-[var(--surface)] px-2 py-0.5 rounded-md inline-block leading-relaxed break-words sm:whitespace-nowrap max-w-full">
                              {row.template}
                            </code>
                          </div>
                          <div className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed space-y-0.5">
                            {row.examples.map((ex) => (
                              <div key={ex}>{ex}</div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-3" aria-label="Title rules">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      Title Rules (3–6 Words)
                    </h3>

                    <ol className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          1. Drop filler starters:
                        </span>{' '}
                        Cut “How to…”, “Why…”, “Thoughts on…”, and “The importance of…”.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          2. Use strong single verbs:
                        </span>{' '}
                        Prefer <em className="text-[var(--text-primary)]">drives</em>,{' '}
                        <em className="text-[var(--text-primary)]">blocks</em>,{' '}
                        <em className="text-[var(--text-primary)]">reduces</em>, or{' '}
                        <em className="text-[var(--text-primary)]">enables</em>.
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          3. Run the sentence test:
                        </span>{' '}
                        If a title reads awkwardly inside a sentence, trim words or use a link alias.
                      </li>
                    </ol>
                  </section>

                  <section className="space-y-3" aria-label="Citations and citekeys">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      Citations &amp; Citekeys
                    </h3>

                    <ul className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Inline citations:
                        </span>{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [@AuthorYear]
                        </code>{' '}
                        or{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          [@AuthorYear, p. 42]
                        </code>{' '}
                        (Pandoc/Zettelkasten style)
                      </li>
                      <li className="px-4 sm:px-5 py-3 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Managing citekeys:
                        </span>{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          @AuthorYear
                        </code>{' '}
                        keys connect cleanly to BibTeX files managed in{' '}
                        <span className="font-medium text-[var(--text-primary)]">BibDesk</span>{' '}
                        (Mac),{' '}
                        <span className="font-medium text-[var(--text-primary)]">JabRef</span>{' '}
                        (Windows), or{' '}
                        <span className="font-medium text-[var(--text-primary)]">Zotero</span>.
                      </li>
                    </ul>
                  </section>

                  <section className="space-y-3" aria-label="Distilling notes">
                    <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                      Distilling Notes
                    </h3>

                    <ul className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                      <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">Fleeting:</span>{' '}
                        Quick, raw thoughts captured on the fly.
                      </li>
                      <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">Literature:</span>{' '}
                        Notes and citations from a specific source (e.g.,{' '}
                        <code className="font-mono text-[13px] bg-[var(--surface)] px-1.5 py-0.5 rounded-md text-[var(--text-primary)]">
                          @Ahrens2017
                        </code>
                        ).
                      </li>
                      <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">Permanent:</span>{' '}
                        Refined, standalone ideas written in your own words for long-term linking.
                      </li>
                      <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          Distill to Permanent:
                        </span>{' '}
                        One-tap shortcut in the card menu to promote a Fleeting or Literature note into a Permanent note once you&apos;ve polished the idea—no duplicating or deleting, it just updates the card&apos;s type.
                      </li>
                    </ul>
                  </section>
                </div>
              )}

              {/* Tab 3: Tags */}
              {activeTab === 'tags' && (
                <section
                  id="guide-panel-tags"
                  role="tabpanel"
                  aria-labelledby="guide-tab-tags"
                  aria-label="Tags and connections best practices"
                  className="space-y-3"
                >
                  <h3 className="text-sm font-semibold text-[var(--text-secondary)]">
                    Tags &amp; Connections Best Practices
                  </h3>

                  <ul className="rounded-2xl bg-[var(--surface-muted)]/40 divide-y divide-[var(--border)]/50 overflow-hidden text-[15px] leading-relaxed">
                    <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Tags (1–3 max):
                      </span>{' '}
                      Aim for 2–3 high-signal entry points so cards stay scannable and fit printed index cards.
                    </li>
                    <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Connections:
                      </span>{' '}
                      Regular permanent notes usually hold{' '}
                      <strong className="font-medium text-[var(--text-primary)]">
                        2–5 direct links
                      </strong>
                      ; split notes that grow past 15–20.
                    </li>
                    <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Hub &amp; Structure Notes:
                      </span>{' '}
                      Maps of content act as tables of contents, so dozens of organized links are normal.
                    </li>
                    <li className="px-4 sm:px-5 py-3.5 text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">
                        Meaning over count:
                      </span>{' '}
                      Link only when there is a clear relationship (related, supports, disagrees, or structure).
                    </li>
                  </ul>
                </section>
              )}
            </div>

            {/* Subtle Footer */}
            <div className="shrink-0 px-6 sm:px-7 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-[var(--border)]/50 flex items-center justify-end">
              <a
                href="https://forms.gle/89mGoMZobd4G8vwF6"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <span>Send feedback</span>
                <IconExternalLink className="w-3.5 h-3.5" stroke={1.75} aria-hidden="true" />
              </a>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
