import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDebouncedValue } from '@/src/hooks/use-debounced-value';
import { formatCompactNumber, formatTokenValue } from '@/src/lib/formatters';
import { queryClient } from '@/src/lib/query-client';
import { getNextPageParam, getUser, getUsersUsageTotals, listAllUsers, listUserApiKeys, listUsers } from '@/src/services/admin';
import type { UserUsageTotals } from '@/src/services/admin';
import { adminConfigState, hasAuthenticatedAdminSession } from '@/src/store/admin-config';
import type { AdminUser } from '@/src/types/admin';

const { useSnapshot } = require('valtio/react');

const colors = {
  page: '#f4efe4',
  card: '#fbf8f2',
  mutedCard: '#f1ece2',
  primary: '#1d5f55',
  text: '#16181a',
  subtext: '#6f665c',
  dangerBg: '#fbf1eb',
  danger: '#c25d35',
  accentBg: '#efe4cf',
  accentText: '#8c5a22',
};

type SortOrder = 'desc' | 'asc';
type SortKey = 'last_used' | 'cost' | 'tokens' | 'requests';

const SORT_OPTIONS: Array<[SortKey, string]> = [
  ['last_used', '最近使用'],
  ['cost', '消费'],
  ['tokens', 'Token'],
  ['requests', '请求'],
];
type RangeKey = '24h' | '7d' | '30d';

function getDateRange(rangeKey: RangeKey) {
  const end = new Date();
  const start = new Date();

  if (rangeKey === '24h') {
    start.setHours(end.getHours() - 23, 0, 0, 0);
  } else if (rangeKey === '30d') {
    start.setDate(end.getDate() - 29);
  } else {
    start.setDate(end.getDate() - 6);
  }

  const toDate = (value: Date) => value.toISOString().slice(0, 10);

  return {
    start_date: toDate(start),
    end_date: toDate(end),
    granularity: rangeKey === '24h' ? ('hour' ) : ('day' ),
  };
}

function formatCost(value?: number) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '$0.00';
  return `$${value.toFixed(2)}`;
}

function formatActivityTime(value?: string) {
  if (!value) return '时间未知';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '时间未知';

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  return `${year}/${month}/${day} ${hours}:${minutes}:${seconds}`;
}

function getUserNameLabel(user: AdminUser) {
  if (user.username?.trim()) return user.username.trim();
  if (user.notes?.trim()) return user.notes.trim();
  return user.email.split('@')[0] || '未命名';
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) {
    switch (error.message) {
      case 'BASE_URL_REQUIRED':
        return '请先到服务器页填写服务地址。';
      case 'ADMIN_API_KEY_REQUIRED':
        return '请先到服务器页填写 Admin Token。';
      default:
        return error.message;
    }
  }

  return '当前无法加载页面数据，请检查服务地址、Token 和网络。';
}

function MetricTile({ title, value, tone = 'default' }: { title: string; value: string; tone?: 'default' | 'accent' }) {
  const backgroundColor = tone === 'accent' ? colors.accentBg : colors.mutedCard;
  const valueColor = tone === 'accent' ? colors.accentText : colors.text;

  return (
    <View style={{ flex: 1, minWidth: 0, backgroundColor, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 12 }}>
      <Text style={{ fontSize: 11, color: colors.subtext }}>{title}</Text>
      <Text numberOfLines={1} style={{ marginTop: 6, fontSize: 16, fontWeight: '800', color: valueColor }}>
        {value}
      </Text>
    </View>
  );
}

