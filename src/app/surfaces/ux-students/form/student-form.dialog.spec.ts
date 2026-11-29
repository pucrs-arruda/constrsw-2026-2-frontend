import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../environments/environment';
import { StudentFormDialog, normalizePhone, type StudentFormDialogData } from './student-form.dialog';

const LIST_URL = `${environment.bffBaseUrl}/v1/students`;

describe('StudentFormDialog', () => {
  let http: HttpTestingController;
  let closed: unknown;

  async function setup(data: StudentFormDialogData) {
    closed = undefined;
    await TestBed.configureTestingModule({
      imports: [StudentFormDialog],
      providers: [
        provideAnimationsAsync(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: { close: (v: unknown) => (closed = v), disableClose: false } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(StudentFormDialog);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => http.verify());

  function fill(dialog: StudentFormDialog) {
    dialog.form.setValue({
      registrationNumber: ' 24100123 ',
      name: 'Caio Mendes',
      email: 'caio@edu.pucrs.br',
      birthDate: '2004-03-15',
      phone: '(51) 99999-8888',
      honors: '',
    });
  }

  it('POSTs a snake_case StudentRequest and closes with the new id', async () => {
    const fixture = await setup({ mode: 'create' });
    fill(fixture.componentInstance);
    fixture.componentInstance.save();

    const req = http.expectOne(LIST_URL);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      registration_number: '24100123',
      name: 'Caio Mendes',
      email: 'caio@edu.pucrs.br',
      birth_date: '2004-03-15',
      phone: '51999998888',
      honors: null,
    });
    req.flush({ id: 'st-9' }, { status: 201, statusText: 'Created' });
    expect(closed).toEqual({ id: 'st-9' });
  });

  it('keeps the form and shows the refusal banner on 409', async () => {
    const fixture = await setup({ mode: 'create' });
    fill(fixture.componentInstance);
    fixture.componentInstance.save();
    http
      .expectOne(LIST_URL)
      .flush({ error_code: 'ST-409', error_description: 'x' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(closed).toBeUndefined();
    expect(fixture.componentInstance.form.controls.name.value).toBe('Caio Mendes');
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Já existe um aluno com a matrícula informada.');
  });

  it('rejects a birth date in the future without calling the BFF', async () => {
    const fixture = await setup({ mode: 'create' });
    fill(fixture.componentInstance);
    fixture.componentInstance.form.controls.birthDate.setValue('2999-01-01');
    fixture.componentInstance.save();
    expect(fixture.componentInstance.form.controls.birthDate.hasError('future')).toBe(true);
    http.expectNone(LIST_URL);
  });

  it('PUTs to the student id in edit mode', async () => {
    const fixture = await setup({
      mode: 'edit',
      student: {
        id: 'st-1',
        enabled: true,
        registration_number: '24100123',
        name: 'Caio Mendes',
        email: 'caio@edu.pucrs.br',
        birth_date: '2004-03-15',
        phone: null,
        honors: 'cum laude',
      },
    });
    expect(fixture.componentInstance.dialogTitle).toBe('Editar aluno');
    fixture.componentInstance.save();
    const req = http.expectOne(`${LIST_URL}/st-1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body.honors).toBe('cum laude');
    req.flush({ id: 'st-1' });
    expect(closed).toEqual({ id: 'st-1' });
  });
});

describe('normalizePhone', () => {
  it('strips formatting characters', () => {
    expect(normalizePhone('+55 (51) 99999-8888')).toBe('+5551999998888');
  });
});
