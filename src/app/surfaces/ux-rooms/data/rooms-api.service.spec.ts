import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthSession } from '../../../shell/auth-session';
import { environment } from '../../../../environments/environment';
import { RoomsApiService } from './rooms-api.service';
import type { AccessibilityFeature, RoomUpdate, RoomView } from './rooms.models';

const url = `${environment.bffBaseUrl.replace(/\/$/, '')}/v1/rooms`;
const roomUrl = `${url}/sala-1`;
const featuresUrl = `${roomUrl}/accessibility-features`;
const featureUrl = `${featuresUrl}/recurso-1`;
const roomBody: RoomUpdate = {
  code: 'LAB1',
  name: 'Laboratório 1',
  building: 'A',
  capacity: null,
  active: true,
  resourceIds: [],
};
const room: RoomView = { ...roomBody, id: 'sala-1', enabled: true, classes: [] };
const feature: AccessibilityFeature = {
  id: 'recurso-1',
  roomId: room.id,
  code: 'RAMPA',
  present: false,
  description: null,
  enabled: true,
};

function notFound(request: TestRequest): void {
  request.flush(null, { status: 404, statusText: 'Not Found' });
}

describe('RoomsApiService', () => {
  let api: RoomsApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    api = TestBed.inject(RoomsApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('usa X-Total-Count e envia os parâmetros de paginação', async () => {
    const result = firstValueFrom(api.list({ page: 0, size: 1 }));
    http.expectOne({ method: 'GET', url: `${url}?page=0&size=1` }).flush([room], {
      headers: { 'X-Total-Count': '11' },
    });
    await expect(result).resolves.toEqual({ items: [room], total: 11 });
  });

  it('usa o tamanho da lista sem X-Total-Count', async () => {
    const result = firstValueFrom(api.list({}));
    http.expectOne({ method: 'GET', url }).flush([room]);
    await expect(result).resolves.toEqual({ items: [room], total: 1 });
  });

  it('converte 404 de lista em página vazia', async () => {
    const result = firstValueFrom(api.list({}));
    notFound(http.expectOne({ method: 'GET', url }));
    await expect(result).resolves.toEqual({ items: [], total: 0 });
  });

  it('converte 404 de sala em ApiError', async () => {
    const result = firstValueFrom(api.get(room.id));
    notFound(http.expectOne({ method: 'GET', url: roomUrl }));
    await expect(result).rejects.toMatchObject({ kind: 'not-found', status: 404 });
  });

  it('envia só os campos definidos no POST de sala', async () => {
    const body = { code: room.code, name: room.name, building: room.building, active: false };
    const result = firstValueFrom(api.create({ ...body, capacity: undefined }));
    const req = http.expectOne({ method: 'POST', url });
    expect(req.request.body).toStrictEqual(body);
    req.flush(room);
    await expect(result).resolves.toEqual(room);
  });

  it('envia o PUT completo, inclusive capacity nula', async () => {
    const result = firstValueFrom(api.update(room.id, roomBody));
    const req = http.expectOne({ method: 'PUT', url: roomUrl });
    expect(req.request.body).toEqual(roomBody);
    req.flush(room);
    await expect(result).resolves.toEqual(room);
  });

  it('envia somente o objeto fornecido no PATCH e recusa corpo vazio', async () => {
    expect(() => api.patch(room.id, {})).toThrow('ao menos um campo');
    expect(() => api.patch(room.id, { capacity: undefined })).toThrow('ao menos um campo');
    const body = { capacity: null, active: false };
    const result = firstValueFrom(api.patch(room.id, body));
    const req = http.expectOne({ method: 'PATCH', url: roomUrl });
    expect(req.request.body).toBe(body);
    req.flush(room);
    await expect(result).resolves.toEqual(room);
  });

  it('em 404 de lista de características retorna vazio se a sala existe', async () => {
    const result = firstValueFrom(api.listFeatures(room.id));
    notFound(http.expectOne({ method: 'GET', url: featuresUrl }));
    http.expectOne({ method: 'GET', url: roomUrl }).flush(room);
    await expect(result).resolves.toEqual({ items: [], total: 0 });
  });

  it('em 404 de lista de características propaga not-found se a sala não existe', async () => {
    const result = firstValueFrom(api.listFeatures(room.id));
    notFound(http.expectOne({ method: 'GET', url: featuresUrl }));
    notFound(http.expectOne({ method: 'GET', url: roomUrl }));
    await expect(result).rejects.toMatchObject({ kind: 'not-found', status: 404 });
  });

  it('preserva falha de composição ao confirmar se a sala existe', async () => {
    const result = firstValueFrom(api.listFeatures(room.id));
    notFound(http.expectOne({ method: 'GET', url: featuresUrl }));
    http.expectOne({ method: 'GET', url: roomUrl }).flush(
      { code: 'BFF-DEPENDENCY' },
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'application/problem+json' },
      },
    );
    await expect(result).rejects.toMatchObject({ kind: 'composition-unavailable', status: 503 });
  });

  it('codifica os filtros da lista de características e lê a paginação', async () => {
    const result = firstValueFrom(
      api.listFeatures(room.id, {
        filters: [{ field: 'description', op: 'like', value: 'rampa' }],
      }),
    );
    http
      .expectOne({
        method: 'GET',
        url: `${featuresUrl}?description=%7Blike%7D%25rampa%25`,
      })
      .flush([feature], { headers: { 'X-Total-Count': '2' } });
    await expect(result).resolves.toEqual({ items: [feature], total: 2 });
  });

  it('usa as rotas e os corpos de leitura e escrita de características', async () => {
    expect(() => api.patchFeature(room.id, feature.id, {})).toThrow('ao menos um campo');
    const update = { code: feature.code, description: null, present: false };
    const patch = { present: false };
    const cases = [
      { result: api.getFeature(room.id, feature.id), method: 'GET', url: featureUrl, body: null },
      {
        result: api.createFeature(room.id, { code: feature.code, present: undefined }),
        method: 'POST',
        url: featuresUrl,
        body: { code: feature.code },
      },
      {
        result: api.updateFeature(room.id, feature.id, update),
        method: 'PUT',
        url: featureUrl,
        body: update,
      },
      {
        result: api.patchFeature(room.id, feature.id, patch),
        method: 'PATCH',
        url: featureUrl,
        body: patch,
      },
    ];
    for (const { result, method, url, body } of cases) {
      const pending = firstValueFrom(result);
      const req = http.expectOne({ method, url });
      expect(req.request.body).toStrictEqual(body);
      req.flush(feature);
      await expect(pending).resolves.toEqual(feature);
    }
  });

  it('converte ambos os DELETE 204 em void', async () => {
    for (const [target, request] of [
      [roomUrl, api.remove(room.id)],
      [featureUrl, api.removeFeature(room.id, feature.id)],
    ] as const) {
      const result = firstValueFrom(request);
      http
        .expectOne({ method: 'DELETE', url: target })
        .flush(null, { status: 204, statusText: 'No Content' });
      await expect(result).resolves.toBeUndefined();
    }
  });
});

