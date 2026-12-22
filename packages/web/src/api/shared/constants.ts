export const STATUSES = ["em_espera", "em_tratamento", "em_negociacao", "adjudicado", "nao_adjudicado"] as const;
export type ClientStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<ClientStatus, string> = {
  em_espera: "Em espera",
  em_tratamento: "Em tratamento",
  em_negociacao: "Em Negociação",
  adjudicado: "Adjudicado",
  nao_adjudicado: "Não Adjudicado",
};

export const SERVICES = ["eletricidade", "gas", "solar"] as const;
export type Service = (typeof SERVICES)[number];
export const SERVICE_LABEL: Record<Service, string> = {
  eletricidade: "Eletricidade",
  gas: "Gás",
  solar: "Solar",
};

export const ROLES = ["admin", "comercial", "call_center"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = { admin: "Administrador", comercial: "Comercial", call_center: "Call Center" };

export const PAGE_SIZE = 20;

export const CLIENT_CONTACT_TITLE = "Contacto com cliente";
