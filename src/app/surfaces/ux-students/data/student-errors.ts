import { HttpErrorResponse } from '@angular/common/http';
import {
  BFF_BANNER_MESSAGES,
  BffRequestError,
  type AlertBannerKind,
} from '../../../shared/http';

/**
 * O serviço students devolve erros no envelope do projeto (`error_code` / `error_description`),
 * e a BFF repassa esse corpo nos verbos de proxy. O mapeador compartilhado só lê problem+json
 * (`detail` / `title`), então esta superfície traduz o envelope do próprio domínio aqui, sem
 * mexer no kit compartilhado.
 */
export interface StudentErrorView {
  /** `null` quando a sessão expirou: o chamador limpa a sessão e volta ao login. */
  bannerKind: AlertBannerKind | null;
  message: string;
  status: number;
}

/** Recusas por status, em pt-BR institucional, quando o corpo não traz descrição. */
const STATUS_MESSAGES: Readonly<Record<number, string>> = {
  400: 'Dados inválidos. Revise os campos e tente novamente.',
  403: 'Seu perfil não tem permissão para esta operação.',
  404: 'Registro não encontrado ou já excluído.',
  409: 'Já existe um aluno com a matrícula informada.',
  415: 'Não foi possível concluir a operação. Tente novamente.',
};

function bodyOf(http: HttpErrorResponse): unknown {
  const raw = http.error;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  return raw;
}

/** `error_description` do envelope students, ou `detail` de um problem+json. */
export function domainErrorDescription(http: HttpErrorResponse): string | null {
  const body = bodyOf(http);
  if (!body || typeof body !== 'object') {
    return null;
  }
  const record = body as Record<string, unknown>;
  for (const key of ['error_description', 'detail']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return null;
}

/**
 * Converte qualquer falha de chamada da BFF em banner da superfície.
 * 503/502/504/rede → banner de composição com a cópia travada; nada de montar dado parcial.
 */
export function studentErrorView(err: unknown): StudentErrorView {
  if (!(err instanceof BffRequestError)) {
    return {
      bannerKind: 'composition',
      message: BFF_BANNER_MESSAGES.composition,
      status: 0,
    };
  }

  const { mapped, http } = err;
  if (mapped.kind === 'unauthorized' || mapped.status === 401) {
    return { bannerKind: null, message: mapped.message, status: 401 };
  }
  if (mapped.bannerKind === 'composition' || mapped.bannerKind === 'identity') {
    return {
      bannerKind: mapped.bannerKind,
      message: mapped.message,
      status: mapped.status,
    };
  }

  // 403 e 409 têm cópia institucional fixa: a descrição do domínio pode citar ids internos.
  const fixed = mapped.status === 403 || mapped.status === 409;
  const description = fixed ? null : domainErrorDescription(http);
  return {
    bannerKind: 'refusal',
    message:
      description ?? STATUS_MESSAGES[mapped.status] ?? BFF_BANNER_MESSAGES.refusal,
    status: mapped.status,
  };
}
