// Traz para o sistema novo os clientes da base antiga (planilha já convertida em JSON).
// - cria a conta (sem enviar nenhum e-mail);
// - cria uma matrícula "Atendimento anterior" com as consultas que já existiam (passadas = realizado, futuras = confirmado);
// - guarda os pareceres antigos criptografados, ligados ao encontro certo.
// Uso (em /opt/aurora):  node scripts/migrar-clientes-antigos.mjs arquivo.json            -> ensaio, nada é gravado
//                         node scripts/migrar-clientes-antigos.mjs arquivo.json --aplicar  -> grava
import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import nextEnv from "@next/env";
nextEnv.loadEnvConfig(process.cwd());

const file = process.argv[2];
const apply = process.argv.includes("--aplicar");
if (!file) { console.error("Uso: node scripts/migrar-clientes-antigos.mjs arquivo.json [--aplicar]"); process.exit(1); }
const key = process.env.NOTES_ENCRYPTION_KEY;
if (!key || key.length < 64) { console.error("NOTES_ENCRYPTION_KEY ausente"); process.exit(1); }
const enc = (text) => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(key.slice(0, 64), "hex"), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return "\\x" + Buffer.concat([iv, c.getAuthTag(), body]).toString("hex");
};
const fmtPhone = (raw) => {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d;
};

const clientes = JSON.parse(readFileSync(file, "utf8"));
const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query("begin");
try {
  // programa interno (não aparece no site) para guardar o atendimento anterior
  let prog = (await c.query("select id from public.programs where slug = 'atendimento-anterior'")).rows[0]?.id;
  if (!prog) {
    const trilha = (await c.query("select id from public.tracks order by sort limit 1")).rows[0].id;
    prog = (await c.query(
      `insert into public.programs (slug, track_id, name, tagline, format, price_cents, active, sort, icon, draft)
       values ('atendimento-anterior', $1, 'Atendimento anterior', 'Clientes que já eram atendidos antes da nova plataforma.', 'individual', 0, false, 999, 'sprout', false) returning id`, [trilha])).rows[0].id;
    for (let n = 1; n <= 4; n++) await c.query("insert into public.program_sessions_template (program_id, no, theme, goal, task, material) values ($1,$2,$3,'','','')", [prog, n, `Consulta ${n}`]);
    console.log("programa interno criado: Atendimento anterior (oculto no site)");
  }
  const consent = (await c.query("select value from public.settings where key = 'consentVersion'")).rows[0]?.value ?? "2026-12-v1";
  const consentVersion = typeof consent === "string" ? consent : "2026-12-v1";
  const psis = (await c.query("select id, name from public.therapists")).rows;
  const resumo = [];

  for (const cl of clientes) {
    const psi = psis.find((p) => p.name.includes(cl.psi));
    if (!psi) throw new Error(`Psicanalista não encontrada: ${cl.psi}`);
    let uid = (await c.query("select id from auth.users where lower(email) = $1", [cl.email])).rows[0]?.id;
    let novo = false;
    if (!uid) {
      uid = randomUUID(); novo = true;
      await c.query("insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)", [uid, cl.email, JSON.stringify({ name: cl.nome })]);
    }
    await c.query("update public.profiles set name = $2, phone = $3 where id = $1 and (name = '' or phone is null)", [uid, cl.nome, fmtPhone(cl.fone)]);

    const ag = cl.agendamentos;
    let linha = `${cl.nome}: conta ${novo ? "criada" : "já existia"}`;
    if (ag.length) {
      let en = (await c.query("select id from public.enrollments where client_id = $1 and program_id = $2", [uid, prog])).rows[0]?.id;
      if (!en) {
        const futuros = ag.some((a) => new Date(a.inicio.replace(" ", "T") + "Z") > new Date(Date.now() - 3 * 3600_000));
        en = (await c.query(
          `insert into public.enrollments (program_id, therapist_id, client_id, client_name, client_email, phone, status, credits_total, price_cents, consent_version)
           values ($1,$2,$3,$4,$5,$6,$7,$8,0,$9) returning id`,
          [prog, psi.id, uid, cl.nome, cl.email, fmtPhone(cl.fone), futuros ? "ativa" : "concluida", ag.length, "migracao-" + consentVersion])).rows[0].id;
        const apIds = [];
        for (let i = 0; i < ag.length; i++) {
          const passado = (await c.query("select ($1::timestamp < (now() at time zone 'America/Sao_Paulo')) as p", [ag[i].inicio])).rows[0].p;
          apIds.push((await c.query(
            `insert into public.appointments (enrollment_id, therapist_id, session_no, starts_at, status, meet_url)
             values ($1,$2,$3,$4,$5,$6) returning id`, [en, psi.id, i + 1, ag[i].inicio, passado ? "realizado" : "confirmado", ag[i].meet])).rows[0].id);
        }
        let regs = 0;
        for (const r of cl.registros) {
          if (r.agendamento == null) { linha += ` · ATENÇÃO: parecer ${r.idSessao} sem encontro correspondente (não gravado)`; continue; }
          await c.query(
            `insert into public.session_records (appointment_id, enrollment_id, session_no, source, consent, transcript_encrypted, summary_therapist_encrypted, summary_client, client_released, ai_generated)
             values ($1,$2,$3,'migrado',false,$4,$5,$6,false,false)`,
            [apIds[r.agendamento], en, r.agendamento + 1, r.bruto ? enc(r.bruto) : null, r.parecer ? enc(r.parecer) : null, r.resumo || null]);
          regs++;
        }
        linha += ` · matrícula com ${ag.length} encontro(s)${regs ? `, ${regs} parecer(es) guardado(s) criptografados` : ""}`;
      } else linha += " · matrícula já existia (nada a fazer)";
    } else linha += " · sem consultas anteriores (só a conta)";
    resumo.push(linha);
  }
  resumo.forEach((l) => console.log(" -", l));
  if (apply) { await c.query("commit"); console.log("\nGRAVADO."); }
  else { await c.query("rollback"); console.log("\nENSAIO: nada foi gravado (use --aplicar para gravar)."); }
} catch (e) {
  await c.query("rollback");
  console.error("Falhou, nada foi gravado:", e.message);
  process.exitCode = 1;
}
await c.end();
