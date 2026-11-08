/**
 * Options for a screen that lives inside a tab navigator but has no tab button (detail pages, forms).
 * Do not use `href: null` for these: since Expo Router 58 that marks the tab `hidden`, and the navigator
 * redirects away from a hidden tab as soon as it is focused (the app lands back on the first tab).
 */
export const hiddenTab = {
  tabBarButton: () => null,
  tabBarItemStyle: { display: 'none' as const }
};
