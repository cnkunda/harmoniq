import { Tabs } from 'expo-router/js-tabs'
import {
    BarChart3,
    Compass,
    FlaskConical,
    Home,
    Library,
    Music,
    Palette,
    Settings
} from 'lucide-react-native'

import { colors } from '@/src/constants/colors'

/** Slightly larger than React Navigation default (~24) for clearer tab targets. */
const TAB_BAR_ICON_SIZE = 26

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarAccessibilityLabel: 'Main navigation',
        tabBarStyle: {
          backgroundColor: colors.wood[800],
          borderTopColor: `${colors.wood[700]}80`,
          paddingBottom: 8,
          paddingTop: 6,
          height: 68,
        },
        tabBarLabelPosition: 'below-icon',
        tabBarActiveTintColor: colors.amber.light,
        tabBarInactiveTintColor: colors.muted.brown,
        tabBarLabelStyle: {
          fontFamily: 'DMSans-Medium',
          fontSize: 10,
          letterSpacing: 0.4,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <Home color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Library',
          tabBarIcon: ({ color }) => <Library color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="progress"
        options={{
          title: 'Progress',
          tabBarIcon: ({ color }) => <BarChart3 color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="jam"
        options={{
          title: 'Jam',
          tabBarIcon: ({ color }) => <Music color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: 'Discover',
          tabBarIcon: ({ color }) => <Compass color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => <Settings color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      {/*
        Hidden from the tab bar but still routable. Expo Router 58 changed
        `href: null` to `hidden: true`, which redirects direct navigation to the
        first tab; `tabBarButton: () => null` hides the button while keeping the
        route linkable via router.push() and its URL.
      */}
      <Tabs.Screen
        name="design-preview"
        options={{
          title: 'Design',
          tabBarButton: () => null,
          tabBarIcon: ({ color }) => <Palette color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="analyze-debug"
        options={{
          title: 'Analyze',
          tabBarButton: () => null,
          tabBarIcon: ({ color }) => <FlaskConical color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
      <Tabs.Screen
        name="musicxml-render-test"
        options={{
          title: 'MusicXML Test',
          tabBarButton: () => null,
          tabBarIcon: ({ color }) => <Music color={color} size={TAB_BAR_ICON_SIZE} strokeWidth={2} />,
        }}
      />
    </Tabs>
  )
}
