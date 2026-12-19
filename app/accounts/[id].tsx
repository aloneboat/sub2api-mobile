import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getAccountVisualStatus, isAccountRateLimited } from '@/src/lib/account-status';
import { formatDisplayTime, formatTokenValue } from '@/src/lib/formatters';
import {
  clearAccountError,
  clearAccountRateLimit,
  deleteAccount,
  getAccount,
  getAccountTodayStats,
  refreshAccount,
  setAccountSchedulable,
  testAccount,
  updateAccount,
} from '@/src/services/admin';
import type { AdminAccount } from '@/src/types/admin';

const colors = {
  page: '#f4efe4',
  card: '#fbf8f2',
  muted: '#f1ece2',
  text: '#16181a',
  subtext: '#6f665c',
  primary: '#1d5f55',
  dark: '#1b1d1f',
  chip: '#e7dfcf',
  danger: '#a4512b',
  dangerBg: '#f7e1d6',
  successBg: '#e6f4ee',
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 14, marginBottom: 12 }}>
      <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text, marginBottom: 10 }}>{title}</Text>
      {children}
    </View>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: 'danger' }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 6 }}>
      <Text style={{ fontSize: 13, color: colors.subtext }}>{label}</Text>
      <Text selectable style={{ flexShrink: 1, textAlign: 'right', fontSize: 13, fontWeight: '600', color: tone === 'danger' ? colors.danger : colors.text }}>
        {value}
      </Text>
    </View>
  );
}

function Metric({ title, value }: { title: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.muted, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 12 }}>
      <Text style={{ fontSize: 11, color: colors.subtext }}>{title}</Text>
      <Text numberOfLines={1} style={{ marginTop: 6, fontSize: 16, fontWeight: '800', color: colors.text }}>{value}</Text>
    </View>
  );
}

function ActionButton({ label, onPress, busy, tone = 'default', disabled }: { label: string; onPress: () => void; busy?: boolean; tone?: 'default' | 'dark' | 'danger'; disabled?: boolean }) {
  const bg = tone === 'dark' ? colors.dark : tone === 'danger' ? colors.dangerBg : colors.chip;
  const fg = tone === 'dark' ? '#f6f1e8' : tone === 'danger' ? colors.danger : '#4e463e';
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => ({ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, opacity: pressed || disabled ? 0.6 : 1 })}
    >
      <Text style={{ fontSize: 13, fontWeight: '700', color: fg }}>{busy ? '处理中...' : label}</Text>
    </Pressable>
  );
}

