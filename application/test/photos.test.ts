import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_CHECKIN_PHOTOS,
  MAX_INLINE_PHOTO_CHARS,
  hasStoredExtraPhotos,
  normalizeCheckInPhotos,
  perPhotoCharBudget,
  remainingPhotoSlots,
  splitCheckInPhotos,
  summarizePhotoPick,
  totalPhotoChars,
} from '../src/domain/photos.ts';

test('normalizeCheckInPhotos handles legacy, empty, multi-photo, and invalid shapes', () => {
  assert.deepEqual(normalizeCheckInPhotos({}), []);
  assert.deepEqual(normalizeCheckInPhotos({ photo: null }), []);
  assert.deepEqual(normalizeCheckInPhotos({ photo: '' }), []);
  assert.deepEqual(normalizeCheckInPhotos({ photo: 'p1' }), ['p1']);
  assert.deepEqual(normalizeCheckInPhotos({ photo: 'p1', extraPhotos: ['p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3', 'p4']);
  assert.deepEqual(
    normalizeCheckInPhotos({ photo: 'p1', extraPhotos: ['p2', '', 123, 'p3', 'p4', 'p5'] }),
    ['p1', 'p2', 'p3', 'p4'],
  );
  // Preserves legacy removal when primary photo was cleared while extraPhotos remained unset/stale.
  assert.deepEqual(normalizeCheckInPhotos({ photo: null, extraPhotos: ['p2'] }), []);
});

test('hasStoredExtraPhotos detects non-empty extraPhotos arrays only', () => {
  assert.equal(hasStoredExtraPhotos(undefined), false);
  assert.equal(hasStoredExtraPhotos({}), false);
  assert.equal(hasStoredExtraPhotos({ extraPhotos: null }), false);
  assert.equal(hasStoredExtraPhotos({ extraPhotos: [] }), false);
  assert.equal(hasStoredExtraPhotos({ extraPhotos: 'p2' }), false);
  assert.equal(hasStoredExtraPhotos({ extraPhotos: ['p2'] }), true);
});

test('splitCheckInPhotos clamps to four and splits primary and extra photos', () => {
  assert.deepEqual(splitCheckInPhotos([]), { photo: null, extraPhotos: [] });
  assert.deepEqual(splitCheckInPhotos(['a']), { photo: 'a', extraPhotos: [] });
  assert.deepEqual(splitCheckInPhotos(['a', 'b', 'c', 'd', 'e']), {
    photo: 'a',
    extraPhotos: ['b', 'c', 'd'],
  });
  assert.deepEqual(splitCheckInPhotos(['', 'a', '', 'b']), { photo: 'a', extraPhotos: ['b'] });
});

test('photo budget helpers track remaining slots and combined char limits', () => {
  assert.equal(MAX_CHECKIN_PHOTOS, 4);
  assert.equal(MAX_INLINE_PHOTO_CHARS, 400_000);
  assert.equal(totalPhotoChars(['abc', 'defg']), 7);
  assert.equal(remainingPhotoSlots(0), 4);
  assert.equal(remainingPhotoSlots(3), 1);
  assert.equal(remainingPhotoSlots(5), 0);
  assert.equal(perPhotoCharBudget(4), 100_000);
  assert.equal(perPhotoCharBudget(3), 133_333);
  assert.equal(perPhotoCharBudget(0), 400_000);
});

test('summarizePhotoPick reports partial failures and limit trimming concisely', () => {
  assert.equal(summarizePhotoPick({ addedCount: 2, failedCount: 0, trimmedCount: 0 }), null);
  assert.equal(summarizePhotoPick({ addedCount: 0, failedCount: 1, trimmedCount: 0 }), 'Couldn’t add that photo. Try another.');
  assert.equal(summarizePhotoPick({ addedCount: 0, failedCount: 2, trimmedCount: 0 }), 'Couldn’t add those photos. Try others.');
  assert.equal(
    summarizePhotoPick({ addedCount: 2, failedCount: 1, trimmedCount: 0 }),
    'Added 2 photos. 1 couldn’t be added.',
  );
  assert.equal(
    summarizePhotoPick({ addedCount: 1, failedCount: 1, trimmedCount: 2 }),
    'Added 1 photo. 1 couldn’t be added. Limit is 4.',
  );
  assert.equal(summarizePhotoPick({ addedCount: 2, failedCount: 0, trimmedCount: 1 }), 'Kept up to 4 photos.');
});
