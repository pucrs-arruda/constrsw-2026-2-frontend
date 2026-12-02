import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { environment } from '../../../environments/environment';
import type { ResourceView } from '../ux-resources/resources-api';
import { ReservationEditDialog, type ReservationEditData } from './reservation-edit.dialog';
import type { Reservation } from './reservations-api';

const R1 = '0b111111-1111-4111-8111-111111111101';
const R2 = '0b111111-1111-4111-8111-111111111102';
const R3 = '0b111111-1111-4111-8111-111111111103';

const RESERVATION: Reservation = {
  id: '11111111-1111-4111-8111-111111111150',
  professorId: 'p',
  lessonId: '0f111111-1111-4111-8111-111111111108',
  data: '2026-12-03',
  faixaId: 'H',
  purpose: 'Aula prática',
  resourceIds: [R1],
  status: 'ACTIVE',
  enabled: true,
  createdAt: '',
  updatedAt: '',
};

const CATALOG = [
  { id: R1, code: 'PROJ-32-201', name: 'Projetor', active: false },
  { id: R2, code: 'NOTE-32-201', name: 'Notebook', active: true },
  { id: R3, code: 'MIC-32-301', name: 'Microfone', active: false },
] as ResourceView[];

const PUT_URL = `${environment.bffBaseUrl}/v1/reservations/${RESERVATION.id}`;

describe('ReservationEditDialog', () => {
  let http: HttpTestingController;
  let closed: unknown;
  let fixture: ComponentFixture<ReservationEditDialog>;

  function create(data: ReservationEditData): ReservationEditDialog {
    closed = 'aberto';
    TestBed.configureTestingModule({
      providers: [
        provideAnimationsAsync(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        {
          provide: MatDialogRef,
          useValue: { close: (v: unknown) => (closed = v), disableClose: false },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReservationEditDialog);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => http.verify());

  it('data e faixa aparecem travadas; recursos = atuais + ativos (inativo atual não some)', () => {
    const dialog = create({ reservation: RESERVATION, resources: CATALOG });
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('03/12/2026');
    expect(text).toContain('H');
    expect(dialog.options().map((o) => o.id)).toEqual([R1, R2]);
    expect(dialog.options()[0].label).toBe('PROJ-32-201 · Projetor');
  });

  it('catálogo fora: oferece só os recursos atuais, pelo id', () => {
    const dialog = create({ reservation: RESERVATION, resources: null });
    expect(dialog.options()).toEqual([{ id: R1, label: R1 }]);
  });

  it('salvar: PUT com o corpo inteiro (aula, data e faixa da reserva) e fecha com a reserva', () => {
    const dialog = create({ reservation: RESERVATION, resources: CATALOG });
    dialog.form.setValue({ resourceIds: [R1, R2], purpose: '  Banca  ' });
    dialog.save();
    const req = http.expectOne(PUT_URL);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      lessonId: RESERVATION.lessonId,
      data: '2026-12-03',
      faixaId: 'H',
      resourceIds: [R1, R2],
      purpose: 'Banca',
    });
    const saved = { ...RESERVATION, purpose: 'Banca', resourceIds: [R1, R2] };
    req.flush(saved);
    expect(closed).toEqual(saved);
  });

  it('finalidade vazia: o PUT vai sem purpose (o contrato apaga)', () => {
    const dialog = create({ reservation: RESERVATION, resources: CATALOG });
    dialog.form.controls.purpose.setValue('   ');
    dialog.save();
    const req = http.expectOne(PUT_URL);
    expect(req.request.body).not.toHaveProperty('purpose');
    req.flush(RESERVATION);
  });

  it('sem recurso ou finalidade longa: não envia', () => {
    const dialog = create({ reservation: RESERVATION, resources: CATALOG });
    dialog.form.controls.resourceIds.setValue([]);
    dialog.save();
    dialog.form.setValue({ resourceIds: [R1], purpose: 'x'.repeat(256) });
    dialog.save();
    http.expectNone(PUT_URL);
    expect(closed).toBe('aberto');
  });

  it('recurso ocupado: 409 FR-23 no banner e o formulário fica como estava', () => {
    const dialog = create({ reservation: RESERVATION, resources: CATALOG });
    dialog.form.setValue({ resourceIds: [R2], purpose: 'Banca' });
    dialog.save();
    http
      .expectOne(PUT_URL)
      .flush(
        { status: 409, code: 'FR-23', detail: 'O recurso já está reservado nesta data e faixa.' },
        { status: 409, statusText: 'Conflict' },
      );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'O recurso já está reservado nesta data e faixa.',
    );
    expect(dialog.form.getRawValue()).toEqual({ resourceIds: [R2], purpose: 'Banca' });
    expect(dialog.saving()).toBe(false);
    expect(closed).toBe('aberto');
  });

  it('recurso inativo: 422 no banner', () => {
    const dialog = create({ reservation: RESERVATION, resources: CATALOG });
    dialog.save();
    http
      .expectOne(PUT_URL)
      .flush(
        { status: 422, detail: 'O recurso está inativo (RN-06).' },
        { status: 422, statusText: 'x' },
      );
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('O recurso está inativo (RN-06).');
  });
});
