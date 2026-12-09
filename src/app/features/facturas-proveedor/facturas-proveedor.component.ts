import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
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
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSortModule, Sort } from '@angular/material/sort';
import { ActivatedRoute, Router } from '@angular/router';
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
import { AprobarFacturasDialogComponent } from './aprobar-facturas-dialog.component';
import { CrearGastosDialogComponent } from './crear-gastos-dialog.component';
import { CargaDianDialogComponent } from '../conciliacion/carga-dian-dialog.component';
import { RemisionDetalleDialogComponent } from './remision-detalle-dialog.component';

type Filtro = EstadoFacturaAutomatica | 'RemisionesSinFactura' | 'Aprobadas';
const ESTADOS_APROBADAS: EstadoFacturaAutomatica[] = ['PorCrear', 'CreadaEnWO', 'ErrorCreacion'];
type FiltroComparacion = 'Todas' | ResultadoComparacion;
type FiltroAprobadas = 'Todas' | 'PorCrear' | 'CreadaEnWO' | 'ErrorCreacion';
const sinOrden: Sort = { active: '', direction: '' };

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
    MatTooltipModule,
    MatCheckboxModule,
    MatSortModule
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PaginadorEs }],
  templateUrl: './facturas-proveedor.component.html',
  styleUrl: './facturas-proveedor.component.scss'
})
export class FacturasProveedorComponent implements OnInit {
  private readonly servicio = inject(FacturasProveedorService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly auth = inject(AuthService);
  readonly esAdmin = this.auth.esAdmin();
  // Fase 2: Contabilidad aprueba y el Sincronizador graba la FCJ en WO.
  readonly puedeAprobar = this.auth.puedeContabilizarFacturasProveedor();
  private refresco: ReturnType<typeof setTimeout> | null = null;
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  // Desde Administración → "Config. de facturas de proveedor" se llega con ?parametros=1: abre los parámetros.
  private abrirParametrosAlCargar = this.ruta.snapshot.queryParamMap.has('parametros');

  readonly columnasFacturas = ['fecha', 'proveedor', 'factura', 'remisiones', 'retenciones', 'neto', 'estado'];
  readonly columnasRemisiones = ['fecha', 'dias', 'proveedor', 'rpj', 'oc', 'valor'];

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
  readonly seleccion = signal<Set<number>>(new Set());
  // Orden por clic en los encabezados (por tabla) y filtro por estado dentro de "Aprobadas".
  readonly ordenFacturas = signal<Sort>(sinOrden);
  readonly ordenRemisiones = signal<Sort>(sinOrden);
  readonly subAprobadas = signal<FiltroAprobadas>('Todas');
  readonly opcionesAprobadas: { valor: FiltroAprobadas; titulo: string }[] = [
    { valor: 'Todas', titulo: 'Todas' },
    { valor: 'PorCrear', titulo: 'Por crear' },
    { valor: 'CreadaEnWO', titulo: 'Creadas en WO' },
    { valor: 'ErrorCreacion', titulo: 'Con error' }
  ];

  readonly crearActivo = computed(() => this.bandeja()?.configuracion.crearEnWorldOffice ?? false);
  readonly prefijo = computed(() => this.bandeja()?.configuracion.prefijoFacturaCompra ?? '');
  // La casilla de selección en "Listas" (FCJ desde remisión) y en "Manuales" (FCJ de gasto), para quien aprueba y con la
  // creación encendida.
  readonly seleccionable = computed(() => (this.filtro() === 'Lista' || this.filtro() === 'Manual') && this.puedeAprobar && this.crearActivo());
  // Máximo de facturas de gasto por diálogo (la API calcula hasta 100 a la vez).
  readonly maximoGastos = 100;
  readonly columnasVisibles = computed(() => (this.seleccionable() ? ['seleccion', ...this.columnasFacturas] : this.columnasFacturas));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.refresco && clearTimeout(this.refresco));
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
        filtro: 'Aprobadas',
        titulo: 'Aprobadas',
        icono: 'cloud_done',
        cantidad: f.filter((x) => ESTADOS_APROBADAS.includes(x.estado)).length,
        ayuda: contar('ErrorCreacion') ? `${contar('ErrorCreacion')} con error en WO` : 'Por crear o ya creadas en WO'
      },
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
    const filas =
      filtro === 'Aprobadas'
        ? this.facturasBuscadas().filter(
            (f) => ESTADOS_APROBADAS.includes(f.estado) && (this.subAprobadas() === 'Todas' || f.estado === this.subAprobadas())
          )
        : this.facturasBuscadas().filter(
            (f) => f.estado === filtro && (filtro !== 'Registrada' || this.comparacion() === 'Todas' || f.comparacion === this.comparacion())
          );
    return ordenar(filas, this.ordenFacturas(), (f, campo) => {
      switch (campo) {
        case 'fecha': return f.fechaEmision;
        case 'proveedor': return f.nombreProveedor.toLowerCase();
        case 'factura': return f.total;
        case 'retenciones': return (f.reteFuente ?? 0) + (f.reteIca ?? 0);
        case 'neto': return f.netoAPagar ?? -1;
        case 'estado': return this.etiquetas[f.estado];
        default: return null;
      }
    });
  });

  readonly totalFilas = computed(() =>
    this.filtro() === 'RemisionesSinFactura' ? this.remisionesBuscadas().length : this.facturasFiltradas().length
  );

  private pagina<T>(filas: T[]): T[] {
    const inicio = this.pageIndex() * this.pageSize();
    return filas.slice(inicio, inicio + this.pageSize());
  }

  readonly paginaFacturas = computed(() => this.pagina(this.facturasFiltradas()));
  private readonly remisionesOrdenadas = computed(() =>
    ordenar(this.remisionesBuscadas(), this.ordenRemisiones(), (r, campo) => {
      switch (campo) {
        case 'fecha': return r.fecha;
        case 'dias': return r.dias;
        case 'proveedor': return r.nombreProveedor.toLowerCase();
        case 'rpj': return r.numero;
        case 'valor': return r.subtotal + r.iva;
        default: return null;
      }
    })
  );
  readonly paginaRemisiones = computed(() => this.pagina(this.remisionesOrdenadas()));

  readonly conteoAprobadas = computed(() => {
    const a = this.facturasBuscadas().filter((f) => ESTADOS_APROBADAS.includes(f.estado));
    return {
      Todas: a.length,
      PorCrear: a.filter((f) => f.estado === 'PorCrear').length,
      CreadaEnWO: a.filter((f) => f.estado === 'CreadaEnWO').length,
      ErrorCreacion: a.filter((f) => f.estado === 'ErrorCreacion').length
    } as Record<FiltroAprobadas, number>;
  });

  ordenar(tabla: 'facturas' | 'remisiones', orden: Sort): void {
    (tabla === 'facturas' ? this.ordenFacturas : this.ordenRemisiones).set(orden);
    this.pageIndex.set(0);
  }

  cambiarSubAprobadas(valor: FiltroAprobadas): void {
    this.subAprobadas.set(valor);
    this.pageIndex.set(0);
  }

  /** Elige TODAS las facturas del filtro actual (todas las páginas), no solo las visibles. */
  elegirTodasFiltradas(): void {
    this.seleccion.set(new Set(this.facturasFiltradas().map((f) => f.facturaId)));
  }

  limpiarSeleccion(): void {
    this.seleccion.set(new Set());
  }

  cargar(silencioso = false): void {
    if (!this.desde || !this.hasta) return;
    if (!silencioso) this.pageIndex.set(0);
    this.cargando.set(true);
    this.servicio.bandeja(this.fecha(this.desde), this.fecha(this.hasta)).subscribe({
      next: (b) => {
        this.bandeja.set(b);
        this.cargando.set(false);
        if (this.abrirParametrosAlCargar && this.esAdmin) {
          this.abrirParametrosAlCargar = false;
          this.router.navigate([], { queryParams: {}, replaceUrl: true });
          this.parametros();
        }
        this.seleccion.set(new Set());
        // Mientras haya aprobadas esperando al Sincronizador (corre cada minuto), se vuelve a consultar sola.
        if (this.refresco) clearTimeout(this.refresco);
        if (b.facturas.some((f) => f.estado === 'PorCrear')) this.refresco = setTimeout(() => this.cargar(true), 20000);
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
    this.seleccion.set(new Set()); // la selección es de una sola bandeja (Listas o Manuales)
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
    this.dialog
      .open(FacturaProveedorDetalleDialogComponent, {
        data: { facturaId: f.facturaId, puedeAprobar: this.puedeAprobar, crearActivo: this.crearActivo(), prefijo: this.prefijo() },
        width: '1100px',
        maxWidth: '96vw',
        autoFocus: 'dialog'
      })
      .afterClosed()
      .subscribe((cambio) => cambio && this.cargar(true));
  }

  /** Detalle de una RPJ sin factura; si ahí se elige una factura del proveedor, se abre su detalle. */
  abrirRemision(r: RemisionSinFactura): void {
    this.dialog
      .open(RemisionDetalleDialogComponent, { data: { idAsientoContable: r.idAsientoContable }, width: '1100px', maxWidth: '96vw', autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((facturaId?: number) => {
        const f = facturaId ? this.bandeja()?.facturas.find((x) => x.facturaId === facturaId) : undefined;
        if (f) this.abrir(f);
      });
  }

  // ---- Selección y aprobación en bloque (solo "Listas") ----
  seleccionada(f: FacturaAutomatica): boolean {
    return this.seleccion().has(f.facturaId);
  }

  alternar(f: FacturaAutomatica): void {
    const s = new Set(this.seleccion());
    if (s.has(f.facturaId)) s.delete(f.facturaId);
    else s.add(f.facturaId);
    this.seleccion.set(s);
  }

  readonly todasPagina = computed(() => {
    const pagina = this.paginaFacturas();
    return pagina.length > 0 && pagina.every((f) => this.seleccion().has(f.facturaId));
  });

  alternarPagina(): void {
    const s = new Set(this.seleccion());
    const pagina = this.paginaFacturas();
    if (this.todasPagina()) pagina.forEach((f) => s.delete(f.facturaId));
    else pagina.forEach((f) => s.add(f.facturaId));
    this.seleccion.set(s);
  }

  aprobarSeleccion(): void {
    const facturas = this.facturasFiltradas().filter((f) => this.seleccion().has(f.facturaId));
    if (!facturas.length) return;
    this.dialog
      .open(AprobarFacturasDialogComponent, { data: { facturas, prefijo: this.prefijo() }, width: '640px', maxWidth: '96vw' })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        const texto = r.rechazadas.length
          ? `${r.aprobadas} aprobada(s). No se aprobaron: ${r.rechazadas.join(' · ')}`
          : `${r.aprobadas} factura(s) aprobada(s). El Sincronizador las graba en WO en el próximo minuto.`;
        this.snackBar.open(texto, 'Cerrar', { duration: r.rechazadas.length ? 12000 : 6000 });
        this.cargar(true);
      });
  }

  /** FCJ de gasto: las "Manuales" elegidas, con cuenta por renglón de IVA y forma de pago. */
  crearGastos(): void {
    const facturas = this.facturasFiltradas().filter((f) => this.seleccion().has(f.facturaId));
    if (!facturas.length || facturas.length > this.maximoGastos) return;
    this.dialog
      .open(CrearGastosDialogComponent, { data: { facturas, prefijo: this.prefijo() }, width: '1000px', maxWidth: '96vw', autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((r) => {
        if (!r) return;
        const texto = r.rechazadas.length
          ? `${r.aprobadas} aprobada(s). No se aprobaron: ${r.rechazadas.join(' · ')}`
          : `${r.aprobadas} factura(s) de gasto aprobada(s). El Sincronizador las graba en WO en el próximo minuto.`;
        this.snackBar.open(texto, 'Cerrar', { duration: r.rechazadas.length ? 12000 : 6000 });
        this.cargar(true);
      });
  }

  /** Mismo cargue de Conciliación (misma tabla de XML; lo repetido se descarta por CUFE). */
  abrirCargaDian(): void {
    this.dialog
      .open(CargaDianDialogComponent, { width: '56rem', maxWidth: '95vw', disableClose: true, autoFocus: 'dialog' })
      .afterClosed()
      .subscribe((hayNuevas) => hayNuevas && this.cargar(true));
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

/** Orden estable por la columna elegida; sin orden deja el de la API (más recientes primero). */
function ordenar<T>(filas: T[], orden: Sort, valor: (fila: T, campo: string) => string | number | null): T[] {
  if (!orden.active || !orden.direction) return filas;
  const signo = orden.direction === 'asc' ? 1 : -1;
  return [...filas].sort((a, b) => {
    const va = valor(a, orden.active);
    const vb = valor(b, orden.active);
    if (va === vb) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    return (va < vb ? -1 : 1) * signo;
  });
}
