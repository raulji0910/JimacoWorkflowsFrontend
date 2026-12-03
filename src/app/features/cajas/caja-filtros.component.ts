import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ConceptoCaja } from '../../core/models/caja.model';

/** Lo que se escribe en la barra (fechas como "aaaa-mm-dd" del calendario, en hora de Colombia). */
export interface FiltrosCaja {
  /** Tipo de movimiento (Historial) o estado del giro (Pendientes / Giros); '' = todos. */
  opcion: string;
  conceptoId: number | null;
  desde: string;
  hasta: string;
  texto: string;
}

export const FILTROS_VACIOS: FiltrosCaja = { opcion: '', conceptoId: null, desde: '', hasta: '', texto: '' };

/** Días completos en hora de Colombia (UTC-5) → límites en UTC para el servidor. */
export function rangoUtc(f: FiltrosCaja): { desde: string | null; hasta: string | null } {
  const siguiente = (dia: string) => {
    const fecha = new Date(`${dia}T05:00:00Z`);
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    return fecha.toISOString();
  };
  return { desde: f.desde ? `${f.desde}T05:00:00Z` : null, hasta: f.hasta ? siguiente(f.hasta) : null };
}

/**
 * Barra de búsqueda de las tres pestañas de la caja (2026-12-03, pedido del usuario: "los campos de
 * búsqueda en las tres pestañas de movimientos", no solo en el historial).
 */
@Component({
  selector: 'app-caja-filtros',
  standalone: true,
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  template: `
    <div class="caja__filtros">
      <mat-form-field appearance="outline" class="caja__buscar" subscriptSizing="dynamic">
        <mat-label>Persona, cédula, concepto, OC, nota o # de giro</mat-label>
        <input matInput [(ngModel)]="filtros.texto" (keydown.enter)="buscar()" name="texto" />
        <button mat-icon-button matSuffix type="button" (click)="buscar()" aria-label="Buscar"><mat-icon>search</mat-icon></button>
      </mat-form-field>
      @if (opciones.length) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ etiquetaOpcion }}</mat-label>
          <mat-select [(ngModel)]="filtros.opcion" (selectionChange)="buscar()" name="opcion">
            <mat-option value="">Todos</mat-option>
            @for (o of opciones; track o.valor) {
              <mat-option [value]="o.valor">{{ o.etiqueta }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Concepto</mat-label>
        <mat-select [(ngModel)]="filtros.conceptoId" (selectionChange)="buscar()" name="filtroConcepto">
          <mat-option [value]="null">Todos</mat-option>
          @for (k of conceptos; track k.id) {
            <mat-option [value]="k.id">{{ k.nombre }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Desde</mat-label>
        <input matInput type="date" [(ngModel)]="filtros.desde" (change)="buscar()" name="desde" />
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Hasta</mat-label>
        <input matInput type="date" [(ngModel)]="filtros.hasta" (change)="buscar()" name="hasta" />
      </mat-form-field>
      <button mat-button type="button" (click)="limpiar()">Limpiar</button>
    </div>
  `,
  styles: [`
    .caja__filtros { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; margin-top: 0.75rem; }
    .caja__filtros mat-form-field { flex: 0 1 11rem; min-width: 0; }
    .caja__filtros .caja__buscar { flex: 1 1 16rem; }
    @media (max-width: 600px) {
      .caja__filtros { gap: 0.5rem; }
      .caja__filtros mat-form-field { flex: 1 1 calc(50% - 0.25rem); }
      .caja__filtros .caja__buscar { flex: 1 1 100%; }
    }
  `]
})
export class CajaFiltrosComponent {
  @Input({ required: true }) filtros!: FiltrosCaja;
  @Input() conceptos: ConceptoCaja[] = [];
  @Input() opciones: { valor: string; etiqueta: string }[] = [];
  @Input() etiquetaOpcion = 'Estado';
  @Output() readonly cambio = new EventEmitter<void>();

  buscar(): void {
    this.cambio.emit();
  }

  limpiar(): void {
    Object.assign(this.filtros, FILTROS_VACIOS);
    this.cambio.emit();
  }
}
