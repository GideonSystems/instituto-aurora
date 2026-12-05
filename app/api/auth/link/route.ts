import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/session";
import { db as getDb } from "@/lib/server/db";
import { emailVerified } from "@/lib/server/auth";

/**
 * Chamado logo depois do login. Garante o perfil e, se o e-mail já foi comprovado (código ou link da equipe),
 * liga a conta à psicanalista (se o e-mail for o dela) e às matrículas feitas com esse e-mail.
 * Conta criada só com senha na compra ainda não comprovou o e-mail: fica só com a própria matrícula.
 */
export async function POST() {
  const cu = await currentUser();
  const user = cu ? { id: cu.uid, email: cu.email } : null;
  if (!user) return NextResponse.json({ error: "não autenticado" }, { status: 401 });

  const email = user.email.toLowerCase();
  const db = getDb();

  await db.from("profiles").upsert({ id: user.id, email }, { onConflict: "id", ignoreDuplicates: true });

  const verified = await emailVerified(user.id);
  // Admins vêm de uma lista só do servidor (ADMIN_EMAILS), e só com o e-mail comprovado.
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (verified && admins.includes(email)) {
    await db.from("profiles").update({ role: "admin" }).eq("id", user.id);
  }

  if (verified) await linkByEmail(db, user.id, email);

  const { data: profile } = await db.from("profiles").select("name, role").eq("id", user.id).single();
  const { data: mine } = await db.from("therapists").select("short").eq("profile_id", user.id).maybeSingle();

  return NextResponse.json({
    email,
    name: profile?.name || email.split("@")[0],
    role: profile?.role ?? "cliente",
    therapistId: mine?.short ? mine.short.toLowerCase() : undefined,
  });
}

async function linkByEmail(db: ReturnType<typeof getDb>, uid: string, email: string) {
  const { data: th } = await db.from("therapists").select("id, short, profile_id").ilike("email", email).maybeSingle();
  if (th && !th.profile_id) {
    await db.from("therapists").update({ profile_id: uid }).eq("id", th.id);
    await db.from("profiles").update({ role: "terapeuta" }).eq("id", uid).eq("role", "cliente");
  }
  await db.from("enrollments").update({ client_id: uid }).ilike("client_email", email).is("client_id", null);
  await db
    .from("enrollments")
    .update({ partner_id: uid, partner_status: "ativo" })
    .ilike("partner_email", email)
    .is("partner_id", null);
}
