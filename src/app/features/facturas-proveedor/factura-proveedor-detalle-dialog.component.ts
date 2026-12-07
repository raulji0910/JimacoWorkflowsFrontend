import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { FacturasProveedorService } from '../../core/services/facturas-proveedor.service';
import { DetalleFacturaAutomatica, EstadoFacturaAutomatica, RenglonRemision } from '../../core/models/facturas-proveedor.model';

// Detalle de una factura: el XML, las remisiones con que cruzó, el asiento de la FCJ propuesta y, si
// Contabilidad ya la grabó, lo que quedó en WO.
@Component({
  selector: 'app-factura-proveedor-detalle-dialog',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, MatDialogModule, MatButtonModule, MatIconModule, MatProgressBarModule],
  templateUrl: './factura-proveedor-detalle-dialog.component.html',
  styleUrl: './factura-proveedor-detalle-dialog.component.scss'
})
export class FacturaProveedorDetalleDialogComponent {
  private readonly data = inject<{ facturaId: number }>(MAT_DIALOG_DATA);
  readonly detalle = signal<DetalleFacturaAutomatica | null>(null);
  readonly error = signal<string | null>(null);

  readonly etiquetas: Record<EstadoFacturaAutomatica, string> = {
    Lista: 'Lista para crear',
    RevisarRetenciones: 'Revisar',
    Diferencia: 'Diferencia',
    FaltaRemision: 'Falta remisión',
    Manual: 'Manual',
    Registrada: 'Registrada en WO'
  };

  readonly totalDebito = computed(() => (this.detalle()?.propuesta?.asiento ?? []).reduce((s, l) => s + l.debito, 0));
  readonly totalCredito = computed(() => (this.detalle()?.propuesta?.asiento ?? []).reduce((s, l) => s + l.credito, 0));
  readonly subtotalRemisiones = computed(() => (this.detalle()?.remisiones ?? []).reduce((s, r) => s + r.subtotal, 0));
  readonly ivaRemisiones = computed(() => (this.detalle()?.remisiones ?? []).reduce((s, r) => s + r.iva, 0));
  readonly hayDiferencia = computed(() => {
    const f = this.detalle()?.factura;
    return !!f && Math.abs((f.diferenciaSubtotal ?? 0) + (f.diferenciaIva ?? 0)) >= 0.5;
  });
  readonly xmlTraeRetenciones = computed(() => {
    const r = this.detalle()?.retencionesXml;
    return !!r && r.reteFuente + r.reteIca + r.reteIva > 0;
  });

  // Precio de la remisión distinto al de la OC en más de un peso por el total del renglón.
  precioDistinto(r: RenglonRemision): boolean {
    return r.valorUnitarioOrdenCompra !== null && Math.abs(r.cantidad * (r.valorUnitario - r.valorUnitarioOrdenCompra)) > 1;
  }

  constructor() {
    inject(FacturasProveedorService)
      .detalle(this.data.facturaId)
      .subscribe({
        next: (d) => this.detalle.set(d),
        error: (e) => this.error.set(e.error?.mensaje ?? 'No se pudo cargar el detalle.')
      });
  }
}
