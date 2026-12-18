// Wellspring's look, in one place: one light theme. Every color, gradient, font, size, radius and
// timing the app draws with comes from here. The widget (targets/widget) is native and keeps a copy
// of the few colors it uses in its asset catalog.

export type Palette = {
  background: string;
  backgroundBottom: string;
  textPrimary: string;
  /** Quieter text. Text is never drawn at lower opacity: it uses this instead. */
  textSecondary: string;
  iconInactive: string;
  /** Icons, links, labels, the leaf, and primary buttons. */
  accent: string;
  accentText: string;
  hollowStroke: string;
  dotGreen: string;
  dotGold: string;
  todayText: string;
  todayCapsuleFill: string;
  todayCapsuleBorder: string;
  /** The empty part of today's ring, which `track` would lose against the capsule. */
  todayTrack: string;
  /** The dashed outline of a missed day. */
  missedStroke: string;
  sky: string;
  skyText: string;
  skyTint: string;
  fruit: string;
  fruitText: string;
  onAccent: string;
  /** The only color for done: a completed day, the done part of a pie or bar. */
  complete: string;
  onComplete: string;
  /** What isn't done yet, and empty: always solid. */
  track: string;
  /** "Not done yet" outlines and dashed empty states. */
  statusGray: string;
  /** Behind someone's initials until they add a photo. */
  noPhoto: string;
  /** Cards: translucent white over a blur. */
  card: string;
  border: string;
  /** Fields and secondary buttons. */
  surface: string;
  /** Bottom sheets and pop-outs where Liquid Glass isn't available, over `overlay`. */
  sheet: string;
  /** Mixed into the glass of sheets and pop-outs, so text on them stays readable. */
  sheetTint: string;
  /** Whiter, for the small profile menu. */
  menuTint: string;
  overlay: string;
  /** Behind small controls laid over a photo. */
  scrim: string;
  danger: string;
  /** The camera's viewfinder, its controls, and the frosted chips over the picture. */
  camera: string;
  onCamera: string;
  cameraControl: string;
};

export const palette: Palette = {
  background: '#EAF6FC',
  backgroundBottom: '#EFF8EA',
  textPrimary: '#12331F',
  textSecondary: '#4A6B55',
  iconInactive: '#6E8A77',
  accent: '#1F8A45',
  accentText: '#1F7E41',
  hollowStroke: '#9DB3A4',
  dotGreen: '#43A85A',
  dotGold: '#F5B841',
  todayText: '#1A713B',
  todayCapsuleFill: 'rgba(67,168,90,0.12)',
  todayCapsuleBorder: 'rgba(67,168,90,0.25)',
  todayTrack: '#C3D6C8',
  missedStroke: '#A9BDB0',
  sky: '#3A9FD8',
  skyText: '#226A97',
  skyTint: 'rgba(58,159,216,0.12)',
  fruit: '#E8913A',
  fruitText: '#A55716',
  onAccent: '#FFFFFF',
  complete: '#43A85A',
  onComplete: '#12331F',
  track: '#E2EFE3',
  statusGray: '#CFDCD2',
  noPhoto: '#69756E',
  card: 'rgba(255,255,255,0.80)',
  border: 'rgba(18,51,31,0.06)',
  surface: '#FFFFFF',
  sheet: 'rgba(255,255,255,0.94)',
  sheetTint: 'rgba(255,255,255,0.3)',
  menuTint: 'rgba(255,255,255,0.75)',
  overlay: 'rgba(18,51,31,0.20)',
  scrim: 'rgba(18,51,31,0.55)',
  danger: '#B4412F',
  camera: '#0B1411',
  onCamera: '#FFFFFF',
  cameraControl: 'rgba(255,255,255,0.18)',
};

/** Gradients, as color stops from start to end. */
export const gradients = {
  complete: ['#6CC4F0', '#43A85A'],
  amber: ['#FFE29A', '#F5B841', '#E8913A'],
  /** Only on the camera button. */
  camera: ['#6CC4F0', '#3FB8A0', '#43A85A'],
  /** The week still under way in the weekly report: `complete`, lighter. */
  completeSoft: ['#C4E7F9', '#B4DCBD'],
} as const;

export const glows = {
  page: linearGradient([palette.background, palette.backgroundBottom], 180),
  tabBar: linearGradient(['rgba(239,248,234,0)', palette.backgroundBottom], 180),
} as const;

export const cardShadow = '0 6px 20px rgba(31,138,69,0.08)';
/** Under the profile menu, which floats higher than a card. */
export const menuShadow = '0 16px 40px rgba(18,51,31,0.18)';

