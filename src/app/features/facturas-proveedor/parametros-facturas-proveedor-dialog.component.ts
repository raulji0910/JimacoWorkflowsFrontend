import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FacturasProveedorService } from '../../core/services/facturas-proveedor.service';
import { ConfiguracionFacturasProveedor } from '../../core/models/facturas-proveedor.model';

// Parámetros de las facturas automáticas (solo el administrador): tolerancia, UVT, umbrales y prefijo de WO.
@Component({
  selector: 'app-parametros-facturas-proveedor-dialog',
  standalone: true,
  imports: [DatePipe, FormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule, MatSlideToggleModule],
  template: `
    <h2 mat-dialog-title>Parámetros de facturas de proveedor</h2>
    <form (ngSubmit)="guardar()" #f="ngForm">
      <mat-dialog-content class="par">
        <mat-form-field appearance="outline">
          <mat-label>Tomar información desde</mat-label>
          <input matInput type="date" name="fechaInicio" [(ngModel)]="valores.fechaInicio" min="2026-01-01" required />
          <mat-hint>Facturas y remisiones desde esta fecha. Lo anterior no aparece en las bandejas.</mat-hint>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Tolerancia (faltante o sobrante)</mat-label>
          <span matTextPrefix>$&nbsp;</span>
          <input matInput type="number" name="tolerancia" [(ngModel)]="valores.toleranciaPesos" min="0" max="100000" required />
          <mat-hint>Diferencia máxima entre el XML y las remisiones para darla por buena.</mat-hint>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Valor de la UVT</mat-label>
          <span matTextPrefix>$&nbsp;</span>
          <input matInput type="number" name="uvt" [(ngModel)]="valores.valorUvt" min="10000" required />
          <mat-hint>2026: $52.374. Cambiarlo cada enero.</mat-hint>
        </mat-form-field>
        <div class="par__fila">
          <mat-form-field appearance="outline">
            <mat-label>Retención en la fuente desde</mat-label>
            <input matInput type="number" name="umbralRete" [(ngModel)]="valores.umbralReteFuenteUvt" min="0" required />
            <span matTextSuffix>UVT</span>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>ReteICA desde</mat-label>
            <input matInput type="number" name="umbralIca" [(ngModel)]="valores.umbralReteIcaUvt" min="0" required />
            <span matTextSuffix>UVT</span>
          </mat-form-field>
        </div>
        <mat-form-field appearance="outline">
          <mat-label>Tarifa de retención para proveedores sin historial</mat-label>
          <input matInput type="number" name="tarifa" [(ngModel)]="valores.tarifaReteFuente" min="0" max="20" step="0.1" required />
          <span matTextSuffix>%</span>
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Prefijo de la factura de compra en WO</mat-label>
          <input matInput name="prefijo" [(ngModel)]="valores.prefijoFacturaCompra" maxlength="20" required />
          <mat-hint>FCJ-2 = pruebas, FCJ = real.</mat-hint>
        </mat-form-field>
        <div class="par__interruptor">
          <mat-slide-toggle name="crear" [(ngModel)]="valores.crearEnWorldOffice">Crear las facturas aprobadas en World Office</mat-slide-toggle>
          <p>
            Encendido: lo que apruebe Contabilidad lo graba el Sincronizador en WO con el prefijo de arriba. Apagado: la bandeja solo
            compara y las aprobaciones esperan.
          </p>
        </div>
        @if (data.fechaActualizacion) {
          <p class="par__ultima">Último cambio: {{ data.actualizadoPor }} · {{ data.fechaActualizacion | date: 'dd/MM/yyyy h:mm a' }}</p>
        }
        @if (error()) {
          <p class="par__error">{{ error() }}</p>
        }
      </mat-dialog-content>
      <mat-dialog-actions align="end">
        <button mat-button type="button" mat-dialog-close>Cancelar</button>
        <button mat-flat-button type="submit" [disabled]="f.invalid || guardando()">Guardar</button>
      </mat-dialog-actions>
    </form>
  `,
  styles: `
    .par { display: flex; flex-direction: column; gap: 0.6rem; }
    .par__fila { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
    .par__interruptor p { margin: 0.25rem 0 0; font-size: 0.8rem; color: var(--mat-sys-on-surface-variant); }
    .par__ultima { margin: 0; font-size: 0.8rem; color: var(--mat-sys-on-surface-variant); }
    .par__error { margin: 0; color: var(--mat-sys-error); }
    @media (max-width: 600px) { .par__fila { grid-template-columns: 1fr; } }
  `
})
export class ParametrosFacturasProveedorDialogComponent {
  readonly data = inject<ConfiguracionFacturasProveedor>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ParametrosFacturasProveedorDialogComponent>);
  private readonly servicio = inject(FacturasProveedorService);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly valores = {
    toleranciaPesos: this.data.toleranciaPesos,
    valorUvt: this.data.valorUvt,
    umbralReteFuenteUvt: this.data.umbralReteFuenteUvt,
    umbralReteIcaUvt: this.data.umbralReteIcaUvt,
    tarifaReteFuente: this.data.tarifaReteFuente,
    prefijoFacturaCompra: this.data.prefijoFacturaCompra,
    crearEnWorldOffice: this.data.crearEnWorldOffice,
    fechaInicio: this.data.fechaInicio
  };

  guardar(): void {
    this.guardando.set(true);
    this.error.set(null);
    this.servicio.actualizarConfiguracion(this.valores).subscribe({
      next: () => this.ref.close(true),
      error: (e) => {
        this.guardando.set(false);
        this.error.set(e.error?.mensaje ?? 'No se pudo guardar.');
      }
    });
  }
}
