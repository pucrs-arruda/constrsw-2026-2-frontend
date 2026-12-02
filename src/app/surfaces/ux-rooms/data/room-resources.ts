/**
 * Recursos (equipamentos) da API resources do Grupo 06, como a UX-ROOMS precisa deles.
 *
 * A sala guarda só `resourceIds`. Para o usuário escolher e reconhecer um recurso, a superfície
 * lê o catálogo em `GET /api/v1/resources` pelo BFF e mostra nome, código e tipo, nunca o UUID.
 * Os tipos ficam aqui, e não importados de `ux-resources`, para a superfície não depender das
 * telas de outro grupo; o contrato de origem é `ResourceSummary` em `openapi/` do BFF.
 */

export type ResourceTypeCode =
  | 'PROJECTOR'
  | 'HEALTH_KIT'
  | 'COMPUTER'
  | 'NOTEBOOK'
  | 'CAMERA'
  | 'MICROPHONE'
  | 'DISPLAY'
  | 'CABLE'
  | 'ADAPTER';

/** Campos de `ResourceSummary` que a superfície de salas usa. */
export interface ResourceOption {
  id: string;
  code: string;
  name: string;
  type: ResourceTypeCode | string;
  active: boolean;
  tags: string[];
}

/** Sala que já tem o recurso instalado (a API rooms aceita o recurso em uma sala só). */
export interface ResourceHolder {
  id: string;
  code: string;
}

export interface ResourceCatalog {
  resources: ResourceOption[];
  /** `resourceId` → sala onde ele está. Vazio quando a lista de salas não pôde ser lida. */
  holders: ReadonlyMap<string, ResourceHolder>;
  /** `false` quando a lista de salas falhou: a tela não sabe quem está ocupado e não bloqueia nada. */
  holdersKnown: boolean;
}

const TYPE_LABELS: Readonly<Record<ResourceTypeCode, string>> = {
  PROJECTOR: 'Projetor',
  HEALTH_KIT: 'Kit de saúde',
  COMPUTER: 'Computador',
  NOTEBOOK: 'Notebook',
  CAMERA: 'Câmera',
  MICROPHONE: 'Microfone',
  DISPLAY: 'Monitor',
  CABLE: 'Cabo',
  ADAPTER: 'Adaptador',
};

/** Tipo novo vindo da API aparece cru em vez de sumir. */
export function resourceTypeLabel(type: string): string {
  return TYPE_LABELS[type as ResourceTypeCode] ?? type;
}

/** "Projetor da 405 · PROJ-01 · Projetor" */
export function resourceSummaryLabel(resource: ResourceOption): string {
  return `${resource.name} · ${resource.code} · ${resourceTypeLabel(resource.type)}`;
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Busca por nome, código, tipo (rótulo em português ou código) e etiqueta, sem acento. */
export function matchesResource(resource: ResourceOption, term: string): boolean {
  const wanted = normalize(term);
  if (!wanted) return true;
  return [
    resource.name,
    resource.code,
    resource.type,
    resourceTypeLabel(resource.type),
    ...resource.tags,
  ].some((value) => normalize(value).includes(wanted));
}

/** Ordem da lista: por tipo e depois por nome, para os projetores ficarem juntos. */
export function sortResources(resources: readonly ResourceOption[]): ResourceOption[] {
  return [...resources].sort(
    (a, b) =>
      resourceTypeLabel(a.type).localeCompare(resourceTypeLabel(b.type), 'pt-BR') ||
      a.name.localeCompare(b.name, 'pt-BR') ||
      a.code.localeCompare(b.code, 'pt-BR'),
  );
}

/** Monta o mapa recurso → sala a partir das salas lidas, ignorando a sala que está sendo editada. */
export function holdersOf(
  rooms: readonly { id: string; code: string; resourceIds: readonly string[] }[],
  exceptRoomId?: string,
): Map<string, ResourceHolder> {
  const holders = new Map<string, ResourceHolder>();
  for (const room of rooms) {
    if (room.id === exceptRoomId) continue;
    for (const resourceId of room.resourceIds) {
      holders.set(resourceId.toLowerCase(), { id: room.id, code: room.code });
    }
  }
  return holders;
}
