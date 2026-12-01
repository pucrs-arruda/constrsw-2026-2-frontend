import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { EMPTY, of, throwError } from 'rxjs';
import { RoomsApiService } from '../data/rooms-api.service';
import { Room } from '../data/rooms.models';
import type { ResourceCatalog, ResourceOption } from '../data/room-resources';
import { RoomFormDialog } from './room-form.dialog';

const room: Room = {
  id: '1', code: 'A-101', name: 'Sala de aula', building: 'Prédio A',
  capacity: 30, active: true, enabled: true, resourceIds: [],
};

const projector: ResourceOption = {
  id: '0b8a7c55-3f1e-4c2a-9d6b-6a1f2e3d4c5b', code: 'PROJ-01', name: 'Projetor Epson',
  type: 'PROJECTOR', active: true, tags: ['av'],
};
const camera: ResourceOption = {
  id: '1c9b8d66-4a2f-4d3b-8e7c-7b2a3f4e5d6c', code: 'CAM-01', name: 'Câmera de conferência',
  type: 'CAMERA', active: false, tags: [],
};
const notebook: ResourceOption = {
  id: '2d0c9e77-5b3a-4e4c-9f8d-8c3b4a5f6e7d', code: 'NB-07', name: 'Notebook Dell',
  type: 'NOTEBOOK', active: true, tags: [],
};
const catalog = (over: Partial<ResourceCatalog> = {}): ResourceCatalog => ({
  resources: [projector, camera, notebook],
  holders: new Map([[notebook.id, { id: 'outra', code: '32/406' }]]),
  holdersKnown: true,
  ...over,
});

