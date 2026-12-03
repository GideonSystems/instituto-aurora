import { createClient } from "@supabase/supabase-js";

/**
 * Cliente com a chave SECRETA: ignora a RLS. Usar SOMENTE em rotas de servidor, depois de validar
 * quem está pedindo. Nunca importar a partir de componentes "use client".
 */
export function supabaseAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY ausente (configure no .env.local e na Vercel).");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
