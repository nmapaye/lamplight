import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPeopleIndex,
  countHiddenSelections,
  filterPeopleByName,
  normalizeSearchText,
  searchPeopleIndex,
} from '../src/domain/peopleSearch.ts';

test('normalizeSearchText folds case, accents, decomposed marks, and whitespace', () => {
  assert.equal(normalizeSearchText('  José   Álvarez  '), 'jose alvarez');
  assert.equal(normalizeSearchText('Élodie-Núñez'), 'elodie-nunez');
  assert.equal(normalizeSearchText('François Jürgen'), 'francois jurgen');
  assert.equal(normalizeSearchText('Jose\u0301'), 'jose');
  assert.equal(normalizeSearchText('   '), '');
});

test('searchPeopleIndex ranks full prefix before word prefix before substring and handles hyphenated names', () => {
  const names: Record<string, string> = {
    u1: 'Benny Alvarez',
    u2: 'Ana-María López',
    u3: 'Camila Maria',
    u4: 'Mariana',
    u5: 'José María',
  };
  const index = buildPeopleIndex(Object.keys(names), (uid) => names[uid]);

  assert.deepEqual(searchPeopleIndex(index, 'maria'), ['u4', 'u2', 'u3', 'u5']);
  assert.deepEqual(searchPeopleIndex(index, 'ana maria'), ['u2', 'u4']);
  assert.deepEqual(searchPeopleIndex(index, 'ana lop'), ['u2']);
  assert.deepEqual(searchPeopleIndex(index, 'JOSE MAR'), ['u5']);
  assert.deepEqual(searchPeopleIndex(index, 'alvarez'), ['u1']);
  assert.deepEqual(searchPeopleIndex(index, 'lvar'), ['u1']);
});

test('buildPeopleIndex breaks alphabetical ties deterministically by uid', () => {
  const names: Record<string, string> = {
    u_b: 'Ana',
    u_a: 'ana',
  };
  assert.deepEqual(filterPeopleByName(['u_b', 'u_a'], (uid) => names[uid], ''), ['u_a', 'u_b']);
});

test('100-member synthetic fixture supports fast case- and accent-insensitive filtering', () => {
  const special: Record<string, string> = {
    m0: 'José Álvarez',
    m1: 'Élodie Martin',
    m2: 'Ana-María Núñez',
    m3: 'François Bernard',
    m4: 'Jürgen Weber',
    m5: 'Zoë Alvarez',
  };
  const memberIds = Array.from({ length: 100 }, (_, i) => `m${i}`);
  const names = Object.fromEntries(
    memberIds.map((id, i) => [id, special[id] ?? `Member ${String(i).padStart(2, '0')} Reader`]),
  );

  const index = buildPeopleIndex(memberIds, (uid) => names[uid]);
  assert.equal(index.length, 100);
  assert.equal(searchPeopleIndex(index, '').length, 100);

  assert.deepEqual(searchPeopleIndex(index, 'jose alv'), ['m0']);
  assert.deepEqual(searchPeopleIndex(index, 'alvarez'), ['m0', 'm5']);
  assert.deepEqual(searchPeopleIndex(index, 'elodie'), ['m1']);
  assert.deepEqual(searchPeopleIndex(index, 'nunez'), ['m2']);
  assert.deepEqual(searchPeopleIndex(index, 'FRANCOIS'), ['m3']);
  assert.deepEqual(searchPeopleIndex(index, 'jurgen'), ['m4']);
  assert.deepEqual(searchPeopleIndex(index, 'member 99'), ['m99']);
  assert.deepEqual(searchPeopleIndex(index, 'reader 07'), ['m7']);
  assert.deepEqual(searchPeopleIndex(index, 'nonexistent-person'), []);
});

test('countHiddenSelections counts picked people the search leaves out', () => {
  assert.equal(countHiddenSelections(['a', 'b', 'c'], ['b']), 2);
  assert.equal(countHiddenSelections([], ['b']), 0);
});
