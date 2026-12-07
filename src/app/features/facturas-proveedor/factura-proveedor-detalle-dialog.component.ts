import { Component, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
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
  imports: [
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule
  ],
  templateUrl: './factura-proveedor-detalle-dialog.component.html',
  styleUrl: './factura-proveedor-detalle-dialog.component.scss'
})
export class FacturaProveedorDetalleDialogComponent {
  readonly data = inject<{ facturaId: number; puedeAprobar?: boolean; crearActivo?: boolean; prefijo?: string }>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<FacturaProveedorDetalleDialogComponent, boolean>);
  private readonly servicio = inject(FacturasProveedorService);
  private readonly snackBar = inject(MatSnackBar);
  readonly prefijo = this.data.prefijo ?? '';

  // Aprobación (fase 2): retenciones editables y confirmación obligatoria para las de "Revisar".
  reteFuente: number | null = null;
  reteIca: number | null = null;
  readonly revisada = signal(false);
  readonly enviando = signal(false);
  readonly errorAccion = signal<string | null>(null);
  readonly detalle = signal<DetalleFacturaAutomatica | null>(null);
  readonly error = signal<string | null>(null);

  readonly etiquetas: Record<EstadoFacturaAutomatica, string> = {
    Lista: 'Lista para crear',
    RevisarRetenciones: 'Revisar',
    Diferencia: 'Diferencia',
    FaltaRemision: 'Falta remisión',
    Manual: 'Manual',
    Registrada: 'Registrada en WO',
    PorCrear: 'Aprobada · por crear',
    CreadaEnWO: 'Creada en WO',
    ErrorCreacion: 'Error en WO'
  };

  readonly puedeAprobarEsta = computed(() => {
    const e = this.detalle()?.factura.estado;
    return !!this.data.puedeAprobar && !!this.data.crearActivo && (e === 'Lista' || e === 'RevisarRetenciones');
  });
  readonly esRevisar = computed(() => this.detalle()?.factura.estado === 'RevisarRetenciones');
  readonly netoConAjuste = computed(() => {
    const p = this.detalle()?.propuesta;
    return p ? p.base + p.iva - (this.reteFuenteSignal() ?? p.reteFuente) - (this.reteIcaSignal() ?? p.reteIca) : 0;
  });
  private readonly reteFuenteSignal = signal<number | null>(null);
  private readonly reteIcaSignal = signal<number | null>(null);

  cambiarRete(valor: number | null): void {
    this.reteFuente = valor;
    this.reteFuenteSignal.set(valor);
  }

  cambiarIca(valor: number | null): void {
    this.reteIca = valor;
    this.reteIcaSignal.set(valor);
  }

  aprobar(): void {
    const d = this.detalle();
    if (!d?.propuesta) return;
    this.enviando.set(true);
    this.errorAccion.set(null);
    const cambiaRete = this.reteFuente !== null && this.reteFuente !== d.propuesta.reteFuente;
    const cambiaIca = this.reteIca !== null && this.reteIca !== d.propuesta.reteIca;
    this.servicio
      .aprobar({
        facturas: [
          {
            facturaId: d.factura.facturaId,
            revisada: this.revisada(),
            reteFuente: cambiaRete ? this.reteFuente : null,
            reteIca: cambiaIca ? this.reteIca : null
          }
        ]
      })
      .subscribe({
        next: (r) => {
          this.enviando.set(false);
          if (r.aprobadas === 0) {
            this.errorAccion.set(r.rechazadas.join(' · ') || 'No se aprobó.');
            return;
          }
          this.snackBar.open(`Factura ${d.factura.numero} aprobada: el Sincronizador la graba en WO en el próximo minuto.`, 'Cerrar', { duration: 6000 });
          this.ref.close(true);
        },
        error: (e) => {
          this.enviando.set(false);
          this.errorAccion.set(e.error?.mensaje ?? 'No se pudo aprobar.');
        }
      });
  }

  descartar(): void {
    const id = this.detalle()?.factura.creacionId;
    if (!id) return;
    this.enviando.set(true);
    this.servicio.descartar(id).subscribe({
      next: () => {
        this.snackBar.open('Descartada: la factura volvió a la bandeja.', 'Cerrar', { duration: 5000 });
        this.ref.close(true);
      },
      error: (e) => {
        this.enviando.set(false);
        this.errorAccion.set(e.error?.mensaje ?? 'No se pudo descartar.');
      }
    });
  }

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
        next: (d) => {
          this.detalle.set(d);
          this.reteFuente = d.propuesta?.reteFuente ?? null;
          this.reteIca = d.propuesta?.reteIca ?? null;
        },
        error: (e) => this.error.set(e.error?.mensaje ?? 'No se pudo cargar el detalle.')
      });
  }
}
