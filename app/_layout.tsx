import '@/src/global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { StackHeader } from '@/src/components/stack-header';
import { queryClient } from '@/src/lib/query-client';
import { markPerformance } from '@/src/lib/performance';
import { adminConfigState, hydrateAdminConfig } from '@/src/store/admin-config';

const { useSnapshot } = require('valtio/react');

const detailScreenOptions = {
  animation: 'slide_from_right' as const,
  presentation: 'card' as const,
  headerShown: true,
  header: StackHeader,
};

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

export default function RootLayout() {
  const config = useSnapshot(adminConfigState);

  useEffect(() => {
    hydrateAdminConfig()
      .then(() => markPerformance('config_hydrated'))
      .catch(() => undefined);
  }, []);

  const isReady = config.hydrated;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        {!isReady ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f4efe4' }}>
            <ActivityIndicator color="#1d5f55" />
          </View>
        ) : (
          <Stack initialRouteName="(tabs)" screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="login" />
            <Stack.Screen name="users/[id]" options={{ ...detailScreenOptions, title: '用户详情' }} />
            <Stack.Screen name="users/create-account" options={{ ...detailScreenOptions, title: '添加账号' }} />
            <Stack.Screen name="users/create-user" options={{ ...detailScreenOptions, title: '添加用户' }} />
            <Stack.Screen name="accounts/[id]" options={{ ...detailScreenOptions, title: '账号详情' }} />
            <Stack.Screen name="accounts/create" options={{ ...detailScreenOptions, title: '添加账号' }} />
            <Stack.Screen name="accounts/overview" options={{ ...detailScreenOptions, title: '账号清单' }} />
          </Stack>
        )}
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