function UserCard({ user, usage }: { user: AdminUser; usage?: UserUsageTotals }) {
  const isAdmin = user.role?.trim().toLowerCase() === 'admin';
  const userNameLabel = getUserNameLabel(user);
  const statusLabel = `${isAdmin ? 'admin · ' : ''}${user.status || 'active'} · ${userNameLabel}`;
  const totalCost = usage?.cost ?? 0;
  const totalTokens = usage?.tokens ?? 0;
  const totalRequests = usage?.requests ?? 0;

  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 18, padding: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{user.email}</Text>
          <Text style={{ marginTop: 4, fontSize: 12, color: colors.subtext }}>最近使用 {user.last_used_at ? formatActivityTime(user.last_used_at) : '从未使用'}</Text>
        </View>
        <View style={{ alignSelf: 'flex-start', backgroundColor: user.status === 'inactive' || user.status === 'disabled' ? '#cfc5b7' : colors.primary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ fontSize: 10, fontWeight: '700', color: '#fff' }}>{statusLabel}</Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <MetricTile title="7天消费" value={formatCost(totalCost)} tone="accent" />
        <MetricTile title="7天 Token" value={formatTokenValue(totalTokens)} />
        <MetricTile title="7天请求" value={formatCompactNumber(totalRequests)} />
      </View>
    </View>
  );
}

