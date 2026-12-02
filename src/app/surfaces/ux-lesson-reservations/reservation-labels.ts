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
