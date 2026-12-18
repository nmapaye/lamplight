// The words Wellspring won't post: strong profanity and slurs, in anything people write for others
// to read. App Review asks apps with user posts to filter objectionable language as well as offer
// Report and Block.
//
// Words the Bible itself uses are left out of the list (ass, hell, damn, bastard, whore, harlot,
// cock, dung, piss, prick, Shittim), so a note that quotes scripture still posts. So are words
// people need for prayer requests, such as abuse, rape and pornography, and words with an everyday
// meaning that's far more common than the slur ("a chink in the armor").

// Whole words, after look-alike characters are read as letters and case is ignored.
const WORDS = [
  // Profanity
  'shit', 'shits', 'shitty', 'shitting', 'shitted', 'shithead', 'shitheads', 'shitter', 'bullshit', 'horseshit', 'dipshit',
  'cunt', 'cunts',
  'bitch', 'bitches', 'bitching', 'bitchy',
  'asshole', 'assholes', 'arsehole', 'arseholes',
  'dickhead', 'dickheads',
  'fck', 'fcking', 'fk', 'fking', 'fkin', 'fuk', 'fuking', 'fukin', 'phuck',
  // Slurs
  'nigger', 'niggers', 'nigga', 'niggas', 'niggaz',
  'faggot', 'faggots', 'fag', 'fags', 'faggy',
  'retard', 'retards', 'retarded',
  'kike', 'kikes', 'spic', 'spics', 'gook', 'gooks',
  'wetback', 'wetbacks', 'beaner', 'beaners', 'towelhead', 'towelheads', 'raghead', 'ragheads',
  'paki', 'pakis', 'tranny', 'trannies', 'dyke', 'dykes',
];

// Found anywhere inside a word: no English word contains them innocently.
const STEMS = ['fuck', 'motherf'];

// Digits and symbols people use in place of letters.
const LOOKALIKES: Record<string, string> = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '$': 's', '5': 's', '7': 't', '+': 't' };

/** Runs of a repeated letter squeezed to one: "shiiit" and "shit" read the same. */
const squeeze = (word: string) => word.replace(/(.)\1+/g, '$1');

const BLOCKED = new Set(WORDS.flatMap((w) => [w, squeeze(w)]));

function words(text: string): string[] {
  const plain = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[0-9!@$+]/g, (ch) => LOOKALIKES[ch] ?? ch);
  const parts = plain.split(/[^a-z]+/).filter(Boolean);
  // Letters spaced or dotted apart ("f u c k", "s.h.i.t") are read as one word.
  const joined: string[] = [];
  let run = '';
  for (const part of parts) {
    if (part.length === 1) {
      run += part;
      continue;
    }
    if (run) joined.push(run);
    run = '';
    joined.push(part);
  }
  if (run) joined.push(run);
  return joined;
}

/** Whether `text` has a word Wellspring won't post. */
export function hasBlockedLanguage(text: string | null | undefined): boolean {
  if (!text) return false;
  return words(text).some((word) => {
    const short = squeeze(word);
    return BLOCKED.has(word) || BLOCKED.has(short) || STEMS.some((stem) => word.includes(stem) || short.includes(stem));
  });
}
