import { Component, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { FacturasProveedorService } from '../../core/services/facturas-proveedor.service';
import { DetalleRemisionSinFactura, EstadoFacturaAutomatica, RenglonRemision } from '../../core/models/facturas-proveedor.model';

// Detalle de una RPJ que sigue sin factura: el mismo esquema de los tres documentos (OC → remisión → factura),
// con la factura faltante y las facturas del proveedor que llegaron pero no cuadraron.
@Component({
  selector: 'app-remision-detalle-dialog',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, MatDialogModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  templateUrl: './remision-detalle-dialog.component.html',
  styleUrl: './factura-proveedor-detalle-dialog.component.scss'
})
export class RemisionDetalleDialogComponent {
  private readonly data = inject<{ idAsientoContable: number }>(MAT_DIALOG_DATA);
  // Al elegir una factura del proveedor se cierra devolviendo su Id, y la bandeja abre su detalle.
  private readonly ref = inject(MatDialogRef<RemisionDetalleDialogComponent, number | undefined>);
  readonly detalle = signal<DetalleRemisionSinFactura | null>(null);
  readonly error = signal<string | null>(null);

  readonly etiquetas: Partial<Record<EstadoFacturaAutomatica, string>> = {
    Diferencia: 'Diferencia',
    FaltaRemision: 'Falta remisión',
    Manual: 'Manual'
  };

  constructor() {
    inject(FacturasProveedorService)
      .detalleRemision(this.data.idAsientoContable)
      .subscribe({
        next: (d) => this.detalle.set(d),
        error: (e) => this.error.set(e.error?.mensaje ?? 'No se pudo cargar la remisión.')
      });
  }

  precioDistinto(r: RenglonRemision): boolean {
    return r.valorUnitarioOrdenCompra !== null && Math.abs(r.cantidad * (r.valorUnitario - r.valorUnitarioOrdenCompra)) > 1;
  }

  abrirFactura(facturaId: number): void {
    this.ref.close(facturaId);
  }
}
