import fs from 'fs';
import path from 'path';

const source = (relativePath: string) => fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

describe('Supabase Edge Function security contracts', () => {
  test.each(['analyze', 'suggest-collections'])('%s validates the user and durable quota before OpenRouter', name => {
    const edge = source(`supabase/functions/${name}/index.ts`);
    const authIndex = edge.indexOf('supabase.auth.getUser(accessToken)');
    const quotaIndex = edge.indexOf('consumeReFindAiQuota(');
    const providerIndex = edge.indexOf("fetch('https://openrouter.ai/api/v1/chat/completions'");

    expect(authIndex).toBeGreaterThan(0);
    expect(quotaIndex).toBeGreaterThan(authIndex);
    expect(providerIndex).toBeGreaterThan(quotaIndex);
    expect(edge).toContain('readBodyWithLimit(req');
    expect(edge.indexOf('provider.json()')).toBeLessThan(edge.indexOf('clearTimeout(timeout)'));
  });

  test('quota migration is service-role-only, RLS-protected, and returns an atomic limit decision', () => {
    const migration = source('supabase/migrations/20260804000000_refind_ai_rate_limits.sql');
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('revoke all on table');
    expect(migration).toContain('grant execute on function public.consume_refind_ai_quota(uuid, text) to service_role');
    expect(migration).toContain('on conflict (user_id, endpoint, window_started_at)');
    expect(migration).toContain('where public.refind_ai_rate_limits.request_count < v_limit');
  });
});
