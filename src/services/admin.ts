import { adminFetch, adminStream } from '@/src/lib/admin-fetch';
import type {
  AccountTodayStats,
  AdminAccount,
  AdminApiKey,
  AdminGroup,
  AdminSettings,
  AdminUser,
  BalanceOperation,
  DashboardModelStats,
  DashboardSnapshot,
  DashboardStats,
  DashboardTrend,
  CreateAccountRequest,
  CreateUserRequest,
  PaginatedData,
  UsageStats,
  UserUsageSummary,
  UserUsageTrendPoint,
} from '@/src/types/admin';

function buildQuery(params: Record<string, string | number | boolean | null | undefined>) {
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });

  const value = query.toString();

  return value ? `?${value}` : '';
}

export function getDashboardStats() {
  return adminFetch<DashboardStats>('/api/v1/admin/dashboard/stats');
}

export function getAdminSettings() {
  return adminFetch<AdminSettings>('/api/v1/admin/settings');
}

export function getDashboardTrend(params: {
  start_date: string;
  end_date: string;
  granularity?: 'day' | 'hour';
  account_id?: number;
  group_id?: number;
  user_id?: number;
}) {
  return adminFetch<DashboardTrend>(`/api/v1/admin/dashboard/trend${buildQuery(params)}`);
}

export function getDashboardModels(params: { start_date: string; end_date: string }) {
  return adminFetch<DashboardModelStats>(`/api/v1/admin/dashboard/models${buildQuery(params)}`);
}

export function getDashboardSnapshot(params: {
  start_date: string;
  end_date: string;
  granularity?: 'day' | 'hour';
  account_id?: number;
  user_id?: number;
  group_id?: number;
  model?: string;
  request_type?: string;
  billing_type?: string | null;
  include_stats?: boolean;
  include_trend?: boolean;
  include_model_stats?: boolean;
  include_group_stats?: boolean;
  include_users_trend?: boolean;
}) {
  return adminFetch<DashboardSnapshot>(`/api/v1/admin/dashboard/snapshot-v2${buildQuery(params)}`);
}

export function getUsageStats(params: {
  start_date: string;
  end_date: string;
  user_id?: number;
  account_id?: number;
  group_id?: number;
  model?: string;
  request_type?: string;
  billing_type?: string | null;
}) {
  return adminFetch<UsageStats>(`/api/v1/admin/usage/stats${buildQuery(params)}`);
}

export const LIST_PAGE_SIZE = 20;

export function listUsers(
  search = '',
  page = 1,
  options: { sort_by?: string; sort_order?: 'asc' | 'desc'; page_size?: number } = {}
) {
  return adminFetch<PaginatedData<AdminUser>>(
    `/api/v1/admin/users${buildQuery({
      page,
      page_size: options.page_size ?? LIST_PAGE_SIZE,
      search: search.trim(),
      sort_by: options.sort_by,
      sort_order: options.sort_order,
    })}`
  );
}

/** Returns the next page number, or undefined when the last page has been loaded. */
export function getNextPageParam<T>(lastPage: PaginatedData<T>, allPages: PaginatedData<T>[]) {
  const loaded = allPages.reduce((sum, page) => sum + (page.items?.length ?? 0), 0);
  const total = Number(lastPage.total ?? 0);
  if (!lastPage.items?.length) return undefined;
  if (total > 0 && loaded >= total) return undefined;
  if (lastPage.pages && lastPage.page >= lastPage.pages) return undefined;
  return (lastPage.page || allPages.length) + 1;
}

export type UserUsageTotals = { requests: number; tokens: number; cost: number };

/**
 * Aggregated usage per user in one request, via the dashboard users-trend endpoint
 * (rows are per day per user; we sum them). Users with no usage are absent.
 */
export async function getUsersUsageTotals(params: { start_date: string; end_date: string; limit?: number }) {
  const data = await adminFetch<{ trend?: UserUsageTrendPoint[] } | UserUsageTrendPoint[]>(
    `/api/v1/admin/dashboard/users-trend${buildQuery({ ...params, granularity: 'day', limit: params.limit ?? 1000 })}`
  );
  const rows = Array.isArray(data) ? data : data?.trend ?? [];
  const totals = new Map<number, UserUsageTotals>();
  rows.forEach((row) => {
    const current = totals.get(row.user_id) ?? { requests: 0, tokens: 0, cost: 0 };
    current.requests += Number(row.requests ?? 0);
    current.tokens += Number(row.tokens ?? 0);
    current.cost += Number(row.actual_cost ?? row.cost ?? 0);
    totals.set(row.user_id, current);
  });
  return totals;
}

export async function listAllUsers(search = '') {
  const first = await listUsers(search, 1, { page_size: 1000, sort_by: 'last_used_at', sort_order: 'desc' });
  const items = [...(first.items ?? [])];
  for (let page = 2; page <= (first.pages ?? 1); page += 1) {
    const next = await listUsers(search, page, { page_size: 1000, sort_by: 'last_used_at', sort_order: 'desc' });
    items.push(...(next.items ?? []));
  }
  return items;
}

export function getUser(userId: number) {
  return adminFetch<AdminUser>(`/api/v1/admin/users/${userId}`);
}

