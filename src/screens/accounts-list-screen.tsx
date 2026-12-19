import { useInfiniteQuery, useMutation, useQueries, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { KeyRound, Plus, Search, ShieldCheck, ShieldOff } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { ListCard } from '@/src/components/list-card';
import { ScreenShell } from '@/src/components/screen-shell';
import { useDebouncedValue } from '@/src/hooks/use-debounced-value';
import { getAccountVisualStatus, getAccountError } from '@/src/lib/account-status';
import { formatTokenValue } from '@/src/lib/formatters';
import {
  getUsageStats,
  getNextPageParam,
  listAccounts,
  setAccountSchedulable,
  testAccount,
} from '@/src/services/admin';
import { STATS_RANGE_LABEL, getStatsDateRange, statsRangeState } from '@/src/store/stats-range';
import type { AdminAccount, UsageStats } from '@/src/types/admin';

const { useSnapshot } = require('valtio/react');

type AccountRangeStats = { requests: number; tokens: number; cost: number };

function toRangeStats(stats?: UsageStats): AccountRangeStats {
  return {
    requests: Number(stats?.total_requests ?? 0),
    tokens: Number(stats?.total_tokens ?? 0),
    cost: Number(stats?.total_account_cost ?? stats?.total_actual_cost ?? stats?.total_cost ?? 0),
  };
}

/** Server-side status filters supported by GET /admin/accounts. */
type AccountStatusFilter = 'all' | 'active' | 'unschedulable' | 'rate_limited' | 'error';
type AccountSort = 'name' | 'last_used_at' | 'priority';

const STATUS_FILTERS: Array<[AccountStatusFilter, string]> = [
  ['all', '全部'],
  ['active', '正常'],
  ['unschedulable', '暂停'],
  ['rate_limited', '限流'],
  ['error', '异常'],
];

const SORT_OPTIONS: Array<[AccountSort, string]> = [
  ['name', '名称'],
  ['last_used_at', '最近使用'],
  ['priority', '优先级'],
];

function formatTime(value?: string | null) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

type AccountsListScreenProps = {
  safeAreaEdges?: Edge[];
};

export function AccountsListScreen({ safeAreaEdges }: AccountsListScreenProps) {
  const [searchText, setSearchText] = useState('');
  const [filter, setFilter] = useState<AccountStatusFilter>('all');
  const [sortBy, setSortBy] = useState<AccountSort>('name');
  const [testingAccountId, setTestingAccountId] = useState<number | null>(null);
  const [testFeedbackByAccountId, setTestFeedbackByAccountId] = useState<Record<number, { ok: boolean; text: string }>>({});
  const [togglingAccountId, setTogglingAccountId] = useState<number | null>(null);
  const keyword = useDebouncedValue(searchText.trim(), 300);
  const queryClient = useQueryClient();

  const accountsQuery = useInfiniteQuery({
    queryKey: ['accounts', keyword, filter, sortBy],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      listAccounts({
        search: keyword,
        status: filter === 'all' ? undefined : filter,
        sort_by: sortBy,
        sort_order: sortBy === 'name' ? 'asc' : 'desc',
        page: pageParam,
      }),
    getNextPageParam,
  });

  const items = useMemo(() => {
    const seen = new Set<number>();
    const merged: AdminAccount[] = [];
    accountsQuery.data?.pages.forEach((page) =>
      page.items?.forEach((item) => {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      })
    );
    return merged;
  }, [accountsQuery.data]);
  const total = accountsQuery.data?.pages[0]?.total ?? items.length;

  // Usage for the overview's selected range (24H/7D/30D). The server has no batch
  // endpoint for arbitrary ranges, so query each loaded account (cached per range).
  const { key: rangeKey } = useSnapshot(statsRangeState);
  const rangeLabel = STATS_RANGE_LABEL[rangeKey as keyof typeof STATS_RANGE_LABEL];
  const usageRange = useMemo(() => getStatsDateRange(rangeKey), [rangeKey]);
  const rangeStatsById = useQueries({
    queries: items.map((account) => ({
      queryKey: ['usage-stats', 'account', account.id, usageRange.start_date, usageRange.end_date],
      queryFn: () => getUsageStats({ start_date: usageRange.start_date, end_date: usageRange.end_date, account_id: account.id }),
      staleTime: 60_000,
    })),
    combine: (results) => {
      const map = new Map<number, AccountRangeStats>();
      items.forEach((account, index) => map.set(account.id, toRangeStats(results[index]?.data)));
      return map;
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ accountId, schedulable }: { accountId: number; schedulable: boolean }) =>
      setAccountSchedulable(accountId, schedulable),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['accounts'] }),
  });

  const testMutation = useMutation({
    mutationFn: (account: AdminAccount) => testAccount(account.id, account.platform),
  });

  const errorMessage = accountsQuery.error instanceof Error ? accountsQuery.error.message : '';

  const listHeader = useMemo(
    () => (
      <View className="pb-2">
        <View className="rounded-[24px] bg-[#fbf8f2] p-2.5">
          <View className="flex-row items-center rounded-[18px] bg-[#f1ece2] px-4 py-3">
            <Search color="#7d7468" size={18} />
            <TextInput
              defaultValue=""
              onChangeText={setSearchText}
              placeholder="搜索账号名称"
              placeholderTextColor="#9b9081"
              className="ml-3 flex-1 text-base text-[#16181a]"
            />
          </View>

          <View className="mt-3 flex-row flex-wrap gap-2">
            {STATUS_FILTERS.map(([key, label]) => {
              const active = filter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  className={active ? 'rounded-full bg-[#1d5f55] px-3 py-2' : 'rounded-full bg-[#e7dfcf] px-3 py-2'}
                >
                  <Text className={active ? 'text-xs font-semibold text-white' : 'text-xs font-semibold text-[#4e463e]'}>
                    {active ? `${label} ${total}` : label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="mt-3 flex-row items-center gap-2">
            <Text className="text-xs text-[#7d7468]">排序</Text>
            {SORT_OPTIONS.map(([key, label]) => {
              const active = sortBy === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setSortBy(key)}
                  className={active ? 'rounded-full bg-[#4e463e] px-3 py-2' : 'rounded-full bg-[#e7dfcf] px-3 py-2'}
                >
                  <Text className={active ? 'text-xs font-semibold text-white' : 'text-xs font-semibold text-[#4e463e]'}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    ),
    [filter, sortBy, total]
  );

  const renderItem = useCallback(
    ({ item: account }: { item: AdminAccount }) => {
      const isError = getAccountError(account);
      const visualStatus = getAccountVisualStatus(account);
      const groupsText = account.groups?.map((group) => group.name).filter(Boolean).slice(0, 3).join(' · ');
      const stats = rangeStatsById.get(account.id) ?? { requests: 0, tokens: 0, cost: 0 };
      const nextSchedulable = account.schedulable === false;
      const toggleLabel = nextSchedulable ? '恢复调度' : '暂停调度';
      const testFeedback = testFeedbackByAccountId[account.id];
      const isTogglingCurrent = togglingAccountId === account.id && toggleMutation.isPending;
      const isTestingCurrent = testingAccountId === account.id && testMutation.isPending;

      return (
        <Pressable onPress={() => router.push(`/accounts/${account.id}`)}>
          <ListCard
            title={account.name}
            meta={`#${account.id} · ${account.platform} · ${account.type}`}
            badge={visualStatus.label}
            badgeTone={visualStatus.badgeTone}
            icon={KeyRound}
          >
            <View className="gap-3">
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  {account.schedulable && !isError ? <ShieldCheck color="#7d7468" size={14} /> : <ShieldOff color="#7d7468" size={14} />}
                  <Text className="text-sm text-[#7d7468]">{account.schedulable === false ? '不可调度' : '可调度'}</Text>
                </View>
                <Text className="text-xs text-[#7d7468]">最近使用 {formatTime(account.last_used_at)}</Text>
              </View>

              <View className="flex-row gap-2">
                <View className="flex-1 rounded-[14px] bg-[#f1ece2] px-3 py-3">
                  <Text className="text-[11px] text-[#7d7468]">{rangeLabel} 请求</Text>
                  <Text className="mt-1 text-sm font-bold text-[#16181a]">{formatTokenValue(stats.requests)}</Text>
                </View>
                <View className="flex-1 rounded-[14px] bg-[#f1ece2] px-3 py-3">
                  <Text className="text-[11px] text-[#7d7468]">{rangeLabel} 消费</Text>
                  <Text className="mt-1 text-sm font-bold text-[#16181a]">${stats.cost.toFixed(2)}</Text>
                </View>
                <View className="flex-1 rounded-[14px] bg-[#f1ece2] px-3 py-3">
                  <Text className="text-[11px] text-[#7d7468]">{rangeLabel} Token</Text>
                  <Text className="mt-1 text-sm font-bold text-[#16181a]">{formatTokenValue(stats.tokens)}</Text>
                </View>
              </View>

              <Text className="text-xs text-[#7d7468]">
                优先级 {account.priority ?? 0} · 并发 {account.current_concurrency ?? 0}/{account.concurrency ?? 0} · 倍率 {(account.rate_multiplier ?? 1).toFixed(2)}x
              </Text>

              {groupsText ? <Text className="text-xs text-[#7d7468]">分组 {groupsText}</Text> : null}
              {account.error_message ? <Text numberOfLines={2} className="text-xs text-[#a4512b]">异常信息：{account.error_message}</Text> : null}

              <View className="flex-row gap-2">
                <Pressable
                  className="rounded-full bg-[#1b1d1f] px-4 py-2"
                  disabled={isTestingCurrent}
                  onPress={(event) => {
                    event.stopPropagation();
                    setTestingAccountId(account.id);
                    testMutation.mutate(account, {
                      onSuccess: (result) => {
                        setTestFeedbackByAccountId((current) => ({
                          ...current,
                          [account.id]: result.success
                            ? { ok: true, text: `测试成功${result.model ? `（${result.model}）` : ''}` }
                            : { ok: false, text: result.error || '测试失败' },
                        }));
                        if (result.success) void queryClient.invalidateQueries({ queryKey: ['accounts'] });
                      },
                      onError: (error) => {
                        const message = error instanceof Error && error.message ? error.message : '测试失败';
                        setTestFeedbackByAccountId((current) => ({ ...current, [account.id]: { ok: false, text: message } }));
                      },
                      onSettled: () => {
                        setTestingAccountId((current) => (current === account.id ? null : current));
                      },
                    });
                  }}
                >
                  <Text className="text-xs font-semibold tracking-[1.2px] text-[#f6f1e8]">{isTestingCurrent ? '测试中...' : '测试'}</Text>
                </Pressable>
                <Pressable
                  className="rounded-full bg-[#e7dfcf] px-4 py-2"
                  disabled={isTogglingCurrent}
                  onPress={(event) => {
                    event.stopPropagation();
                    setTogglingAccountId(account.id);
                    toggleMutation.mutate(
                      { accountId: account.id, schedulable: nextSchedulable },
                      { onSettled: () => setTogglingAccountId((current) => (current === account.id ? null : current)) }
                    );
                  }}
                >
                  <Text className="text-xs font-semibold tracking-[1.2px] text-[#4e463e]">{isTogglingCurrent ? '处理中...' : toggleLabel}</Text>
                </Pressable>
              </View>

              {testFeedback ? (
                <Text numberOfLines={3} className={testFeedback.ok ? 'text-xs text-[#1d5f55]' : 'text-xs text-[#a4512b]'}>
                  测试结果：{testFeedback.text}
                </Text>
              ) : null}
            </View>
          </ListCard>
        </Pressable>
      );
    },
    [queryClient, rangeLabel, rangeStatsById, testFeedbackByAccountId, testMutation, testingAccountId, toggleMutation, togglingAccountId]
  );

  const emptyState = useMemo(
    () =>
      accountsQuery.isLoading ? (
        <View className="items-center py-10">
          <ActivityIndicator color="#1d5f55" />
        </View>
      ) : (
        <ListCard title={errorMessage ? '加载失败' : '暂无账号'} meta={errorMessage || '当前筛选条件下没有账号。'} icon={KeyRound} />
      ),
    [accountsQuery.isLoading, errorMessage]
  );

  const listFooter = accountsQuery.isFetchingNextPage ? (
    <View className="items-center py-4">
      <ActivityIndicator color="#1d5f55" />
    </View>
  ) : items.length > 0 && !accountsQuery.hasNextPage ? (
    <Text className="py-4 text-center text-xs text-[#9b9081]">已显示全部 {items.length} 个账号</Text>
  ) : null;

  return (
    <ScreenShell
      title="账号管理"
      subtitle="筛选、测试、调度开关；点击账号查看详情与更多操作。"
      right={(
        <Pressable
          onPress={() => router.push('/accounts/create')}
          className="h-10 w-10 items-center justify-center rounded-[12px] bg-[#1d5f55]"
        >
          <Plus color="#fff" size={22} />
        </Pressable>
      )}
      variant="minimal"
      scroll={false}
      safeAreaEdges={safeAreaEdges}
      bottomInsetClassName="pb-0"
      contentGapClassName="mt-2 gap-2"
    >
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 12, flexGrow: 1 }}
        data={items}
        renderItem={renderItem}
        keyExtractor={(item) => `${item.id}`}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={accountsQuery.isRefetching && !accountsQuery.isFetchingNextPage}
            onRefresh={() => {
              void accountsQuery.refetch();
              void queryClient.invalidateQueries({ queryKey: ['usage-stats', 'account'] });
            }}
            tintColor="#1d5f55"
          />
        }
        onEndReached={() => {
          if (accountsQuery.hasNextPage && !accountsQuery.isFetchingNextPage) void accountsQuery.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={emptyState}
        ListFooterComponent={listFooter}
        ItemSeparatorComponent={() => <View className="h-4" />}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
      />
    </ScreenShell>
  );
}
