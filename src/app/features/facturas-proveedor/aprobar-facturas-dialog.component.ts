import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { FacturasProveedorService } from '../../core/services/facturas-proveedor.service';
import { CrearFacturasCompraResultado, FacturaAutomatica } from '../../core/models/facturas-proveedor.model';

// Confirmación antes de mandar a World Office las facturas "Listas" elegidas en la bandeja (fase 2).
@Component({
  selector: 'app-aprobar-facturas-dialog',
  standalone: true,
  imports: [CurrencyPipe, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <h2 mat-dialog-title>Crear {{ data.facturas.length }} {{ data.facturas.length === 1 ? 'factura' : 'facturas' }} en World Office</h2>
    <mat-dialog-content class="apr">
      <p class="apr__aviso">
        <mat-icon>warning</mat-icon>
        <span>
          Se graban en la World Office real como <strong>{{ data.prefijo }}</strong>, a tu nombre ("Elaborado por"), con la fecha de cada
          factura. Las remisiones quedan facturadas. Para deshacer una hay que anularla en WO.
        </span>
      </p>
      <ul class="apr__lista">
        @for (f of data.facturas.slice(0, 12); track f.facturaId) {
          <li>
            <span>{{ f.numero }} · {{ f.nombreProveedor }}</span>
            <strong>{{ f.netoAPagar | currency: 'COP' : 'symbol' : '1.0-0' }}</strong>
          </li>
        }
        @if (data.facturas.length > 12) {
          <li class="apr__mas">y {{ data.facturas.length - 12 }} más…</li>
        }
      </ul>
      <p class="apr__total">A pagar en total: <strong>{{ total() | currency: 'COP' : 'symbol' : '1.0-0' }}</strong></p>
      @if (error()) {
        <p class="apr__error">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close [disabled]="enviando()">Cancelar</button>
      <button mat-flat-button (click)="aprobar()" [disabled]="enviando()">
        <mat-icon>cloud_upload</mat-icon>
        Aprobar y crear en WO
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .apr { display: flex; flex-direction: column; gap: 0.75rem; }
    .apr__aviso { display: flex; gap: 0.5rem; margin: 0; padding: 0.7rem 0.9rem; border-radius: 10px;
      background: color-mix(in srgb, #ef6c00 9%, var(--mat-sys-surface)); border: 1px solid color-mix(in srgb, #ef6c00 40%, transparent); }
    .apr__aviso mat-icon { color: #ef6c00; flex: none; }
    .apr__lista { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.9rem; }
    .apr__lista li { display: flex; justify-content: space-between; gap: 1rem; border-bottom: 1px solid var(--mat-sys-outline-variant); padding-bottom: 0.25rem; }
    .apr__lista strong, .apr__total strong { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .apr__mas { color: var(--mat-sys-on-surface-variant); }
    .apr__total { margin: 0; text-align: right; }
    .apr__error { margin: 0; color: var(--mat-sys-error); }
  `
})
export class AprobarFacturasDialogComponent {
  readonly data = inject<{ facturas: FacturaAutomatica[]; prefijo: string }>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<AprobarFacturasDialogComponent, CrearFacturasCompraResultado>);
  private readonly servicio = inject(FacturasProveedorService);
  readonly enviando = signal(false);
  readonly error = signal<string | null>(null);
  readonly total = computed(() => this.data.facturas.reduce((s, f) => s + (f.netoAPagar ?? 0), 0));

  aprobar(): void {
    this.enviando.set(true);
    this.error.set(null);
    this.servicio.aprobar({ facturas: this.data.facturas.map((f) => ({ facturaId: f.facturaId })) }).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.enviando.set(false);
        this.error.set(e.error?.mensaje ?? 'No se pudo aprobar.');
      }
    });
  }
}
