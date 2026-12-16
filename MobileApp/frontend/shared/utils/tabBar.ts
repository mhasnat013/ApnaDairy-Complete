// Shared bottom tab-bar metrics (customer / farmer / rider layouts +
// FloatingChatButton). Android gesture/3-button navigation reports a
// bottom safe-area inset; a fixed-height tab bar ignores it, so the
// system nav overlaps tab labels and screen bottom buttons sit flush
// under the bar. Height = content row + inset, padding keeps labels
// clear of the nav area.
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Icon+label row height, excluding the system nav inset. */
export const TAB_BAR_CONTENT_HEIGHT = 74;
/** Gap between screen content (bottom buttons) and the tab bar. */
export const TAB_SCENE_BOTTOM_PADDING = 0; // no reserved strip above tab bar (chatbot floats over content)

export function useTabBarMetrics() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 0);
  return {
    bottomInset,
    tabBarHeight: TAB_BAR_CONTENT_HEIGHT + bottomInset,
    tabBarPaddingBottom: Math.max(bottomInset, 8),
  };
}
