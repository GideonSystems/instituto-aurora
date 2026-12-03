import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Chamado logo depois do login por código. O e-mail já foi comprovado pelo código, então aqui:
 * garante o perfil, liga a conta à psicanalista (se o e-mail for o dela) e às matrículas feitas com esse e-mail.
 */
export async function POST() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  const user = data.user;
  if (!user?.email) return NextResponse.json({ error: "não autenticado" }, { status: 401 });

  const email = user.email.toLowerCase();
  const db = supabaseAdmin();

  await db.from("profiles").upsert({ id: user.id, email }, { onConflict: "id", ignoreDuplicates: true });

  // Admins vêm de uma lista só do servidor (ADMIN_EMAILS). O e-mail já foi comprovado pelo código de login.
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (admins.includes(email)) {
    await db.from("profiles").update({ role: "admin" }).eq("id", user.id);
  }

  const { data: th } = await db.from("therapists").select("id, short, profile_id").ilike("email", email).maybeSingle();
  if (th && !th.profile_id) {
    await db.from("therapists").update({ profile_id: user.id }).eq("id", th.id);
    await db.from("profiles").update({ role: "terapeuta" }).eq("id", user.id).eq("role", "cliente");
  }
  await db.from("enrollments").update({ client_id: user.id }).ilike("client_email", email).is("client_id", null);
  await db
    .from("enrollments")
    .update({ partner_id: user.id, partner_status: "ativo" })
    .ilike("partner_email", email)
    .is("partner_id", null);

  const { data: profile } = await db.from("profiles").select("name, role").eq("id", user.id).single();
  const { data: mine } = await db.from("therapists").select("short").eq("profile_id", user.id).maybeSingle();

  return NextResponse.json({
    email,
    name: profile?.name || email.split("@")[0],
    role: profile?.role ?? "cliente",
    therapistId: mine?.short ? mine.short.toLowerCase() : undefined,
  });
}
