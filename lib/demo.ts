import { addDays, dateKey, newMeetUrl } from "./agenda";
import type { Appointment, DB } from "./types";

/** Dados de demonstração para ver a plataforma funcionando (somente no navegador). */
export function demoData(db: DB, now: Date): DB {
  const at = (days: number, hour: number) => {
    let d = addDays(now, days);
    const step = days >= 0 ? 1 : -1;
    while (d.getDay() === 0 || d.getDay() === 6 || db.holidays.includes(dateKey(d))) d = addDays(d, step);
    return `${dateKey(d)}T${String(hour).padStart(2, "0")}:00`;
  };
  const iso = now.toISOString();
  const apt = (id: string, no: number, start: string, status: Appointment["status"], enr: string, th: string): Appointment => ({
    id,
    enrollmentId: enr,
    therapistId: th,
    sessionNo: no,
    start,
    status,
    meetUrl: newMeetUrl(),
    needsApproval: false,
    createdAt: iso,
  });

  const prog = db.programs[0];
  const prog2 = db.programs[2];

  return {
    ...db,
    seeded: true,
    enrollments: [
      {
        id: "enr-demo-marina",
        programId: prog.id,
        therapistId: "t-paula",
        clientName: "Marina Souza",
        clientEmail: "marina@exemplo.com",
        phone: "(11) 98888-1234",
        cpfMasked: "***.***.***-09",
        status: "ativa",
        creditsTotal: 8,
        creditAdjust: 0,
        priceCents: prog.priceCents,
        paymentId: "pay-demo-marina",
        consentVersion: db.settings.consentVersion,
        consentAt: iso,
        createdAt: iso,
      },
      {
        id: "enr-demo-casal",
        programId: prog2.id,
        therapistId: "t-david",
        clientName: "Carlos Almeida",
        clientEmail: "carlos@exemplo.com",
        phone: "(21) 97777-4321",
        cpfMasked: "***.***.***-55",
        partner: { name: "Ana Almeida", email: "ana@exemplo.com", status: "convidado" },
        status: "aguardando_pagamento",
        creditsTotal: 8,
        creditAdjust: 0,
        priceCents: prog2.priceCents,
        paymentId: "pay-demo-casal",
        consentVersion: db.settings.consentVersion,
        consentAt: iso,
        createdAt: iso,
      },
    ],
    payments: [
      {
        id: "pay-demo-marina",
        enrollmentId: "enr-demo-marina",
        gateway: "sandbox",
        method: "pix",
        amountCents: Math.round(prog.priceCents / (1 - 0.0099)),
        feeCents: Math.round(prog.priceCents / (1 - 0.0099)) - prog.priceCents,
        installments: 1,
        status: "aprovado",
        externalId: "SBX-DEMO0001",
        createdAt: iso,
      },
      {
        id: "pay-demo-casal",
        enrollmentId: "enr-demo-casal",
        gateway: "sandbox",
        method: "pix_direto",
        amountCents: prog2.priceCents,
        feeCents: 0,
        installments: 1,
        status: "aguardando_confirmacao",
        externalId: "SBX-DEMO0002",
        createdAt: iso,
      },
    ],
    approvals: [
      {
        id: "apr-demo-pix",
        kind: "pix_direto",
        refId: "pay-demo-casal",
        enrollmentId: "enr-demo-casal",
        createdAt: iso,
        status: "pendente",
      },
    ],
    appointments: [
      apt("apt-d1", 1, at(-14, 11), "realizado", "enr-demo-marina", "t-paula"),
      apt("apt-d2", 2, at(-7, 15), "realizado", "enr-demo-marina", "t-paula"),
      apt("apt-d3", 3, at(2, 14), "confirmado", "enr-demo-marina", "t-paula"),
    ],
    checkins: [
      {
        id: "chk-demo1",
        enrollmentId: "enr-demo-marina",
        authorEmail: "marina@exemplo.com",
        sessionNo: 2,
        mood: 3,
        text: "Semana corrida. Percebi que meu peito aperta antes das reuniões, mas consegui fazer as pausas de respiração duas vezes.",
        taskAnswer: "Diário do corpo: aperto no peito, ombros tensos, mandíbula travada. Melhor à noite.",
        risk: false,
        createdAt: iso,
      },
    ],
    notes: [
      {
        id: "note-demo1",
        enrollmentId: "enr-demo-marina",
        sessionNo: 2,
        text: "Boa adesão às tarefas. Associa a ansiedade a cobrança no trabalho e à figura do pai. Aprofundar no encontro 4.",
        createdAt: iso,
      },
    ],
    outbox: [
      {
        id: "mail-demo1",
        to: "marina@exemplo.com",
        subject: "Bem-vinda ao Respirar de Novo",
        body: "Seu pagamento foi confirmado e seus 8 encontros já estão liberados.",
        createdAt: iso,
      },
    ],
    audit: [],
    session: null,
  };
}