export function createUser(body: CreateUserRequest) {
  return adminFetch<AdminUser>('/api/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function getUserUsage(userId: number, period: 'day' | 'week' | 'month' = 'month') {
  return adminFetch<UserUsageSummary>(`/api/v1/admin/users/${userId}/usage${buildQuery({ period })}`);
}

export function listUserApiKeys(userId: number) {
  return adminFetch<PaginatedData<AdminApiKey>>(`/api/v1/admin/users/${userId}/api-keys${buildQuery({ page: 1, page_size: 100 })}`);
}

export function updateUserBalance(
  userId: number,
  body: { balance: number; operation: BalanceOperation; notes?: string }
) {
  return adminFetch<AdminUser>(
    `/api/v1/admin/users/${userId}/balance`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
    {
      idempotencyKey: `user-balance-${userId}-${Date.now()}`,
    }
  );
}

export function updateUserStatus(userId: number, status: 'active' | 'disabled') {
  return adminFetch<AdminUser>(`/api/v1/admin/users/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
}

export function listGroups(search = '') {
  return adminFetch<PaginatedData<AdminGroup>>(
    `/api/v1/admin/groups${buildQuery({ page: 1, page_size: 20, search: search.trim() })}`
  );
}

export function getGroup(groupId: number) {
  return adminFetch<AdminGroup>(`/api/v1/admin/groups/${groupId}`);
}

export type AccountListParams = {
  search?: string;
  status?: string;
  platform?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  page?: number;
  page_size?: number;
};

export function listAccounts(searchOrParams: string | AccountListParams = '') {
  const params = typeof searchOrParams === 'string' ? { search: searchOrParams } : searchOrParams;
  return adminFetch<PaginatedData<AdminAccount>>(
    `/api/v1/admin/accounts${buildQuery({
      page: params.page ?? 1,
      page_size: params.page_size ?? LIST_PAGE_SIZE,
      search: params.search?.trim(),
      status: params.status,
      platform: params.platform,
      sort_by: params.sort_by,
      sort_order: params.sort_order,
    })}`
  );
}

export function getBatchAccountTodayStats(accountIds: number[]) {
  return adminFetch<{ stats: Record<string, AccountTodayStats> }>('/api/v1/admin/accounts/today-stats/batch', {
    method: 'POST',
    body: JSON.stringify({ account_ids: accountIds }),
  });
}

export function updateAccount(accountId: number, body: Partial<Pick<AdminAccount, 'name' | 'priority' | 'concurrency' | 'rate_multiplier'>> & { notes?: string }) {
  return adminFetch<AdminAccount>(`/api/v1/admin/accounts/${accountId}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export function deleteAccount(accountId: number) {
  return adminFetch<{ message: string }>(`/api/v1/admin/accounts/${accountId}`, { method: 'DELETE' });
}

export function clearAccountError(accountId: number) {
  return adminFetch<AdminAccount>(`/api/v1/admin/accounts/${accountId}/clear-error`, { method: 'POST' });
}

export function clearAccountRateLimit(accountId: number) {
  return adminFetch<AdminAccount>(`/api/v1/admin/accounts/${accountId}/clear-rate-limit`, { method: 'POST' });
}

export function getAccount(accountId: number) {
  return adminFetch<AdminAccount>(`/api/v1/admin/accounts/${accountId}`);
}

export function createAccount(body: CreateAccountRequest) {
  return adminFetch<AdminAccount>('/api/v1/admin/accounts', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function getAccountTodayStats(accountId: number) {
  return adminFetch<AccountTodayStats>(`/api/v1/admin/accounts/${accountId}/today-stats`);
}

/** Per-platform model used for connection tests; other platforms use the server default. */
const TEST_MODEL_BY_PLATFORM: Record<string, string> = {
  openai: 'gpt-5.6-sol',
};

export function getAccountTestModel(platform?: string) {
  return platform ? TEST_MODEL_BY_PLATFORM[platform.toLowerCase()] : undefined;
}

export function testAccount(accountId: number, platform?: string) {
  const modelId = getAccountTestModel(platform);
  return adminStream(`/api/v1/admin/accounts/${accountId}/test`, {
    method: 'POST',
    body: JSON.stringify(modelId ? { model_id: modelId } : {}),
  }).then(parseAccountTestStream);
}

export type AccountTestResult = { success: boolean; model?: string; text: string; error?: string };

/** The test endpoint replies with SSE (`data: {...}` lines), not the JSON envelope. */
export function parseAccountTestStream(raw: string): AccountTestResult {
  const result: AccountTestResult = { success: false, text: '' };
  let completed = false;
  for (const line of raw.split(/\r?\n/)) {
    const match = line.match(/^data:\s*(.*)$/);
    if (!match || !match[1]) continue;
    let event: { type?: string; text?: string; model?: string; success?: boolean; error?: string };
    try {
      event = JSON.parse(match[1]);
    } catch {
      continue;
    }
    if (event.type === 'test_start' && event.model) result.model = event.model;
    if (event.type === 'content' && event.text) result.text += event.text;
    if (event.type === 'error') result.error = event.error || '测试失败';
    if (event.type === 'test_complete') {
      completed = true;
      result.success = Boolean(event.success) && !result.error;
      if (event.error) result.error = event.error;
    }
  }
  if (!completed && !result.error) {
    // Non-SSE body: probably a JSON error envelope.
    try {
      const json = JSON.parse(raw);
      result.error = json.message || json.reason || '测试失败';
    } catch {
      result.error = '测试未返回结果';
    }
  }
  return result;
}

export function refreshAccount(accountId: number) {
  return adminFetch(`/api/v1/admin/accounts/${accountId}/refresh`, {
    method: 'POST',
  });
}

export function setAccountSchedulable(accountId: number, schedulable: boolean) {
  return adminFetch<AdminAccount>(`/api/v1/admin/accounts/${accountId}/schedulable`, {
    method: 'POST',
    body: JSON.stringify({ schedulable }),
  });
}
