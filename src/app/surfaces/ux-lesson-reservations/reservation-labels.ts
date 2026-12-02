import { BffRequestError, type AlertBannerKind } from '../../shared/http';
import type { IdentityMe } from '../../shell/identity-api';
import type { ResourceView } from '../ux-resources/resources-api';
import type { Reservation } from './reservations-api';

/** Rótulo pt-BR da situação (frame 21 sem "Confirmada": o contrato só tem ACTIVE/CANCELLED). */
export function statusLabel(status: string): string {
  return status === 'CANCELLED' ? 'Cancelada' : 'Ativa';
}

/** Mapa id → "CÓDIGO · Nome" do catálogo da BFF de resources; vazio se o catálogo falhou. */
export function resourceNames(
  resources: readonly ResourceView[] | null,
): ReadonlyMap<string, string> {
  return new Map((resources ?? []).map((r) => [r.id, `${r.code} · ${r.name}`]));
}

/** Nome do recurso, ou o id quando o catálogo não tem (ou não carregou). */
export function resourceLabel(id: string, names: ReadonlyMap<string, string>): string {
  return names.get(id) ?? id;
}

export function resourcesLabel(ids: readonly string[], names: ReadonlyMap<string, string>): string {
  return ids.map((id) => resourceLabel(id, names)).join(', ');
}

/**
 * Só o professor dono escreve (RN-02), mesma regra do `lessonPermissions` do grupo 02.
 * O backend continua decidindo: um 403 vira banner.
 */
export function canWrite(identity: IdentityMe | null, reservation: Reservation): boolean {
  return (
    !!identity?.papeis?.includes('professor') &&
    !!identity.professorId &&
    identity.professorId === reservation.professorId
  );
}

/** Papéis que o backend deixa ler reservas (`SecurityConfig`); `student` recebe 403 (NFR-LGPD-3). */
export const RESERVATION_READERS = ['administrator', 'coordinator', 'professor'] as const;

/**
 * Pode ver o estado das reservas? Sem identidade (falha do `/identidade/me`) deixamos o backend decidir.
 * Aprovado pelo Lucas em 02/12: para quem não lê, a tela nem chama `/reservations` nem mostra erro.
 */
export function canReadReservations(identity: IdentityMe | null): boolean {
  if (!identity) {
    return true;
  }
  return RESERVATION_READERS.some((role) => identity.papeis?.includes(role));
}

export interface ReservationUiError {
  kind: AlertBannerKind;
  message: string;
  /** 401: a tela limpa a sessão e vai para o login. */
  unauthorized: boolean;
  status: number;
}

export const GONE_MESSAGE = 'A reserva não existe mais.';

/** Erro da BFF → banner do kit. 404 tem texto próprio; o resto usa o `detail` do problem+json. */
export function reservationError(error: unknown): ReservationUiError {
  if (error instanceof BffRequestError) {
    const { mapped } = error;
    const unauthorized = mapped.kind === 'unauthorized' || mapped.status === 401;
    if (mapped.status === 404) {
      return { kind: 'refusal', message: GONE_MESSAGE, unauthorized: false, status: 404 };
    }
    return {
      kind: mapped.bannerKind ?? 'refusal',
      message: mapped.message,
      unauthorized,
      status: mapped.status,
    };
  }
  return { kind: 'composition', message: '', unauthorized: false, status: 0 };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export const NOT_YOUR_LESSON = 'Você não pode reservar para esta aula.';
export const PROFESSOR_INACTIVE = 'Seu cadastro de professor está inativo. Procure a coordenação.';

/** `title` das recusas do POST (`ReservationRules`) → texto da tela. */
const CREATE_REFUSALS: Record<string, (names: string) => string> = {
  'Resource ocupado': (names) =>
    `Recurso já reservado nesta data e faixa${names ? `: ${names}` : ''}.`,
  'Resource inativo': (names) => `Recurso indisponível${names ? `: ${names}` : ''}. Escolha outro.`,
  'Resource não encontrado': (names) =>
    `Recurso indisponível${names ? `: ${names}` : ''}. Escolha outro.`,
  'Professor fora da Lesson': () => NOT_YOUR_LESSON,
  'Lesson incoerente': () => NOT_YOUR_LESSON,
  'Lesson não encontrada': () => NOT_YOUR_LESSON,
  'Professor inativo': () => PROFESSOR_INACTIVE,
  'Professor não cadastrado': () => PROFESSOR_INACTIVE,
};

/**
 * Recusa do POST (Story 3.2) → banner em pt-BR. O `detail` do backend é técnico (UUIDs, "RN-06");
 * o `title` é estável. Os recursos citados no `detail` viram nomes, e só os que foram enviados contam.
 */
export function createRefusal(
  error: unknown,
  sent: readonly string[],
  names: ReadonlyMap<string, string>,
): ReservationUiError {
  const base = reservationError(error);
  if (!(error instanceof BffRequestError)) {
    return base;
  }
  const body = error.http.error as { title?: unknown; detail?: unknown } | null;
  const text = body && typeof body.title === 'string' ? CREATE_REFUSALS[body.title] : undefined;
  if (!text) {
    // Sem `title` conhecido (403, 422…): a mensagem do BffClient; 404 não é "a reserva sumiu" aqui.
    return base.status === 404 ? { ...base, message: error.mapped.message } : base;
  }
  const detail = typeof body?.detail === 'string' ? body.detail : '';
  const cited = (detail.match(UUID) ?? [])
    .map((id) => id.toLowerCase())
    .filter((id, i, all) => sent.includes(id) && all.indexOf(id) === i);
  return { ...base, kind: 'refusal', message: text(resourcesLabel(cited, names)) };
}