function Field({ label, value, onChangeText, numeric, multiline }: { label: string; value: string; onChangeText: (v: string) => void; numeric?: boolean; multiline?: boolean }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={{ fontSize: 12, color: colors.subtext, marginBottom: 6 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        multiline={multiline}
        style={{ backgroundColor: colors.muted, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, minHeight: multiline ? 64 : undefined }}
      />
    </View>
  );
}

function errorText(error: unknown) {
  return error instanceof Error && error.message ? error.message : '操作失败';
}

export default function AccountDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const accountId = Number(id);
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const accountQuery = useQuery({
    queryKey: ['account', accountId],
    queryFn: () => getAccount(accountId),
    enabled: Number.isFinite(accountId),
  });
  const statsQuery = useQuery({
    queryKey: ['account-today-stats', accountId],
    queryFn: () => getAccountTodayStats(accountId),
    enabled: Number.isFinite(accountId),
    staleTime: 60_000,
  });

  const account = accountQuery.data;

  const [form, setForm] = useState({ name: '', priority: '', concurrency: '', rate_multiplier: '', notes: '' });
  useEffect(() => {
    if (!account) return;
    setForm({
      name: account.name ?? '',
      priority: String(account.priority ?? 0),
      concurrency: String(account.concurrency ?? 0),
      rate_multiplier: String(account.rate_multiplier ?? 1),
      notes: account.notes ?? '',
    });
  }, [account]);

  function onAccountUpdated(next?: AdminAccount | unknown) {
    if (next && typeof next === 'object' && 'id' in (next as AdminAccount)) {
      queryClient.setQueryData(['account', accountId], next);
    } else {
      void accountQuery.refetch();
    }
    void queryClient.invalidateQueries({ queryKey: ['accounts'] });
  }

  const mutation = (fn: () => Promise<unknown>, success: string) => ({
    mutationFn: fn,
    onSuccess: (data: unknown) => {
      setFeedback({ ok: true, text: success });
      onAccountUpdated(data);
    },
    onError: (error: unknown) => setFeedback({ ok: false, text: errorText(error) }),
  });

  const testMutation = useMutation({
    mutationFn: () => testAccount(accountId, account?.platform),
    onSuccess: (result) => {
      setFeedback(
        result.success
          ? { ok: true, text: `测试成功${result.model ? `（${result.model}）` : ''}${result.text ? `：${result.text.slice(0, 120)}` : ''}` }
          : { ok: false, text: result.error || '测试失败' }
      );
      onAccountUpdated();
    },
    onError: (error) => setFeedback({ ok: false, text: errorText(error) }),
  });
  const scheduleMutation = useMutation(
    mutation(() => setAccountSchedulable(accountId, account?.schedulable === false), account?.schedulable === false ? '已恢复调度' : '已暂停调度')
  );
  const clearErrorMutation = useMutation(mutation(() => clearAccountError(accountId), '已清除异常状态'));
  const clearRateLimitMutation = useMutation(mutation(() => clearAccountRateLimit(accountId), '已清除限流状态'));
  const refreshMutation = useMutation(mutation(() => refreshAccount(accountId), '凭证已刷新'));
  const saveMutation = useMutation(
    mutation(() => {
      const toNum = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? undefined : Number(v));
      return updateAccount(accountId, {
        name: form.name.trim() || undefined,
        priority: toNum(form.priority),
        concurrency: toNum(form.concurrency),
        rate_multiplier: toNum(form.rate_multiplier),
        notes: form.notes,
      });
    }, '已保存')
  );
  const deleteMutation = useMutation({
    mutationFn: () => deleteAccount(accountId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.removeQueries({ queryKey: ['account', accountId] });
      router.back();
    },
    onError: (error) => setFeedback({ ok: false, text: errorText(error) }),
  });

  if (accountQuery.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, padding: 16 }}>
        <Section title="加载失败">
          <Text style={{ color: colors.danger }}>{errorText(accountQuery.error)}</Text>
        </Section>
      </View>
    );
  }

  const status = getAccountVisualStatus(account);
  const rateLimited = isAccountRateLimited(account);
  const stats = statsQuery.data;
  const isOAuth = account.type === 'oauth' || account.type === 'setup-token';

  return (
    <>
      <Stack.Screen options={{ title: account.name || '账号详情' }} />
      <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.page }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {feedback ? (
            <View style={{ backgroundColor: feedback.ok ? colors.successBg : colors.dangerBg, borderRadius: 12, padding: 12, marginBottom: 12 }}>
              <Text style={{ color: feedback.ok ? colors.primary : colors.danger, fontSize: 13 }}>{feedback.text}</Text>
            </View>
          ) : null}

          <Section title="今日用量">
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Metric title="请求" value={String(stats?.requests ?? 0)} />
              <Metric title="消费" value={`$${Number(stats?.cost ?? 0).toFixed(2)}`} />
              <Metric title="Token" value={formatTokenValue(Number(stats?.tokens ?? 0))} />
            </View>
          </Section>

          <Section title="基础信息">
            <Row label="ID" value={`#${account.id}`} />
            <Row label="状态" value={`${status.label}（${account.status ?? '--'}）`} tone={status.key === 'error' ? 'danger' : undefined} />
            <Row label="调度" value={account.schedulable === false ? '已暂停' : '可调度'} />
            <Row label="平台 / 类型" value={`${account.platform} / ${account.type}`} />
            <Row label="优先级" value={String(account.priority ?? 0)} />
            <Row label="并发" value={`${account.current_concurrency ?? 0} / ${account.concurrency ?? 0}`} />
            <Row label="倍率" value={`${(account.rate_multiplier ?? 1).toFixed(2)}x`} />
            <Row label="分组" value={account.groups?.map((g) => g.name).join('、') || '--'} />
            <Row label="最近使用" value={formatDisplayTime(account.last_used_at)} />
            {account.rate_limit_reset_at ? <Row label="限流解除" value={formatDisplayTime(account.rate_limit_reset_at)} /> : null}
            {account.temp_unschedulable_until ? <Row label="临时不可调度至" value={formatDisplayTime(account.temp_unschedulable_until)} /> : null}
            {account.temp_unschedulable_reason ? <Row label="原因" value={account.temp_unschedulable_reason} /> : null}
            {account.expires_at ? <Row label="过期时间" value={formatDisplayTime(new Date(account.expires_at * 1000).toISOString())} /> : null}
            <Row label="创建时间" value={formatDisplayTime(account.created_at)} />
            {account.error_message ? <Row label="异常信息" value={account.error_message} tone="danger" /> : null}
          </Section>

          <Section title="操作">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ActionButton label="测试连接" tone="dark" busy={testMutation.isPending} onPress={() => { setFeedback(null); testMutation.mutate(); }} />
              <ActionButton
                label={account.schedulable === false ? '恢复调度' : '暂停调度'}
                busy={scheduleMutation.isPending}
                onPress={() => scheduleMutation.mutate()}
              />
              {status.key === 'error' || account.error_message ? (
                <ActionButton label="清除异常" busy={clearErrorMutation.isPending} onPress={() => clearErrorMutation.mutate()} />
              ) : null}
              {rateLimited ? (
                <ActionButton label="清除限流" busy={clearRateLimitMutation.isPending} onPress={() => clearRateLimitMutation.mutate()} />
              ) : null}
              {isOAuth ? <ActionButton label="刷新凭证" busy={refreshMutation.isPending} onPress={() => refreshMutation.mutate()} /> : null}
            </View>
          </Section>

          <Section title="编辑">
            <Field label="名称" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Field label="优先级" numeric value={form.priority} onChangeText={(v) => setForm((f) => ({ ...f, priority: v }))} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="并发上限" numeric value={form.concurrency} onChangeText={(v) => setForm((f) => ({ ...f, concurrency: v }))} />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="倍率" numeric value={form.rate_multiplier} onChangeText={(v) => setForm((f) => ({ ...f, rate_multiplier: v }))} />
              </View>
            </View>
            <Field label="备注" multiline value={form.notes} onChangeText={(v) => setForm((f) => ({ ...f, notes: v }))} />
            <View style={{ flexDirection: 'row' }}>
              <ActionButton label="保存修改" tone="dark" busy={saveMutation.isPending} onPress={() => saveMutation.mutate()} />
            </View>
          </Section>

          <Section title="危险操作">
            <Text style={{ fontSize: 12, color: colors.subtext, marginBottom: 10 }}>删除后账号及其凭证将从服务器移除，无法恢复。</Text>
            <View style={{ flexDirection: 'row' }}>
              <ActionButton
                label="删除账号"
                tone="danger"
                busy={deleteMutation.isPending}
                onPress={() =>
                  Alert.alert('删除账号', `确认删除「${account.name}」吗？此操作不可撤销。`, [
                    { text: '取消', style: 'cancel' },
                    { text: '删除', style: 'destructive', onPress: () => deleteMutation.mutate() },
                  ])
                }
              />
            </View>
          </Section>
        </ScrollView>
      </SafeAreaView>
    </>
  );
}