/** CSS for a linear gradient through `stops`, at `angle` degrees (90 runs left to right). */
export function linearGradient(stops: readonly string[], angle = 135): string {
  return `linear-gradient(${angle}deg, ${stops.join(', ')})`;
}

/** Behind a group's initials when it has no photo, picked from its id. People's are gray. */
export const groupColors = ['#2F8A63', '#18B3A6', '#2563C9', '#E89B5A', '#C46A87'] as const;

/** Google Fonts, loaded at start: Newsreader for headings and numbers, Figtree for everything else. */
export const fonts = {
  wordmark: 'Newsreader_500Medium_Italic',
  serif: 'Newsreader_600SemiBold',
  reader: 'Newsreader_400Regular',
  sans: 'Figtree_400Regular',
  sansStrong: 'Figtree_600SemiBold',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const margin = 20;

export const radius = {
  /** Cards, sheets and pop-outs. */
  card: 20,
  /** Rows, fields and buttons. */
  control: 14,
  /** The profile menu. */
  menu: 22,
  /** Progress bars. */
  bar: 3,
  /** Fully round: avatars, icon buttons, circles and chips. */
  round: 999,
} as const;

export const sizes = {
  /** The smallest thing you can tap. */
  touch: 44,
  iconButton: 44,
  icon: 22,
  cameraButton: 62,
  button: 50,
  bar: 6,
  groupBar: 8,
  /** Gold and gray outlines, and the gap inside them on avatars. */
  ring: 2,
  ringGap: 2,
  tabBar: 64,
} as const;

/** Durations in ms. Everything eases out; nothing bounces. */
export const motion = {
  fade: 300,
  sheet: 350,
  /** A ring's arc or a group bar moving to its value. */
  draw: 700,
  /** Between rings in a row or grid as they draw in, and at most this much in all. */
  stagger: 40,
  staggerMax: 400,
  /** Amber fading in over a ring or bar that just closed. */
  amber: 450,
  /** The glow swelling once and settling, after the amber. */
  swell: 1200,
  /** Your dot scaling in after its arc or bar settles, and changing color. */
  dot: 350,
  dotTone: 300,
  /** A group's "X of N" changing. */
  count: 300,
  /** A ring's photo fading in. */
  photo: 200,
  /** A weekly report bar growing, and the wait between one and the next. */
  weekBar: 700,
  weekBarStagger: 50,
  /** A group's members sliding in, one after another, and then Add. */
  member: 450,
  memberStagger: 70,
  memberAdd: 350,
  /** The profile menu growing out of its corner. */
  menu: 250,
  /** Home, after you log: when your groups' bars move. */
  logBars: 1500,
  /** The one curve for all of it: ease-out, no overshoot. */
  curve: [0.2, 0.7, 0.2, 1] as const,
} as const;

/**
 * The launch screen: a seed appears, the sprout grows out of it as one piece, then the wordmark
 * rises in. Sizes are in the sprout's 60-unit drawing (the same as assets/icon.svg), which shows
 * at `size` points. Times are in ms from when it appears.
 */
export const sprout = {
  size: 120,
  units: 60,
  /** The sprout's one gradient, from the top right of its shape to the bottom left. */
  leafLight: '#A3E86A',
  leafMid: '#3DAA55',
  leafDark: '#1E7D3D',
  seed: '#8C6A3E',
  highlightOpacity: 0.45,
  shadow: '#43A85A',
  shadowOpacity: 0.18,
  wordmarkSize: 34,
  wordmarkGap: 18,
  wordmarkRise: 10,
  /**
   * Before the intro, on the still background: until the app has built its first screen and
   * `appSettle` more, or `appWait` if it's still loading by then.
   */
  appSettle: 250,
  appWait: 600,
  seedAt: 100,
  seedFor: 500,
  /** The sprout scales up from `growFrom`, fading in over the first `growFadeShare` of it. */
  growAt: 500,
  growFor: 1100,
  growFrom: 0.15,
  growFadeShare: 0.25,
  wordmarkAt: 1600,
  wordmarkFor: 600,
  /** Only while still loading, once grown: upright, this far back, this far forward, upright. */
  swayTurn: 2.5,
  swayCycle: 4000,
  /** With Reduce Motion: how long the finished sprout shows before it can fade into the app. */
  stillFor: 1000,
  /** Into the app, once loaded and the intro is over. */
  fadeOut: 400,
} as const;

/** The sprout behind the top of Home, swaying as on the launch screen. */
export const hero = {
  size: 120,
  /** How far down the page starts, under the top bar. */
  height: 168,
  glow: 300,
  glowFill: 'radial-gradient(circle at center, rgba(255,255,255,0.95), rgba(255,255,255,0.55) 38%, rgba(255,255,255,0) 70%)',
  /** In the sprout's units: how soft it gets as it fades. */
  blur: 1.3,
  /** Scrolled this far: it starts to go, is at its softest, is gone. */
  fadeFrom: 10,
  fadeSoft: 70,
  fadeEnd: 150,
} as const;

/** Where a calendar starts, and who joined when: lines before a day's cell. */
export const marks = {
  line: 2.5,
  /** Room under a row for a start line's label. */
  labelHeight: 14,
  label: 9,
  /** A day before the start. */
  dot: 4,
  avatar: 15,
  dash: 0.1,
  gap: 5,
} as const;

/** Future days in calendars and weeks. */
export const futureOpacity = 0.35;
export const completion = {
  ringSize: 38,
  calendarSize: 32,
  ringStroke: 5,
  calendarStroke: 4,
  ringRadius: 0.4,
  ringDot: 9,
  barDot: 10,
  dotStroke: 1.6,
  dayText: 12,
  capsuleRadius: 18,
  calendarCapsuleRadius: 14,
  capsulePaddingTop: 8,
  capsulePaddingBottom: 6,
  capsulePaddingX: 6,
  capsuleBorder: 1,
  amberGlow: '0 0 5px rgba(245,184,65,0.55)',
  /** The glow at the top of its one swell: twice as wide. */
  amberGlowSwell: '0 0 10px rgba(245,184,65,0.75)',
  amberGlowColor: '#F5B841',
  amberGlowOpacity: 0.55,
  amberBlur: 5,
  /** A missed day: a dashed ring instead of the track, scaled with the ring from ringSize. */
  missedStroke: 2.2,
  missedCalendarStroke: 1.8,
  missedDash: 3.2,
  missedGap: 3.6,
  /** A done day's photo sits this far inside the ring's stroke. */
  photoInset: 2,
  groupCardFill: 'rgba(255,255,255,0.85)',
  groupAvatar: 36,
  groupCardPaddingY: 12,
  groupCardPaddingX: 14,
} as const;

export const dock = {
  fill: 'rgba(255,255,255,0.62)',
  fallback: 'rgba(255,255,255,0.88)',
  border: '#FFFFFF',
  borderWidth: 1,
  shadow: '0 14px 34px rgba(31,138,69,0.18)',
  blur: 32,
  paddingX: 24,
  paddingY: 8,
  gap: 30,
  icon: 24,
  stroke: 1.8,
  dotSize: 5,
  dotGap: 4,
  orbIcon: 26,
  /** How far the camera button's center sits above the bar's. */
  orbLift: 8,
  orbBorder: 'rgba(255,255,255,0.75)',
  orbBorderWidth: 1.5,
  halo: 'radial-gradient(circle at center, rgba(108,196,240,0.45), rgba(108,196,240,0) 72%)',
  haloSize: 94,
  fadeHeight: 120,
} as const;

const tracking = (px: number, em: number) => px * em;

export const typography = {
  wordmark: { fontFamily: fonts.wordmark, fontSize: 27, lineHeight: 32 },
  /** Page titles. */
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, letterSpacing: tracking(28, -0.01) },
  heading: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 26, letterSpacing: tracking(20, -0.01) },
  /** Big numbers in stats. */
  number: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, fontVariant: ['tabular-nums'] },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22.5 },
  scripture: { fontFamily: fonts.reader, fontSize: 18, lineHeight: 28.8 },
  verseNumber: { fontFamily: fonts.sansStrong, fontSize: 11 },
  /** Names and buttons. */
  bodyStrong: { fontFamily: fonts.sansStrong, fontSize: 15, lineHeight: 22.5 },
  caption: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 18 },
  captionStrong: { fontFamily: fonts.sansStrong, fontSize: 13, lineHeight: 18 },
  /** Under a calendar's start line. */
  mark: { fontFamily: fonts.sansStrong, fontSize: marks.label, lineHeight: 12, letterSpacing: tracking(marks.label, 0.1) },
  label: { fontFamily: fonts.sansStrong, fontSize: 12, lineHeight: 16, letterSpacing: tracking(12, 0.12), textTransform: 'uppercase' },
  code: { fontFamily: fonts.sansStrong, fontSize: 26, lineHeight: 32, letterSpacing: 4, fontVariant: ['tabular-nums'] },
} as const;

export type TypeVariant = keyof typeof typography;
