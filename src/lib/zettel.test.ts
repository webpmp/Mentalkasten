import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { renameNoteId } from './zettel';
import { Note, WorkbenchDraft } from '../types/note';

function makeNote(overrides: Partial<Note> & { id: string }): Note {
  return {
    type: 'permanent',
    title: `Title ${overrides.id}`,
    content: '',
    tags: [],
    links: [],
    status: 'active',
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function makeDraft(overrides: Partial<WorkbenchDraft> = {}): WorkbenchDraft {
  return {
    focalNoteId: null,
    title: '',
    content: '',
    updatedAt: 1000,
    ...overrides,
  };
}

describe('renameNoteId', () => {
  it('updates target note id, noteOrder, selectedNoteId, and draft.focalNoteId', () => {
    const notes = [
      makeNote({ id: '1' }),
      makeNote({ id: '2' }),
      makeNote({ id: '3' }),
    ];
    const result = renameNoteId({
      notes,
      noteOrder: ['1', '2', '3'],
      selectedNoteId: '3',
      draft: makeDraft({ focalNoteId: '3', content: 'See [[3]]' }),
      oldId: '3',
      rawNewId: ' 2b ',
    });

    assert.equal(result.ok, true);
    assert.equal(result.changed, true);
    assert.deepEqual(
      result.notes.map((n) => n.id),
      ['1', '2', '2b']
    );
    assert.deepEqual(result.noteOrder, ['1', '2', '2b']);
    assert.equal(result.selectedNoteId, '2b');
    assert.equal(result.draft.focalNoteId, '2b');
    assert.equal(result.draft.content, 'See [[2b]]');
  });

  it('rewrites [[oldId]] and [[oldId|Alias]] while leaving unrelated/title links untouched', () => {
    const notes = [
      makeNote({ id: '3', content: 'Self ref [[3]] and [[3|My Note]]' }),
      makeNote({
        id: '1a',
        content: 'Links to [[3]], [[3|Custom Alias]], [[1]], and [[Title Link]].',
      }),
    ];
    const result = renameNoteId({
      notes,
      noteOrder: ['3', '1a'],
      selectedNoteId: '1a',
      draft: makeDraft({
        content: 'Draft links [[3]], [[3|Alias]], [[Title Link]].',
      }),
      oldId: '3',
      rawNewId: '2b',
    });

    assert.equal(result.ok, true);
    assert.equal(
      result.notes[0].content,
      'Self ref [[2b]] and [[2b|My Note]]'
    );
    assert.equal(
      result.notes[1].content,
      'Links to [[2b]], [[2b|Custom Alias]], [[1]], and [[Title Link]].'
    );
    assert.equal(
      result.draft.content,
      'Draft links [[2b]], [[2b|Alias]], [[Title Link]].'
    );
  });

  it('updates structured note.links entries referencing oldId', () => {
    const notes = [
      makeNote({ id: '3', links: [{ targetId: '1a', relationship: 'related' }] }),
      makeNote({
        id: '1a',
        links: [
          { targetId: '3', relationship: 'supports' },
          { targetId: '2', relationship: 'related' },
        ],
      }),
      makeNote({ id: '2' }),
    ];
    const result = renameNoteId({
      notes,
      noteOrder: ['3', '1a', '2'],
      selectedNoteId: '1a',
      draft: makeDraft(),
      oldId: '3',
      rawNewId: '2b',
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.notes[1].links, [
      { targetId: '2b', relationship: 'supports' },
      { targetId: '2', relationship: 'related' },
    ]);
  });

  it('rejects empty and whitespace-only IDs', () => {
    const notes = [makeNote({ id: '3' })];
    for (const bad of ['', '   ', '\t\n']) {
      const result = renameNoteId({
        notes,
        noteOrder: ['3'],
        selectedNoteId: '3',
        draft: makeDraft(),
        oldId: '3',
        rawNewId: bad,
      });
      assert.equal(result.ok, false);
    }
  });

  it('rejects duplicate IDs (case-insensitive collision)', () => {
    const notes = [makeNote({ id: '2B' }), makeNote({ id: '3' })];
    const result = renameNoteId({
      notes,
      noteOrder: ['2B', '3'],
      selectedNoteId: '3',
      draft: makeDraft(),
      oldId: '3',
      rawNewId: '2b',
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /already in use/i);
    }
  });

  it('rejects invalid characters ([ ] | / \\)', () => {
    const notes = [makeNote({ id: '3' })];
    for (const bad of ['2[b', '2]b', '2|b', '2/b', '2\\b']) {
      const result = renameNoteId({
        notes,
        noteOrder: ['3'],
        selectedNoteId: '3',
        draft: makeDraft(),
        oldId: '3',
        rawNewId: bad,
      });
      assert.equal(result.ok, false);
    }
  });

  it('handles renaming a note to its own current ID as a clean no-op', () => {
    const notes = [makeNote({ id: '3', content: 'Keep [[3]]' })];
    const draft = makeDraft({ focalNoteId: '3', content: 'Keep [[3]]' });
    const result = renameNoteId({
      notes,
      noteOrder: ['3'],
      selectedNoteId: '3',
      draft,
      oldId: '3',
      rawNewId: ' 3 ',
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.changed, false);
      assert.equal(result.notes, notes);
      assert.equal(result.draft, draft);
    }
  });
});