describe('RoomFormDialog', () => {
  let fixture: ComponentFixture<RoomFormDialog>;
  const patch = vi.fn();
  const resourceCatalog = vi.fn();
  const createRoom = vi.fn();
  const close = vi.fn();
  const open = vi.fn();

  function setup(data: unknown = { mode: 'edit', room }): void {
    TestBed.resetTestingModule();
    vi.resetAllMocks();
    resourceCatalog.mockReturnValue(of(catalog()));
    TestBed.configureTestingModule({
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: {
          close, updateSize: vi.fn(), keydownEvents: () => EMPTY, backdropClick: () => EMPTY,
        } },
        { provide: MatDialog, useValue: { open } },
        { provide: RoomsApiService, useValue: { patch, resourceCatalog, create: createRoom } },
      ],
    });
    // O componente importa MatDialogModule, que provê MatDialog no injector do próprio
    // componente e encobre o provider raiz do TestBed. O dublê precisa entrar no mesmo nível.
    TestBed.overrideComponent(RoomFormDialog, {
      add: { providers: [{ provide: MatDialog, useValue: { open } }] },
    });
    fixture = TestBed.createComponent(RoomFormDialog);
    fixture.detectChanges();
  }

  beforeEach(() => setup());

  it('envia somente os campos alterados', () => {
    patch.mockReturnValue(of({ ...room, capacity: 40 }));
    fixture.componentInstance.form.controls.capacity.setValue(40);
    fixture.componentInstance.save();
    expect(patch).toHaveBeenCalledWith('1', { capacity: 40 });
    expect(close).toHaveBeenCalledWith({ ...room, capacity: 40 });
  });

  it('bloqueia o envio de capacidade inválida', () => {
    fixture.componentInstance.form.controls.capacity.setValue(0);
    fixture.componentInstance.save();
    expect(fixture.componentInstance.form.controls.capacity.hasError('capacity')).toBe(true);
    expect(patch).not.toHaveBeenCalled();
  });

  it('aceita apagar a capacidade (opcional na API) e envia null', () => {
    patch.mockReturnValue(of({ ...room, capacity: null }));
    fixture.componentInstance.form.controls.capacity.setValue(null);
    expect(fixture.componentInstance.form.controls.capacity.valid).toBe(true);
    fixture.componentInstance.save();
    expect(patch).toHaveBeenCalledWith('1', { capacity: null });
  });

  it('mantém os campos preenchidos e exibe a mensagem de conflito', () => {
    patch.mockReturnValue(throwError(() => ({
      kind: 'conflict', status: 409, code: 'RM-409', message: 'Já existe uma sala com este código.',
    })));
    fixture.componentInstance.form.controls.code.setValue('A-102');
    fixture.componentInstance.save();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-alert-banner').textContent).toContain('Já existe uma sala com este código.');
    expect(fixture.componentInstance.form.controls.code.value).toBe('A-102');
    expect(close).not.toHaveBeenCalled();
  });

  it('mantém o formulário aberto quando o descarte não é confirmado', () => {
    open.mockReturnValue({ afterClosed: () => of(false) });
    fixture.componentInstance.form.controls.name.setValue('Outro nome');
    fixture.componentInstance.cancel();
    expect(open).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it('lista os recursos cadastrados com nome, código e tipo, sem pedir UUID', () => {
    expect(resourceCatalog).toHaveBeenCalledWith('1');
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Projetor Epson');
    expect(text).toContain('PROJ-01 · Projetor');
    expect(text).toContain('Câmera de conferência');
    expect(text).toContain('Inativo');
    expect(text).toContain('Já está na sala 32/406');
    expect(text).not.toContain(projector.id);
    expect(fixture.nativeElement.querySelector('a[href="/recursos"]')).not.toBeNull();
  });

  it('marca um recurso e envia só resourceIds no PATCH', () => {
    patch.mockReturnValue(of({ ...room, resourceIds: [projector.id] }));
    fixture.componentInstance.toggleResource(projector);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('1 recurso selecionado');
    fixture.componentInstance.save();
    expect(patch).toHaveBeenCalledWith('1', { resourceIds: [projector.id] });
  });

  it('não deixa marcar recurso que já está em outra sala', () => {
    fixture.componentInstance.toggleResource(notebook);
    expect(fixture.componentInstance.resources()).toEqual([]);
    expect(fixture.componentInstance.hasChanges()).toBe(false);
  });

  it('filtra a lista pela busca, inclusive pelo tipo em português', () => {
    fixture.componentInstance.resourceSearch.setValue('camera');
    fixture.detectChanges();
    expect(fixture.componentInstance.options().map(item => item.code)).toEqual(['CAM-01']);
    fixture.componentInstance.resourceSearch.setValue('xyz');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nenhum recurso encontrado');
  });

  it('mostra recurso vinculado que sumiu do cadastro e permite tirar', () => {
    const gone = '9f1e2d3c-4b5a-4968-8776-655443322110';
    setup({ mode: 'edit', room: { ...room, resourceIds: [projector.id, gone] } });
    expect(fixture.componentInstance.missing()).toEqual([gone]);
    expect(fixture.nativeElement.textContent).toContain('Recurso não encontrado');
    patch.mockReturnValue(of({ ...room, resourceIds: [projector.id] }));
    fixture.componentInstance.removeResource(gone);
    fixture.componentInstance.save();
    expect(patch).toHaveBeenCalledWith('1', { resourceIds: [projector.id] });
  });

  it('quando o catálogo falha, avisa, oferece nova tentativa e ainda salva o resto', () => {
    vi.resetAllMocks();
    resourceCatalog.mockReturnValueOnce(throwError(() => ({ kind: 'domain', status: 503, message: 'x' })));
    fixture.componentInstance.loadCatalog();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Não foi possível carregar os recursos cadastrados agora.');
    patch.mockReturnValue(of({ ...room, name: 'Novo' }));
    fixture.componentInstance.form.controls.name.setValue('Novo');
    fixture.componentInstance.save();
    expect(patch).toHaveBeenCalledWith('1', { name: 'Novo' });
    resourceCatalog.mockReturnValue(of(catalog()));
    fixture.componentInstance.loadCatalog();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Projetor Epson');
  });

  it('no cadastro novo, envia os recursos marcados no POST', () => {
    setup({ mode: 'create' });
    createRoom.mockReturnValue(of({ ...room, resourceIds: [projector.id] }));
    expect(resourceCatalog).toHaveBeenCalledWith(undefined);
    const form = fixture.componentInstance.form.controls;
    form.code.setValue('32/405');
    form.name.setValue('Laboratório');
    form.building.setValue('32');
    fixture.componentInstance.toggleResource(projector);
    fixture.componentInstance.save();
    expect(createRoom).toHaveBeenCalledWith({
      code: '32/405', name: 'Laboratório', building: '32', capacity: null, active: true,
      resourceIds: [projector.id],
    });
  });
});
