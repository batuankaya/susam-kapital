/**
 * Backward-compatible alias for App.tsx while Neon-4 migrates tabs to WorldScreen ("Dünya").
 */
import { WorldScreen, type WorldScreenProps } from './WorldScreen';

export function PrestigeScreen(props: WorldScreenProps) {
  return <WorldScreen {...props} />;
}
