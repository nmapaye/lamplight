import { useLocalSearchParams } from 'expo-router';
import { FriendForm } from '../../src/FriendForm.tsx';

// Opened from a lamplight://friend/CODE link.
export default function FriendFromLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <FriendForm initialCode={code ?? ''} />;
}
