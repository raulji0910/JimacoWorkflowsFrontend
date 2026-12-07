import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatPaginatorIntl, MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PaginadorEs } from '../../core/paginador-es';
import { AuthService } from '../../core/services/auth.service';
import { FacturasProveedorService } from '../../core/services/facturas-proveedor.service';
import {
  BandejaFacturasProveedor,
  EstadoFacturaAutomatica,
  FacturaAutomatica,
  RemisionSinFactura,
  ResultadoComparacion
} from '../../core/models/facturas-proveedor.model';
import { FacturaProveedorDetalleDialogComponent } from './factura-proveedor-detalle-dialog.component';
import { ParametrosFacturasProveedorDialogComponent } from './parametros-facturas-proveedor-dialog.component';

type Filtro = EstadoFacturaAutomatica | 'RemisionesSinFactura';
type FiltroComparacion = 'Todas' | ResultadoComparacion;

interface Tarjeta {
  filtro: Filtro;
  titulo: string;
  icono: string;
  cantidad: number;
  ayuda: string;
}

// Facturas de proveedor automáticas (2026-12-04), fase 1. La API cruza cada XML con las remisiones de
// proveedor (RPJ) que sube el Sincronizador y propone la FCJ (renglones, IVA, retenciones, cuenta). Todavía no
// graba en World Office: las que Contabilidad ya registró se comparan contra la propuesta para validar las reglas.
@Component({
  selector: 'app-facturas-proveedor',
  standalone: true,
  imports: [
    CurrencyPipe,
    DatePipe,
    DecimalPipe,
    FormsModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatPaginatorModule,
    MatTooltipModule
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PaginadorEs }],
  templateUrl: './facturas-proveedor.component.html',
  styleUrl: './facturas-proveedor.component.scss'
})
export class FacturasProveedorComponent implements OnInit {
  private readonly servicio = inject(FacturasProveedorService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  readonly esAdmin = inject(AuthService).esAdmin();

  readonly columnasFacturas = ['fecha', 'proveedor', 'factura', 'remisiones', 'retenciones', 'neto', 'estado'];
  readonly columnasRemisiones = ['fecha', 'dias', 'proveedor', 'rpj', 'oc', 'valor'];

  readonly etiquetas: Record<EstadoFacturaAutomatica, string> = {
    Lista: 'Lista para crear',
    RevisarRetenciones: 'Revisar',
    Diferencia: 'Diferencia',
    FaltaRemision: 'Falta remisión',
    Manual: 'Manual',
    Registrada: 'Registrada en WO'
  };

  readonly opcionesComparacion: { valor: FiltroComparacion; titulo: string }[] = [
    { valor: 'Todas', titulo: 'Todas' },
    { valor: 'Coincide', titulo: 'Coinciden' },
    { valor: 'Difiere', titulo: 'Difieren' },
    { valor: 'SinRemision', titulo: 'Sin remisión' }
  ];

  desde: Date;
  hasta: Date;
  readonly bandeja = signal<BandejaFacturasProveedor | null>(null);
  readonly cargando = signal(false);
  readonly filtro = signal<Filtro>('Lista');
  readonly comparacion = signal<FiltroComparacion>('Todas');
  readonly texto = signal('');
  readonly pageIndex = signal(0);
  readonly pageSize = signal(25);

  constructor() {
    this.hasta = new Date();
    this.desde = new Date();
    this.desde.setDate(this.desde.getDate() - 30);
  }

  ngOnInit(): void {
    this.cargar();
  }

  // Texto: proveedor, NIT, número de factura, RPJ u OC.
  private coincideTexto(campos: (string | number)[]): boolean {
    const t = this.texto().trim().toLowerCase();
    return !t || campos.some((c) => String(c).toLowerCase().includes(t));
  }

  private readonly facturasBuscadas = computed(() =>
    (this.bandeja()?.facturas ?? []).filter((f) =>
      this.coincideTexto([f.nombreProveedor, f.nitProveedor, f.numero, ...f.remisiones, ...f.ordenesCompra, f.facturaCompraNumero ?? ''])
    )
  );

  private readonly remisionesBuscadas = computed(() =>
    (this.bandeja()?.remisionesSinFactura ?? []).filter((r) =>
      this.coincideTexto([r.nombreProveedor, r.nitProveedor, r.numero, ...r.ordenesCompra])
    )
  );

  readonly tarjetas = computed<Tarjeta[]>(() => {
    const f = this.facturasBuscadas();
    const contar = (e: EstadoFacturaAutomatica) => f.filter((x) => x.estado === e).length;
    return [
      { filtro: 'Lista', titulo: 'Listas para crear', icono: 'task_alt', cantidad: contar('Lista'), ayuda: 'Cuadran OC, remisión, factura y retenciones' },
      { filtro: 'RevisarRetenciones', titulo: 'Revisar', icono: 'rule', cantidad: contar('RevisarRetenciones'), ayuda: 'Cuadra la factura; revisar OC, retenciones o cuenta' },
      { filtro: 'Diferencia', titulo: 'Diferencia', icono: 'error', cantidad: contar('Diferencia'), ayuda: 'Ninguna remisión da el valor del XML' },
      { filtro: 'FaltaRemision', titulo: 'Falta remisión', icono: 'local_shipping', cantidad: contar('FaltaRemision'), ayuda: 'No hay RPJ pendiente del proveedor' },
      { filtro: 'Manual', titulo: 'Manuales', icono: 'edit_note', cantidad: contar('Manual'), ayuda: 'Proveedor sin remisiones (servicios)' },
      { filtro: 'Registrada', titulo: 'Registradas en WO', icono: 'inventory', cantidad: contar('Registrada'), ayuda: 'Contabilidad ya grabó la FCJ' },
      {
        filtro: 'RemisionesSinFactura',
        titulo: 'RPJ sin factura',
        icono: 'pending_actions',
        cantidad: this.remisionesBuscadas().length,
        ayuda: 'Remisiones pendientes sin XML'
      }
    ];
  });

  // Validación de la fase 1: de las registradas que salieron de remisiones, cuántas propuestas eran iguales a la FCJ.
  readonly validacion = computed(() => {
    const comparables = this.facturasBuscadas().filter((f) => f.comparacion === 'Coincide' || f.comparacion === 'Difiere');
    const listas = comparables.filter((f) => f.propuestaSegura);
    return {
      total: comparables.length,
      coinciden: comparables.filter((f) => f.comparacion === 'Coincide').length,
      listas: listas.length,
      listasCoinciden: listas.filter((f) => f.comparacion === 'Coincide').length
    };
  });

  readonly conteoComparacion = computed(() => {
    const reg = this.facturasBuscadas().filter((f) => f.estado === 'Registrada');
    return {
      Todas: reg.length,
      Coincide: reg.filter((f) => f.comparacion === 'Coincide').length,
      Difiere: reg.filter((f) => f.comparacion === 'Difiere').length,
      SinRemision: reg.filter((f) => f.comparacion === 'SinRemision').length,
      SinDatos: reg.filter((f) => f.comparacion === 'SinDatos').length
    } as Record<FiltroComparacion, number>;
  });

  readonly facturasFiltradas = computed(() => {
    const filtro = this.filtro();
    if (filtro === 'RemisionesSinFactura') return [];
    return this.facturasBuscadas().filter(
      (f) => f.estado === filtro && (filtro !== 'Registrada' || this.comparacion() === 'Todas' || f.comparacion === this.comparacion())
    );
  });

  readonly totalFilas = computed(() =>
    this.filtro() === 'RemisionesSinFactura' ? this.remisionesBuscadas().length : this.facturasFiltradas().length
  );

  private pagina<T>(filas: T[]): T[] {
    const inicio = this.pageIndex() * this.pageSize();
    return filas.slice(inicio, inicio + this.pageSize());
  }

  readonly paginaFacturas = computed(() => this.pagina(this.facturasFiltradas()));
  readonly paginaRemisiones = computed(() => this.pagina(this.remisionesBuscadas()));

  cargar(): void {
    if (!this.desde || !this.hasta) return;
    this.cargando.set(true);
    this.servicio.bandeja(this.fecha(this.desde), this.fecha(this.hasta)).subscribe({
      next: (b) => {
        this.bandeja.set(b);
        this.cargando.set(false);
        this.pageIndex.set(0);
      },
      error: (e) => {
        this.cargando.set(false);
        this.snackBar.open(e.error?.mensaje ?? 'No se pudo consultar la bandeja.', 'Cerrar', { duration: 5000 });
      }
    });
  }

  seleccionar(filtro: Filtro): void {
    this.filtro.set(filtro);
    this.pageIndex.set(0);
  }

  cambiarComparacion(valor: FiltroComparacion): void {
    this.comparacion.set(valor);
    this.pageIndex.set(0);
  }

  cambiarTexto(valor: string): void {
    this.texto.set(valor);
    this.pageIndex.set(0);
  }

  cambiarPagina(e: PageEvent): void {
    this.pageIndex.set(e.pageIndex);
    this.pageSize.set(e.pageSize);
  }

  abrir(f: FacturaAutomatica): void {
    this.dialog.open(FacturaProveedorDetalleDialogComponent, {
      data: { facturaId: f.facturaId },
      width: '1100px',
      maxWidth: '96vw',
      autoFocus: 'dialog'
    });
  }

  parametros(): void {
    const actual = this.bandeja()?.configuracion;
    if (!actual) return;
    this.dialog
      .open(ParametrosFacturasProveedorDialogComponent, { data: actual, width: '560px', maxWidth: '96vw' })
      .afterClosed()
      .subscribe((cambio) => cambio && this.cargar());
  }

  etiqueta(estado: EstadoFacturaAutomatica): string {
    return this.etiquetas[estado];
  }

  diferencia(f: FacturaAutomatica): number | null {
    return f.diferenciaSubtotal === null ? null : f.diferenciaSubtotal + (f.diferenciaIva ?? 0);
  }

  claseRemision(r: RemisionSinFactura): string {
    return r.dias > 30 ? 'fp__antiguedad fp__antiguedad--alerta' : 'fp__antiguedad';
  }

  private fecha(d: Date): string {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  }
}
