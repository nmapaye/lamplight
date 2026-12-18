import { useLocalSearchParams } from 'expo-router';
import { PersonProfile } from '../../src/PersonProfile.tsx';

export default function Person() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  return <PersonProfile uid={uid} />;
}
