-- Sai "Aliança Viva" (fica oculto, sem matrículas), entra "Fé Restaurada": abuso religioso, individual,
-- baseado no livro da equipe, Manual Antiabuso Religioso (David Santos e Paula Cardoso).
update public.programs set active = false where slug = 'alianca-viva';

insert into public.programs (slug, track_id, name, tagline, format, audience, objectives, promise, price_cents, max_installments, session_minutes, active, sort, icon, draft)
select 'fe-restaurada', t.id, 'Fé Restaurada',
  'Oito encontros para reconhecer o abuso religioso, curar as feridas e reconstruir sua fé com liberdade.',
  'individual',
  'Pessoas que viveram culpa, medo, controle ou manipulação em ambientes religiosos e querem se curar sem precisar abrir mão da própria fé.',
  array[
    'Reconhecer os sinais do abuso espiritual, sem culpa',
    'Desmontar a linguagem da culpa e do medo do castigo',
    'Cuidar do trauma religioso no corpo e nas emoções',
    'Reconstruir uma fé própria, com limites saudáveis'
  ],
  'Você sai sabendo reconhecer o abuso, com limites claros e uma fé que é sua, vivida com liberdade e não com medo.',
  180000, 12, 50, true, 3, 'sunrise', false
from public.tracks t where t.slug = 'eu-preciso-me-reconstruir'
on conflict (slug) do nothing;

insert into public.program_sessions_template (program_id, no, theme, goal, task, material)
select p.id, v.no, v.theme, v.goal, v.task, ''
from public.programs p
cross join (values
  (1, 'Nomear o que aconteceu', 'Reconhecer os sinais do abuso espiritual e tirar o peso da culpa de quem sofreu.', 'Escrever a sua história de fé: os momentos de luz e os de sombra.'),
  (2, 'A linguagem da culpa', 'Identificar frases e “mandamentos” que geravam medo, vergonha e obediência.', 'Anotar as frases que ainda ecoam em você e quem as dizia.'),
  (3, 'Autoridade e controle', 'Entender a dinâmica do líder que controla e da obediência sem questionamento.', 'Listar decisões da sua vida que foram tomadas por outras pessoas.'),
  (4, 'Dinheiro, tempo e servidão', 'Perceber como recursos, tempo e trabalho foram usados como ferramenta de poder.', 'Rever com calma o que você entregou e o que esperava receber.'),
  (5, 'O trauma no corpo', 'Reconhecer ansiedade, medo do castigo e gatilhos ligados à experiência religiosa.', 'Registrar os gatilhos da semana e o que ajudou a acalmar.'),
  (6, 'Luto e vínculos', 'Acolher as perdas de comunidade, amizades e família que a saída pode trazer.', 'Escrever uma carta, que não será enviada, para quem ou o que ficou para trás.'),
  (7, 'Deus, fé e instituição', 'Separar a sua fé das práticas abusivas que viveu.', 'Escrever, com as suas palavras, no que você ainda acredita.'),
  (8, 'Reconstrução e limites', 'Montar um plano de reconstrução com limites saudáveis e rede de apoio.', 'Seguir o seu plano de reconstrução de 14 dias.')
) as v(no, theme, goal, task)
where p.slug = 'fe-restaurada'
on conflict (program_id, no) do nothing;
