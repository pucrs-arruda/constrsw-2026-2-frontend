import {
  holdersOf,
  matchesResource,
  resourceTypeLabel,
  sortResources,
  type ResourceOption,
} from './room-resources';

const resource = (over: Partial<ResourceOption>): ResourceOption => ({
  id: 'id',
  code: 'PROJ-01',
  name: 'Projetor',
  type: 'PROJECTOR',
  active: true,
  tags: [],
  ...over,
});

describe('room-resources', () => {
  it('traduz o tipo e mantém tipo desconhecido como veio', () => {
    expect(resourceTypeLabel('DISPLAY')).toBe('Monitor');
    expect(resourceTypeLabel('HOLOGRAM')).toBe('HOLOGRAM');
  });

  it('busca por nome, código, tipo em português e etiqueta, sem acento', () => {
    const camera = resource({
      name: 'Câmera da sala',
      code: 'CAM-02',
      type: 'CAMERA',
      tags: ['av'],
    });
    expect(matchesResource(camera, 'camera')).toBe(true);
    expect(matchesResource(camera, 'cam-02')).toBe(true);
    expect(matchesResource(camera, 'câm')).toBe(true);
    expect(matchesResource(camera, 'av')).toBe(true);
    expect(matchesResource(camera, 'projetor')).toBe(false);
    expect(matchesResource(camera, '  ')).toBe(true);
  });

  it('ordena por tipo e depois por nome', () => {
    const sorted = sortResources([
      resource({ id: '1', name: 'Projetor B', type: 'PROJECTOR' }),
      resource({ id: '2', name: 'Cabo HDMI', type: 'CABLE' }),
      resource({ id: '3', name: 'Projetor A', type: 'PROJECTOR' }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['2', '3', '1']);
  });

  it('mapeia cada recurso para a sala que o tem, ignorando a sala em edição', () => {
    const holders = holdersOf(
      [
        { id: 'sala-1', code: '32/405', resourceIds: ['AAA'] },
        { id: 'sala-2', code: '32/406', resourceIds: ['bbb'] },
      ],
      'sala-2',
    );
    expect(holders.get('aaa')).toEqual({ id: 'sala-1', code: '32/405' });
    expect(holders.has('bbb')).toBe(false);
  });
});
