// The Method: a guide to having a quiet time. For now its card on Home opens a sheet that says
// it's coming.
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { BottomSheet, useCloseSheet } from './sheets.tsx';
import { dock, palette, space } from './theme.ts';
import { Button, Card, Chevron, Chip, IconTile, T, styles } from './ui.tsx';

function MethodTile({ size = 44 }: { size?: number }) {
  return (
    <IconTile tone="amber" size={size}>
      <Svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none" stroke={palette.onAccent} strokeWidth={dock.stroke} strokeLinejoin="round">
        <Circle cx={12} cy={12} r={9} />
        <Path d="M15.8 8.2 13.6 13.6 8.2 15.8 10.4 10.4Z" fill={palette.onAccent} />
      </Svg>
    </IconTile>
  );
}

function CloseButton() {
  const close = useCloseSheet();
  return <Button label="Close" kind="secondary" onPress={close} style={{ alignSelf: 'stretch', marginTop: space.lg }} />;
}

export function MethodCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Card onPress={() => setOpen(true)} accessibilityLabel="The Method. How to have a quiet time" style={{ marginTop: space.xl }}>
        <View style={[styles.row, { gap: space.md }]}>
          <MethodTile />
          <View style={{ flex: 1 }}>
            <T variant="heading">The Method</T>
            <T variant="caption" color="textSecondary">How to have a quiet time</T>
          </View>
          <Chevron />
        </View>
      </Card>
      <BottomSheet openKey={open || null} onClose={() => setOpen(false)} contentStyle={{ alignItems: 'center', paddingHorizontal: space.xl, paddingTop: space.xl }}>
        <MethodTile size={64} />
        <T variant="title" align="center" style={{ marginTop: space.lg }}>The Method</T>
        <T color="textSecondary" align="center" style={{ marginTop: space.xs, marginBottom: space.lg }}>A simple guide to having a quiet time.</T>
        <Chip label="Coming soon" tone="accent" />
        <CloseButton />
      </BottomSheet>
    </>
  );
}
