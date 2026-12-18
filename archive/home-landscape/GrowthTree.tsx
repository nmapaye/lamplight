import { useEffect, useId } from 'react';
import { Animated, Image, useWindowDimensions, View, type ImageRequireSource } from 'react-native';
import Svg, { ClipPath, Defs, G, Image as SceneImage, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';
import { treeStage } from '../domain/encouragement.ts';
import { landscape, space } from '../theme.ts';
import { T } from '../ui.tsx';
import { STAGE_ART } from './stages.tsx';

function preload(source: ImageRequireSource | undefined) {
  if (source === undefined) return;
  const uri = Image.resolveAssetSource(source)?.uri;
  if (uri) void Image.prefetch(uri).catch(() => undefined);
}

function Scene({ source, top, width, height }: {
  source: ImageRequireSource;
  top: number;
  width: number;
  height: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const sky = `tree-sky-${id}`;
  const hillside = `tree-bank-${id}`;
  const fade = `tree-fade-${id}`;
  const mask = `tree-mask-${id}`;
  const bottom = top + height;
  const end = bottom + landscape.bankDepth;
  const image = { width, height, preserveAspectRatio: 'xMidYMid slice' };
  const stops: readonly (readonly [number, number])[] = [
    [0, 0],
    [top * 0.32, 0.13],
    [top * 0.8, 0.27],
    [top, 0.46],
    [top + height * 0.066, 1],
    [top + height * 0.83, 1],
    [top + height * 0.915, 0.66],
    [bottom, landscape.bankEdgeOpacity],
    [bottom + landscape.bankDepth * 0.4, landscape.bankTailOpacity],
    [end, 0],
  ];
  return (
    <Svg width={width} height={end} style={{ position: 'absolute', top: 0, left: 0 }} accessible={false}>
      <Defs>
        <ClipPath id={sky}><Rect width={width} height={top} /></ClipPath>
        <ClipPath id={hillside}><Rect y={bottom} width={width} height={landscape.bankDepth} /></ClipPath>
        <LinearGradient id={fade} x1={0} y1={0} x2={0} y2={end} gradientUnits="userSpaceOnUse">
          {stops.map(([offset, opacity]) => <Stop key={offset} offset={offset / end} stopColor="white" stopOpacity={opacity} />)}
        </LinearGradient>
        <Mask id={mask} maskType="alpha" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={end}>
          <Rect width={width} height={end} fill={`url(#${fade})`} />
        </Mask>
      </Defs>
      <G mask={`url(#${mask})`}>
        <G clipPath={`url(#${sky})`}>
          <SceneImage {...image} href={STAGE_ART[0]} transform={`translate(0 ${top}) scale(1 -1.85)`} />
        </G>
        <SceneImage {...image} href={source} y={top} />
        <G clipPath={`url(#${hillside})`}>
          <SceneImage {...image} href={source} transform={`translate(0 ${bottom + height * 2.85}) scale(1 -2.85)`} />
        </G>
      </G>
    </Svg>
  );
}

export function GrowthTree({ streak, scrollY, headerHeight }: {
  streak: number;
  scrollY: Animated.Value;
  headerHeight: number;
}) {
  const { index, stage, next, daysToNext } = treeStage(streak);
  const source = STAGE_ART[index];
  const { width } = useWindowDimensions();
  const height = Math.min(landscape.maximumHeight, Math.round(width * landscape.aspectHeight));
  const overlap = landscape.headerOverlap;
  const sceneTop = Math.max(1, headerHeight - overlap);

  useEffect(() => {
    preload(source);
    preload(STAGE_ART[index + 1]);
  }, [source, index]);

  const toGo = next ? `${daysToNext} ${daysToNext === 1 ? 'day' : 'days'} to ${next.name.toLowerCase()}` : 'Fully grown';
  const fade = scrollY.interpolate({ inputRange: [0, 12, 78, 154, 216], outputRange: [1, 1, 0.75, 0.22, 0], extrapolate: 'clamp' });
  const titleFade = scrollY.interpolate({ inputRange: [0, 68], outputRange: [1, 0], extrapolate: 'clamp' });
  return (
    <View pointerEvents="none">
      <Animated.View style={{ position: 'absolute', top: -headerHeight, left: 0, right: 0, height: sceneTop + height + landscape.bankDepth, opacity: fade }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Scene source={source} top={sceneTop} width={width} height={height} />
      </Animated.View>
      <Animated.View
        accessible
        accessibilityLabel={`${stage.name}. ${streak}-day streak. ${toGo}.`}
        style={{ alignItems: 'center', paddingTop: height - overlap + space.sm, paddingBottom: space.sm, opacity: titleFade }}
      >
        <T variant="heading" align="center">{stage.name}</T>
        <T variant="caption" color="textSecondary" align="center">{toGo}</T>
      </Animated.View>
    </View>
  );
}