export default function UsersScreen() {
  const config = useSnapshot(adminConfigState);
  const hasAccount = hasAuthenticatedAdminSession(config);
  const [searchText, setSearchText] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('last_used');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const debouncedSearchText = useDebouncedValue(searchText, 250);
  const usageSort = sortKey !== 'last_used';

  const usageRange = useMemo(() => getDateRange('7d'), []);

  // One aggregated request for every user's 7-day usage (cards + usage sorting).
  const usageQuery = useQuery({
    queryKey: ['users-usage-totals', usageRange.start_date, usageRange.end_date],
    queryFn: () => getUsersUsageTotals({ start_date: usageRange.start_date, end_date: usageRange.end_date, limit: 5000 }),
    enabled: hasAccount,
    staleTime: 60_000,
  });
  const usageByUserId = usageQuery.data;

  // "最近使用" (latest usage log per user) is sorted server-side and paginated as you scroll.
  const pagedQuery = useInfiniteQuery({
    queryKey: ['users', debouncedSearchText, sortOrder],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listUsers(debouncedSearchText, pageParam, { sort_by: 'last_used_at', sort_order: sortOrder }),
    getNextPageParam,
    enabled: hasAccount && !usageSort,
  });

  // Usage sorts need every user (the list API can't sort by 7-day usage), then sort on-device.
  const allUsersQuery = useQuery({
    queryKey: ['users-all', debouncedSearchText],
    queryFn: () => listAllUsers(debouncedSearchText),
    enabled: hasAccount && usageSort,
    staleTime: 60_000,
  });

  const usersQuery = usageSort ? allUsersQuery : pagedQuery;

  const users = useMemo(() => {
    if (usageSort) {
      const metric = sortKey as Exclude<SortKey, 'last_used'>;
      const value = (user: AdminUser) => usageByUserId?.get(user.id)?.[metric] ?? 0;
      return [...(allUsersQuery.data ?? [])].sort((left, right) => {
        const diff = value(left) - value(right);
        if (diff !== 0) return sortOrder === 'desc' ? -diff : diff;
        return left.id - right.id;
      });
    }
    const seen = new Set<number>();
    const merged: AdminUser[] = [];
    pagedQuery.data?.pages.forEach((page) =>
      page.items?.forEach((item) => {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      })
    );
    return merged;
  }, [allUsersQuery.data, pagedQuery.data, sortKey, sortOrder, usageByUserId, usageSort]);
  const totalUsers = usageSort ? users.length : pagedQuery.data?.pages[0]?.total ?? users.length;
  const hasNextPage = !usageSort && pagedQuery.hasNextPage;
  const isFetchingNextPage = !usageSort && pagedQuery.isFetchingNextPage;

  const errorMessage = getErrorMessage(usersQuery.error);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.page }}>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 14 }}>
        <View style={{ marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 28, fontWeight: '700', color: colors.text }}>用户</Text>
            <Text style={{ marginTop: 4, fontSize: 12, color: '#8a8072' }}>共 {totalUsers} 位用户，点击进入详情管理。</Text>
          </View>
          <Pressable
            onPress={() => router.push('/users/create-user')}
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontSize: 24, lineHeight: 24, fontWeight: '500' }}>+</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <View style={{ flex: 1, backgroundColor: colors.card, borderRadius: 16, padding: 10 }}>
            <TextInput
              value={searchText}
              onChangeText={setSearchText}
              placeholder="搜索邮箱、用户名或备注"
              placeholderTextColor="#9b9081"
              style={{ backgroundColor: colors.mutedCard, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, color: colors.text }}
            />
          </View>
        </View>

        <View style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {SORT_OPTIONS.map(([key, label]) => {
            const active = sortKey === key;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  if (active) {
                    setSortOrder((value) => (value === 'desc' ? 'asc' : 'desc'));
                  } else {
                    setSortKey(key);
                    setSortOrder('desc');
                  }
                }}
                style={{ backgroundColor: active ? colors.primary : '#e7dfcf', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#fff' : '#4e463e' }}>
                  {label}
                  {active ? (sortOrder === 'desc' ? ' ↓' : ' ↑') : ''}
                </Text>
              </Pressable>
            );
          })}
          {usageSort ? <Text style={{ marginLeft: 'auto', fontSize: 11, color: '#9b9081' }}>近 7 天</Text> : null}
        </View>

        {!hasAccount ? (
          <View style={{ marginTop: 10, backgroundColor: colors.card, borderRadius: 18, padding: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>未连接服务器</Text>
            <Text style={{ marginTop: 8, fontSize: 14, lineHeight: 22, color: colors.subtext }}>请先到“服务器”页完成连接，再查看用户列表。</Text>
            <Pressable
              style={{ marginTop: 14, alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12 }}
              onPress={() => router.push('/settings')}
            >
              <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>去配置服务器</Text>
            </Pressable>
          </View>
        ) : usersQuery.isLoading ? (
          <View style={{ marginTop: 10, backgroundColor: colors.card, borderRadius: 18, padding: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>正在加载用户</Text>
            <Text style={{ marginTop: 8, fontSize: 14, lineHeight: 22, color: colors.subtext }}>已连接服务器，正在拉取用户列表。</Text>
          </View>
        ) : usersQuery.error ? (
          <View style={{ marginTop: 10, backgroundColor: colors.card, borderRadius: 18, padding: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>加载失败</Text>
            <View style={{ marginTop: 12, borderRadius: 14, backgroundColor: colors.dangerBg, paddingHorizontal: 14, paddingVertical: 12 }}>
              <Text style={{ color: colors.danger, fontSize: 14, lineHeight: 20 }}>{errorMessage}</Text>
            </View>
          </View>
        ) : (
          <FlatList
            style={{ marginTop: 10, flex: 1 }}
            data={users}
            keyExtractor={(item) => `${item.id}`}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={usersQuery.isRefetching && !isFetchingNextPage} onRefresh={() => { void usersQuery.refetch(); void usageQuery.refetch(); }} tintColor="#1d5f55" />}
            onEndReached={() => {
              if (hasNextPage && !isFetchingNextPage) void pagedQuery.fetchNextPage();
            }}
            onEndReachedThreshold={0.5}
            ListFooterComponent={
              isFetchingNextPage ? (
                <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                  <ActivityIndicator color={colors.primary} />
                </View>
              ) : users.length > 0 && !hasNextPage ? (
                <Text style={{ paddingVertical: 12, textAlign: 'center', fontSize: 12, color: '#9b9081' }}>已显示全部 {users.length} 位用户</Text>
              ) : null
            }
            contentContainerStyle={{ paddingBottom: 8, gap: 12, flexGrow: users.length === 0 ? 1 : 0 }}
            ListEmptyComponent={
              <View style={{ backgroundColor: colors.card, borderRadius: 18, padding: 16 }}>
                <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>暂无用户</Text>
                <Text style={{ marginTop: 8, fontSize: 14, lineHeight: 22, color: colors.subtext }}>当前搜索条件下没有匹配结果，可以修改关键词后重试。</Text>
              </View>
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  void queryClient.prefetchQuery({ queryKey: ['user', item.id], queryFn: () => getUser(item.id) });
                  void queryClient.prefetchQuery({ queryKey: ['user-api-keys', item.id], queryFn: () => listUserApiKeys(item.id) });
                  router.push(`/users/${item.id}`);
                }}
              >
                <UserCard user={item} usage={usageByUserId?.get(item.id)} />
              </Pressable>
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
