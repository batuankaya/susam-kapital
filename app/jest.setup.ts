/**
 * Lightweight Jest setup for React Native primitives used by services & hooks
 * without requiring full react-native runtime transformation.
 */
jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  Alert: {
    alert: jest.fn(),
  },
  Platform: {
    OS: 'ios',
    select: jest.fn((spec: Record<string, unknown>) =>
      'ios' in spec ? spec.ios : spec.default,
    ),
  },
  Linking: {
    openURL: jest.fn(() => Promise.resolve(true)),
    canOpenURL: jest.fn(() => Promise.resolve(true)),
  },
}));
