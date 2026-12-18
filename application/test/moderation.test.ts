import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasBlockedLanguage } from '../src/domain/moderation.ts';
import { cleanCheckIn } from '../src/backend/checkins.ts';
import { refuseBlockedLanguage } from '../src/backend/types.ts';

test('strong profanity and slurs are caught, however they are spelled', () => {
  for (const text of [
    'what the fuck',
    'FUCKING annoying',
    'you motherfucker',
    'this is bullshit',
    'sh1t happens',
    '$hit',
    'shiiiit',
    'f u c k off',
    's.h.i.t',
    'what a b1tch',
    'Fück',
    'stupid faggot',
  ]) {
    assert.ok(hasBlockedLanguage(text), text);
  }
});

test('scripture, prayer requests and everyday words post', () => {
  for (const text of [
    'Balaam’s ass spoke to him (Numbers 22:28).',
    'A bastard shall not enter into the congregation (Deut 23:2 KJV).',
    'Before the cock crow, thou shalt deny me thrice.',
    'Israel abode in Shittim.',
    'It is hard for thee to kick against the pricks.',
    'Go to hell? No: grace. Damnation is not the end.',
    'The great whore of Revelation 17.',
    'Please pray for my sister: she is a survivor of abuse and rape.',
    'Pray for my fight against pornography.',
    'Read John 3:16 and Psalm 23, then 1 Kings 4.',
    'Class, passage, assassin, Scunthorpe, cocktail, sniggering, therapist.',
    'A chink in the armor.',
    null,
    '',
  ]) {
    assert.equal(hasBlockedLanguage(text), false, String(text));
  }
});

test('saving refuses blocked language with a message that says what to do', () => {
  assert.throws(() => refuseBlockedLanguage('Fine', null, 'oh shit'), /language Wellspring doesn’t allow\. Change it and try again\./);
  assert.doesNotThrow(() => refuseBlockedLanguage('Psalm 23', undefined, null));
  const day = '2026-12-12';
  assert.throws(() => cleanCheckIn({ day, passages: [], note: 'this is bullshit', photos: [] }), /language/);
  assert.equal(cleanCheckIn({ day, passages: [], note: 'Rest in Him.', photos: [] }).note, 'Rest in Him.');
});
