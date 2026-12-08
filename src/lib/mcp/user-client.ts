import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * A Supabase client signed in as one person, for a caller who has no cookie.
 *
 * The assistant's tools read through Row Level Security — `employee_directory`
 * answers from `auth.uid()` — so a service-role client would see an empty
 * factory, and bypassing RLS would be wrong in any case. Instead the server
 * issues the person a real session: a one-time magic-link token generated with
 * the admin API (no email is sent) and exchanged at once for an access token.
 * Every query then runs as them, exactly as their browser would.
 *
 * Cached per instance until five minutes before the access token expires, so
 * a burst of tool calls costs one sign-in, not one per call.
 */

type UserClient = ReturnType<typeof createSupabaseClient<Database>>;

const cache = new Map<string, { client: UserClient; expiresAt: number }>();
const MARGIN_MS = 5 * 60_000;

export async function clientForProfile(profileId: string): Promise<UserClient> {
  const hit = cache.get(profileId);
  if (hit && hit.expiresAt - MARGIN_MS > Date.now()) return hit.client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase URL and anon key must be set.");

  const admin = createServiceClient();
  const { data: user, error: userError } = await admin.auth.admin.getUserById(profileId);
  const email = user?.user?.email;
  if (userError || !email) throw new Error("This account has no sign-in to act as.");

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const tokenHash = link?.properties?.hashed_token;
  if (linkError || !tokenHash) throw new Error("Could not open a session for this account.");

  const auth = createSupabaseClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: verified, error: verifyError } = await auth.auth.verifyOtp({
    type: "magiclink",
    token_hash: tokenHash,
  });
  const session = verified?.session;
  if (verifyError || !session) throw new Error("Could not open a session for this account.");

  const client = createSupabaseClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
  cache.set(profileId, {
    client,
    expiresAt: (session.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
  });
  return client;
}
