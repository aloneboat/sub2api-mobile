import type { AdminAccount } from '@/src/types/admin';

export type AccountVisualStatus = {
  key: 'active' | 'paused' | 'rate_limited' | 'error' | 'disabled';
  label: '正常' | '暂停' | '限流' | '异常' | '停用';
  badgeTone: 'success' | 'muted' | 'danger' | 'default';
};

function isFuture(value?: string | null) {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && time > Date.now();
}

export function getAccountError(account: AdminAccount) {
  return account.status === 'error';
}

export function isAccountRateLimited(account: AdminAccount) {
  return isFuture(account.rate_limit_reset_at) || isFuture(account.overload_until) || isFuture(account.temp_unschedulable_until);
}

export function getAccountVisualStatus(account: AdminAccount): AccountVisualStatus {
  const status = `${account.status ?? ''}`.toLowerCase();

  if (status === 'error') return { key: 'error', label: '异常', badgeTone: 'danger' };
  if (status === 'inactive' || status === 'disabled') return { key: 'disabled', label: '停用', badgeTone: 'muted' };
  if (isAccountRateLimited(account)) return { key: 'rate_limited', label: '限流', badgeTone: 'default' };
  if (account.schedulable === false) return { key: 'paused', label: '暂停', badgeTone: 'muted' };
  return { key: 'active', label: '正常', badgeTone: 'success' };
}
