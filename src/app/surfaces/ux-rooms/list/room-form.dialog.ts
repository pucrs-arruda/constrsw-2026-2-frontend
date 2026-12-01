import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipsModule } from '@angular/material/chips';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Subscription, finalize } from 'rxjs';
import { ApiError } from '../data/api-error';
import { AlertBanner, openConfirmDialog } from '../../../shared/ui';
import { RoomsApiService } from '../data/rooms-api.service';
import { Room, RoomPatch, RoomUpdate } from '../data/rooms.models';
import {
  matchesResource,
  resourceTypeLabel,
  sortResources,
  type ResourceCatalog,
  type ResourceHolder,
  type ResourceOption,
} from '../data/room-resources';

export type RoomFormDialogData = { mode: 'create' } | { mode: 'edit'; room: Room };

const requiredText = (control: AbstractControl<string>) =>
  control.value.trim() ? null : { required: true };
/** Capacidade é opcional na API (`null` = não informada); quando informada, inteiro >= 1. */
const validCapacity = (control: AbstractControl<number | null>) =>
  control.value === null || (Number.isInteger(control.value) && control.value >= 1)
    ? null
    : { capacity: true };

@Component({
  selector: 'app-room-form-dialog',
  imports: [
    ReactiveFormsModule, MatButtonModule, MatCheckboxModule, MatChipsModule, MatDialogModule,
    MatFormFieldModule, MatInputModule, MatProgressSpinnerModule, MatSlideToggleModule,
    AlertBanner,
  ],
  templateUrl: './room-form.dialog.html',
  styleUrl: './room-form.dialog.scss',
})
export class RoomFormDialog {
  static open(dialog: MatDialog, data: RoomFormDialogData) {
    return dialog.open<RoomFormDialog, RoomFormDialogData, Room>(RoomFormDialog, {
      data,
      width: '640px',
      maxWidth: '100vw',
      maxHeight: '100dvh',
      panelClass: 'room-form-panel',
      disableClose: true,
    });
  }

