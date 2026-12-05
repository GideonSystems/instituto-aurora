-- Cadastro completo, ficha de anamnese, prontuário em PDF e envio por WhatsApp; bios reais da equipe.

-- Cadastro: contato de emergência, endereço e CPF completo (criptografado, para o prontuário)
alter table public.enrollments add column if not exists emergency_name text;
alter table public.enrollments add column if not exists emergency_phone text;
alter table public.enrollments add column if not exists address jsonb;
alter table public.enrollments add column if not exists cpf_encrypted bytea;

-- Ficha de anamnese: respostas em JSON, criptografadas (dados de saúde)
create table if not exists public.anamneses (
  enrollment_id uuid primary key references public.enrollments (id) on delete cascade,
  data_encrypted bytea not null,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.anamneses enable row level security;
grant all on public.anamneses to service_role;

-- Prontuário estruturado (criptografado) e registro de envios
alter table public.session_records add column if not exists prontuario_encrypted bytea;
alter table public.session_records add column if not exists send_log jsonb not null default '[]'::jsonb;

-- Fila/registro de mensagens de WhatsApp
create table if not exists public.whatsapp_log (
  id uuid primary key default gen_random_uuid(),
  to_phone text not null,
  kind text not null,
  ref text,
  ok boolean not null default false,
  error text,
  created_at timestamptz not null default now()
);
alter table public.whatsapp_log enable row level security;
grant all on public.whatsapp_log to service_role;

-- Equipe: título profissional e formações/certificados
alter table public.therapists add column if not exists title text not null default '';
alter table public.therapists add column if not exists credentials jsonb not null default '[]'::jsonb;

update public.therapists set
  title = 'Psicanalista Clínica Internacional | CBO: 2515-50',
  focus = array['Depressão','Narcisismo','Neurodiversidade (autismo e TDAH)','Autoconhecimento']::text[],
  bio = $$Profissional com formação em Psicanálise Clínica Internacional, TCC aplicada ao Narcisismo, Pós em Neuropsicologia e Psicodiagnóstico, além de formação em PNL e Hipnose, com conhecimentos voltados à compreensão e ao acolhimento da depressão.

Atuação pautada na escuta qualificada, no respeito à individualidade e na compreensão das singularidades humanas.

Tenho um olhar acolhedor e respeitoso à neurodiversidade, incluindo pessoas autistas e com TDAH, reconhecendo tanto as necessidades de pessoas neurodivergentes quanto as particularidades de pessoas neurotípicas, sem julgamentos, rótulos ou preconceitos.

Acredito que cada pessoa possui uma história única e merece ser acolhida em sua essência, com respeito, empatia e ética.

Meu propósito é promover autoconhecimento, fortalecimento emocional e uma relação mais saudável consigo mesmo e com o mundo.$$
where short = 'Paula';

update public.therapists set
  title = 'Psicanalista Clínico Internacional | CBO: 2515-50',
  focus = array['Conflitos e repetições','Neurodiversidade (autismo e TDAH)','Atendimento em Libras','Trauma religioso']::text[],
  bio = $$Psicanalista com formação em Capacitação Clínica pela Escola Freudiana e extensão em Psicanálise Contemporânea, com trajetória na Filosofia e formação em Língua Brasileira de Sinais (Libras).

Acredito na potência da escuta e da fala como caminhos para elaborar conflitos, ressignificar dores emocionais, compreender angústias e reconhecer padrões que se repetem ao longo da vida.

Minha formação em Filosofia amplia meu olhar interpretativo e analítico, permitindo compreender cada indivíduo em sua complexidade, considerando sua história, subjetividade, relações e experiências existenciais, para além de sintomas isolados.

Também possuo um olhar voltado ao acolhimento e à inclusão de pessoas no espectro autista, com compromisso com a neurodiversidade e o respeito às pessoas autistas, com TDAH e neurotípicas.

Minha formação em Libras fortalece meu compromisso com a acessibilidade, a comunicação e o acolhimento de pessoas com diferentes necessidades comunicacionais.

Acredito que cada pessoa tem uma história que merece ser ouvida, compreendida e respeitada. Meu propósito é oferecer um espaço de escuta ética, humana e sem julgamentos, valorizando a singularidade de cada sujeito e seu processo de autoconhecimento.$$,
  credentials = $$[
    {"title":"Capacitação em Psicanálise · 180 h","org":"Instituto Otimiza Psi","year":"2026","file":"/certificados/david-psicanalise-otimiza-psi.pdf"},
    {"title":"Extensão: A Escuta dos Excessos · 10 h","org":"PUCRS · Escola de Ciências da Saúde e da Vida","year":"2026","file":"/certificados/david-escuta-dos-excessos-pucrs.pdf","verify":"educon.pucrs.br/validarcertificado · código 256341-832-1"},
    {"title":"Autismo: compreender, acolher e incluir · 2 h","org":"UniCV · Centro Universitário Cidade Verde","year":"2024","file":"/certificados/david-autismo-unicv.pdf"}
  ]$$::jsonb
where short = 'David';
