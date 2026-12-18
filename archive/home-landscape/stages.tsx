// Stages are in the same order as TREE_STAGES. Metro selects the bundled image for the device scale.
import type { ImageRequireSource } from 'react-native';

export const STAGE_ART: readonly ImageRequireSource[] = [
  require('../../assets/tree/day-0.webp'),
  require('../../assets/tree/day-1.webp'),
  require('../../assets/tree/day-3.webp'),
  require('../../assets/tree/day-7.webp'),
  require('../../assets/tree/day-14.webp'),
  require('../../assets/tree/day-30.webp'),
  require('../../assets/tree/day-60.webp'),
  require('../../assets/tree/day-100.webp'),
  require('../../assets/tree/day-180.webp'),
  require('../../assets/tree/day-365.webp'),
];
