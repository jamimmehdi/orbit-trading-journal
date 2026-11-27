import { createClient } from '@supabase/supabase-js';

// Fill these in a .env file (see .env.example). The anon key is safe to publish ONLY because
// row-level security is on (supabase/schema.sql). Never put the service_role key in the app.
const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
// accept the base URL or the /rest/v1/ address copied from the dashboard
const url = rawUrl ? rawUrl.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '') : undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase = url && key ? createClient(url, key) : null;
export const isCloud = supabase !== null;
