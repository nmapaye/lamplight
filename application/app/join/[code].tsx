import { useLocalSearchParams } from 'expo-router';
import { JoinForm } from '../../src/JoinForm.tsx';

// Opened from a lamplight://join/CODE link.
export default function JoinFromLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <JoinForm initialCode={code ?? ''} />;
}