describe('RoomsApiService — sessão expirada (401)', () => {
  const refresh = vi.fn();
  const clear = vi.fn();
  const navigateByUrl = vi.fn();
  let api: RoomsApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthSession, useValue: { refresh, clear } },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
    api = TestBed.inject(RoomsApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('renova a sessão e repete a chamada que recebeu 401', async () => {
    refresh.mockReturnValue(of(undefined));
    const result = firstValueFrom(api.get(room.id));
    http.expectOne({ method: 'GET', url: roomUrl }).flush(null, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    http.expectOne({ method: 'GET', url: roomUrl }).flush(room);
    await expect(result).resolves.toEqual(room);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('renova também nas listas (HttpClient direto)', async () => {
    refresh.mockReturnValue(of(undefined));
    const result = firstValueFrom(api.list({}));
    http.expectOne({ method: 'GET', url }).flush(null, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    http.expectOne({ method: 'GET', url }).flush([room], { headers: { 'X-Total-Count': '1' } });
    await expect(result).resolves.toEqual({ items: [room], total: 1 });
  });

  it('volta ao login quando a renovação falha', async () => {
    refresh.mockReturnValue(throwError(() => new Error('refresh recusado')));
    const result = firstValueFrom(api.remove(room.id));
    http.expectOne({ method: 'DELETE', url: roomUrl }).flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(result).rejects.toMatchObject({ kind: 'unauthorized', status: 401 });
    expect(clear).toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('volta ao login se o 401 persiste depois de renovar e não repete de novo', async () => {
    refresh.mockReturnValue(of(undefined));
    const result = firstValueFrom(api.get(room.id));
    http.expectOne({ method: 'GET', url: roomUrl }).flush(null, { status: 401, statusText: 'Unauthorized' });
    await Promise.resolve();
    http.expectOne({ method: 'GET', url: roomUrl }).flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(result).rejects.toMatchObject({ kind: 'unauthorized' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('não tenta renovar erros que não são 401', async () => {
    const result = firstValueFrom(api.get(room.id));
    http.expectOne({ method: 'GET', url: roomUrl }).flush(null, { status: 403, statusText: 'Forbidden' });
    await expect(result).rejects.toMatchObject({ kind: 'forbidden' });
    expect(refresh).not.toHaveBeenCalled();
  });

  it('monta o catálogo de recursos com a sala que já tem cada um', async () => {
    const resourcesUrl = `${environment.bffBaseUrl.replace(/\/$/, '')}/v1/resources`;
    const projector = { id: 'PROJ-ID', code: 'PROJ-01', name: 'Projetor', type: 'PROJECTOR', active: true, tags: [] };
    const result = firstValueFrom(api.resourceCatalog('sala-1'));
    http.expectOne({ method: 'GET', url: resourcesUrl }).flush([projector]);
    http.expectOne({ method: 'GET', url: `${url}?page=0&size=100` }).flush(
      [
        { ...room, resourceIds: ['outro-id'] },
        { ...room, id: 'sala-2', code: 'LAB2', resourceIds: ['proj-id'] },
      ],
      { headers: { 'X-Total-Count': '2' } },
    );
    const catalog = await result;
    expect(catalog.resources).toEqual([projector]);
    expect(catalog.holdersKnown).toBe(true);
    expect(catalog.holders.get('proj-id')).toEqual({ id: 'sala-2', code: 'LAB2' });
    expect(catalog.holders.has('outro-id')).toBe(false);
  });

  it('entrega o catálogo sem ocupação quando a lista de salas falha', async () => {
    const resourcesUrl = `${environment.bffBaseUrl.replace(/\/$/, '')}/v1/resources`;
    const result = firstValueFrom(api.resourceCatalog());
    http.expectOne({ method: 'GET', url: resourcesUrl }).flush([]);
    http.expectOne({ method: 'GET', url: `${url}?page=0&size=100` }).flush(
      { code: 'BFF-DEPENDENCY' },
      { status: 503, statusText: 'Service Unavailable' },
    );
    const catalog = await result;
    expect(catalog.holdersKnown).toBe(false);
    expect(catalog.holders.size).toBe(0);
  });
});
