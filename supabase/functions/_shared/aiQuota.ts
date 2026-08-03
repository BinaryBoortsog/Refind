import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';

export type ReFindAiEndpoint = 'analyze' | 'suggest-collections';

/**
 * Consume one durable, per-user quota slot. This intentionally fails closed:
 * a missing migration/service key must never fall through to OpenRouter.
 */
export async function consumeReFindAiQuota(
  supabaseUrl: string,
  userId: string,
  endpoint: ReFindAiEndpoint,
): Promise<boolean> {
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceRoleKey) throw new Error('AI quota service is not configured');
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: {persistSession: false, autoRefreshToken: false},
  });
  const {data, error} = await admin.rpc('consume_refind_ai_quota', {
    p_user_id: userId,
    p_endpoint: endpoint,
  });
  if (error) throw new Error(`AI quota check failed: ${error.message}`);
  return data === true;
}