  private readonly dialog = inject(MatDialog);
  private readonly ref = inject<MatDialogRef<RoomFormDialog, Room>>(MatDialogRef);
  private readonly api = inject(RoomsApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly builder = inject(FormBuilder);
  readonly data = inject<RoomFormDialogData>(MAT_DIALOG_DATA);
  private readonly room = this.data.mode === 'edit' ? this.data.room : undefined;

  readonly form = this.builder.group({
    code: this.builder.nonNullable.control(this.room?.code ?? '', [requiredText, Validators.maxLength(20)]),
    name: this.builder.nonNullable.control(this.room?.name ?? '', [requiredText, Validators.maxLength(100)]),
    building: this.builder.nonNullable.control(this.room?.building ?? '', [requiredText, Validators.maxLength(50)]),
    capacity: this.builder.control<number | null>(this.room?.capacity ?? null, validCapacity),
    active: this.builder.nonNullable.control(this.room?.active ?? true),
  });
  /** Ids marcados para a sala, sempre em minúsculas para comparar com o catálogo. */
  readonly resources = signal((this.room?.resourceIds ?? []).map(id => id.toLowerCase()));
  readonly resourceSearch = this.builder.nonNullable.control('');
  private readonly searchTerm = toSignal(this.resourceSearch.valueChanges, { initialValue: '' });
  readonly catalog = signal<ResourceCatalog | null>(null);
  readonly catalogError = signal<ApiError | null>(null);
  readonly loadingCatalog = signal(false);
  private catalogRequest?: Subscription;
  readonly typeLabel = resourceTypeLabel;

  /** Catálogo filtrado pela busca, em ordem de tipo e nome. */
  readonly options = computed(() => {
    const term = this.searchTerm();
    return sortResources(this.catalog()?.resources ?? []).filter(item => matchesResource(item, term));
  });

  /** Recursos marcados, com os dados do catálogo, na ordem em que foram escolhidos. */
  readonly chosen = computed(() => {
    const byId = new Map((this.catalog()?.resources ?? []).map(item => [item.id.toLowerCase(), item]));
    return this.resources().flatMap(id => byId.get(id) ?? []);
  });

  /**
   * Ids que a sala já tinha e que não estão no catálogo (recurso excluído no Grupo 06, por
   * exemplo). Só aparecem depois que o catálogo carregou; enquanto isso, não dá para saber.
   */
  readonly missing = computed(() => {
    const catalog = this.catalog();
    if (!catalog) return [];
    const known = new Set(catalog.resources.map(item => item.id.toLowerCase()));
    return this.resources().filter(id => !known.has(id));
  });
  private readonly breakpoints = inject(BreakpointObserver);
  readonly saving = signal(false);
  readonly error = signal('');
  private confirming = false;

  constructor() {
    this.ref.disableClose = true;
    this.breakpoints.observe('(max-width: 599px)')
      .pipe(takeUntilDestroyed()).subscribe(({ matches }) => {
        this.ref.updateSize(matches ? '100vw' : '640px', matches ? '100dvh' : '');
      });
    this.ref.keydownEvents().pipe(takeUntilDestroyed()).subscribe(event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancel();
      }
    });
    this.ref.backdropClick().pipe(takeUntilDestroyed()).subscribe(() => this.cancel());
    this.loadCatalog();
  }

  loadCatalog(): void {
    this.catalogRequest?.unsubscribe();
    this.loadingCatalog.set(true);
    this.catalogError.set(null);
    this.catalogRequest = this.api.resourceCatalog(this.room?.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingCatalog.set(false)),
    ).subscribe({
      next: catalog => this.catalog.set(catalog),
      error: (error: ApiError) => this.catalogError.set(error),
    });
  }

  /** Mensagem quando o catálogo não carrega. O que a sala já tem não se perde. */
  catalogFailure(): string {
    const reason = this.catalogError()?.kind === 'forbidden'
      ? 'Você não tem permissão para ver os recursos cadastrados.'
      : 'Não foi possível carregar os recursos cadastrados agora.';
    return `${reason} Os recursos que a sala já tem continuam salvos.`;
  }

  isSelected(id: string): boolean {
    return this.resources().includes(id.toLowerCase());
  }

  /** Sala que já tem o recurso, quando não é esta. A API rooms recusaria a escolha (409). */
  holderOf(id: string): ResourceHolder | undefined {
    return this.catalog()?.holders.get(id.toLowerCase());
  }

  toggleResource(resource: ResourceOption): void {
    const id = resource.id.toLowerCase();
    if (this.isSelected(id)) {
      this.removeResource(id);
    } else if (!this.holderOf(id)) {
      this.resources.update(ids => [...ids, id]);
    }
  }

  removeResource(id: string): void {
    const normalized = id.toLowerCase();
    this.resources.update(ids => ids.filter(value => value !== normalized));
  }

  hasChanges(): boolean {
    return Object.keys(this.changes()).length > 0;
  }

  private values(): RoomUpdate {
    const { code, name, building, capacity, active } = this.form.getRawValue();
    return { code: code.trim(), name: name.trim(), building: building.trim(), capacity, active, resourceIds: this.resources() };
  }

  changes(): RoomPatch {
    const values = this.values();
    const room = this.room;
    if (!room) return values;
    const patch: RoomPatch = {};
    if (values.code !== room.code) patch.code = values.code;
    if (values.name !== room.name) patch.name = values.name;
    if (values.building !== room.building) patch.building = values.building;
    if (values.capacity !== room.capacity) patch.capacity = values.capacity;
    if (values.active !== room.active) patch.active = values.active;
    const original = new Set(room.resourceIds.map(id => id.toLowerCase()));
    if (values.resourceIds.length !== original.size || values.resourceIds.some(id => !original.has(id))) {
      patch.resourceIds = values.resourceIds;
    }
    return patch;
  }

  cancel(): void {
    if (this.saving() || this.confirming) return;
    const dirty = this.form.dirty ||
      (this.room ? Object.keys(this.changes()).length > 0 : this.resources().length > 0);
    if (!dirty) {
      this.ref.close();
      return;
    }
    this.confirming = true;
    openConfirmDialog(this.dialog, {
      title: 'Descartar alterações?',
      message: 'As alterações feitas nesta sala serão perdidas.',
      confirmLabel: 'Descartar alterações',
      cancelLabel: 'Continuar editando',
    }, this.breakpoints).afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      this.confirming = false;
      if (confirmed) this.ref.close();
    });
  }

  save(): void {
    if (this.saving() || this.form.invalid) return;
    const patch = this.changes();
    if (this.room && Object.keys(patch).length === 0) return;
    const { resourceIds, ...fields } = this.values();
    const request = this.room
      ? this.api.patch(this.room.id, patch)
      : this.api.create(resourceIds.length ? { ...fields, resourceIds } : fields);
    this.saving.set(true);
    this.error.set('');
    this.form.disable();
    this.resourceSearch.disable();
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.saving.set(false);
        this.form.enable();
        this.resourceSearch.enable();
      }),
    ).subscribe({
      next: room => this.ref.close(room),
      error: (error: ApiError) => this.error.set(error.kind === 'forbidden'
        ? 'Você não tem permissão para esta ação.'
        : error.message || 'Não foi possível salvar a sala.'),
    });
  }
}
