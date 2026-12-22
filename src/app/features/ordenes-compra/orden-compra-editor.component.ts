import { Component, DestroyRef, ElementRef, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe, Location, PercentPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CotizacionService } from '../../core/services/cotizacion.service';
import { OrdenCompraService } from '../../core/services/orden-compra.service';
import { ClienteCatalogo, DireccionCliente, ExistenciaBodega, ProductoCatalogo, totalesRenglon } from '../../core/models/cotizacion.model';
import {
  CatalogoOrdenCompra,
  CotizacionParaOc,
  CotizacionParaOcRenglon,
  ETIQUETA_APROBACION,
  GuardarOrdenCompra,
  OrdenCompra,
  UltimaCompra
} from '../../core/models/orden-compra.model';
import { ETIQUETA_ESTADO_COTIZACION } from '../cotizaciones/estado-cotizacion';
import { ConCambiosSinGuardar } from '../../core/guards/cambios-sin-guardar.guard';
import { formatearNumero, leerNumero } from '../../shared/numero-pegado';

interface RenglonEditable {
  clave: number;
  idInventario: number;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  /** Fracción (0.19): se puede cambiar por línea (el proveedor puede facturar con otro IVA). */
  iva: number;
  idBodega: string;
  cantidad: number;
  valorUnitario: number;
  nota: string;
  /** Existencias por bodega (de la búsqueda o del catálogo); null mientras se consultan. */
  existencias: ExistenciaBodega[] | null;
}

/** Una línea pegada desde Excel, ya revisada contra el catálogo de WO. */
interface LineaPegada {
  linea: number;
  codigo: string;
  cantidad: number | null;
  /** null = no vino costo: se usa el de la última compra. */
  valor: number | null;
  producto: ProductoCatalogo | null;
  error: string | null;
  /** Número de la línea de la OC que ya tiene ese producto. */
  repetidoEn: number | null;
}

/** Una línea de la COT en el panel "Traer productos de la cotización". */
interface LineaCotizacion {
  r: CotizacionParaOcRenglon;
  pendiente: number;
  elegida: boolean;
  cantidad: number;
}

type CampoNumero = 'cantidad' | 'valorUnitario';

const BODEGA_PRINCIPAL = 'Uno';
const SEGUNDOS_CREANDO = 5;
const SEGUNDOS_ENTRANDO_AL_FLUJO = 20;
/** Aprobada (o rechazada/devuelta) en el portal y falta que el Sincronizador lo escriba en WO. */
const SEGUNDOS_PENDIENTE_WO = 60;
/** Columnas a las que se llega con las flechas: bodega, cantidad, costo, IVA, nota. */
const COLUMNAS_NAVEGABLES = 5;
const OTRA_OBSERVACION = '__OTRO__';
/** Las tarifas de IVA que se usan en las compras. */
const TARIFAS_IVA = [0, 0.05, 0.19];

// Editor de una orden de compra (2026-12-21): como el de cotizaciones, pero al proveedor y con el costo.
// Puede partir de una COT de WO (trae sus productos con lo que falta por pedir) o ir suelta. Al enviarla,
// el Sincronizador la crea en WO "en espera de aprobación" y en la siguiente pasada la mete al flujo de
// aprobación del portal: por eso NO se usa "Solicitar aprobación" en WO para estas OC.
@Component({
  selector: 'app-orden-compra-editor',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, PercentPipe, FormsModule, RouterLink, MatButtonModule, MatIconModule,
    MatFormFieldModule, MatInputModule, MatSelectModule, MatAutocompleteModule, MatTooltipModule],
  templateUrl: './orden-compra-editor.component.html',
  styleUrls: [
    '../cotizaciones/cotizacion-editor.component.scss',
    '../cotizaciones/cotizacion-editor-tabla.component.scss',
    '../cotizaciones/cotizacion-editor-pegado.component.scss',
    './orden-compra-editor.component.scss'
  ]
})
export class OrdenCompraEditorComponent implements OnInit, OnDestroy, ConCambiosSinGuardar {
  private readonly servicio = inject(OrdenCompraService);
  private readonly catalogoWO = inject(CotizacionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly etiquetas = ETIQUETA_ESTADO_COTIZACION;
  readonly etiquetasAprobacion = ETIQUETA_APROBACION;
  readonly tarifasIva = TARIFAS_IVA;
  readonly otraObservacion = OTRA_OBSERVACION;
  readonly catalogo = signal<CatalogoOrdenCompra | null>(null);
  readonly orden = signal<OrdenCompra | null>(null);
  readonly error = signal<string | null>(null);
  readonly ocupado = signal(false);
  readonly cambios = signal(false);
  readonly confirmandoBorrado = signal(false);
  readonly confirmandoEnvio = signal(false);
  readonly bloqueado = computed(() => this.ocupado() || !this.editable());

  // ---- Encabezado ----
  readonly proveedor = signal<ClienteCatalogo | null>(null);
  readonly direcciones = signal<DireccionCliente[]>([]);
  readonly idDireccion = signal<number | null>(null);
  readonly idFormaPago = signal<number | null>(null);
  readonly cotizacionOrigen = signal<string | null>(null);
  readonly concepto = signal('ORDEN DE COMPRA');
  /** Lo elegido en la lista de OBSERVACIONES (o OTRA_OBSERVACION para escribirla). */
  readonly observacionElegida = signal<string | null>(null);
  readonly observacionLibre = signal('');
  readonly masDatos = signal<Record<number, string>>({});
  readonly masDatosAbierto = signal(false);
  /** Solo los campos que se muestran (lo copiado de la COT, P1/P2, no cuenta). */
  readonly masDatosLlenos = computed(
    () => (this.catalogo()?.camposMasDatos ?? []).filter((c) => !!this.masDatos()[c.numero]?.trim()).length
  );

  readonly observaciones = computed(() =>
    this.observacionElegida() === OTRA_OBSERVACION ? this.observacionLibre().trim().toUpperCase() : (this.observacionElegida() ?? '')
  );

  // ---- Traer de la cotización ----
  textoCotizacion = '';
  readonly cotizacionWO = signal<CotizacionParaOc | null>(null);
  readonly lineasCotizacion = signal<LineaCotizacion[]>([]);
  readonly buscandoCotizacion = signal(false);
  readonly lineasElegidas = computed(() => this.lineasCotizacion().filter((l) => l.elegida && l.cantidad > 0));

  // ---- Renglones ----
  readonly renglones = signal<RenglonEditable[]>([]);
  private siguienteClave = 1;
  readonly textos = signal<Record<string, string>>({});
  /** Última compra de cada producto (pista del costo). */
  readonly ultimasCompras = signal<Map<number, UltimaCompra>>(new Map());

  // ---- Buscar dentro de la OC ----
  readonly filtro = signal('');
  readonly renglonesVisibles = computed(() => {
    const palabras = this.filtro().trim().toUpperCase().split(/\s+/).filter((p) => !!p);
    return this.renglones()
      .map((r, i) => ({ r, n: i + 1 }))
      .filter(({ r }) => palabras.every((p) => `${r.codigo} ${r.descripcion}`.toUpperCase().includes(p)));
  });

  // ---- Cambiar el producto de una línea ----
  readonly cambiandoProducto = signal<number | null>(null);
  textoCambio = '';

  // ---- Pegar desde Excel ----
  readonly pegadoAbierto = signal(false);
  textoPegado = '';
  readonly lineasPegadas = signal<LineaPegada[]>([]);
  readonly revisandoPegado = signal(false);
  readonly modoRepetido = signal<'sumar' | 'nueva'>('sumar');
  readonly pegadasValidas = computed(() => this.lineasPegadas().filter((l) => !l.error));
  readonly hayRepetidas = computed(() => this.pegadasValidas().some((l) => l.repetidoEn != null));

  // ---- Búsquedas ----
  textoProveedor = '';
  textoProducto = '';
  readonly proveedoresEncontrados = signal<ClienteCatalogo[]>([]);
  readonly productosEncontrados = signal<ProductoCatalogo[]>([]);
  readonly buscandoProductos = signal(false);
  private readonly busquedaProveedor$ = new Subject<string>();
  private readonly busquedaProducto$ = new Subject<string>();
  private consulta: ReturnType<typeof setInterval> | null = null;
  private segundosConsulta = 0;

  readonly estado = computed(() => this.orden()?.estado ?? 'Borrador');
  readonly editable = computed(() => this.estado() === 'Borrador' || this.estado() === 'Error');
  readonly nombresBodega = computed(() => new Map((this.catalogo()?.bodegas ?? []).map((b) => [b.idBodega, b.nombre])));
  /** Creada en WO pero todavía sin entrar al flujo de aprobación (lo hace el Sincronizador en su siguiente pasada). */
  readonly entrandoAlFlujo = computed(() => this.estado() === 'Creada' && !this.orden()?.instanciaDocumentoId);

  readonly totales = computed(() => {
    let subtotal = 0;
    let iva = 0;
    let cantidades = 0;
    for (const r of this.renglones()) {
      const t = totalesRenglon(r.cantidad || 0, r.valorUnitario || 0, r.iva);
      subtotal += t.subtotal;
      iva += t.iva;
      cantidades += r.cantidad || 0;
    }
    return { subtotal, iva, total: subtotal + iva, cantidades };
  });

  /** Lo que falta para poder crearla: se muestra antes de enviar (la Api valida lo mismo). */
  readonly faltantes = computed(() => {
    const f: string[] = [];
    if (!this.proveedor()) f.push('el proveedor');
    if (!this.idFormaPago()) f.push('la forma de pago');
    if (!this.observaciones()) f.push('las OBSERVACIONES');
    if (this.renglones().length === 0) f.push('al menos un producto');
    else {
      if (this.renglones().some((r) => !(r.cantidad > 0))) f.push('cantidad en todas las líneas');
      if (this.renglones().some((r) => !(r.valorUnitario > 0))) f.push('costo en todas las líneas');
    }
    return f;
  });

  ngOnInit(): void {
    this.busquedaProveedor$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((texto) => (texto.trim().length < 2 ? of([]) : this.catalogoWO.buscarClientes(texto).pipe(catchError(() => of([]))))),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((lista) => this.proveedoresEncontrados.set(lista));

    this.busquedaProducto$
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap((texto) => {
          if (texto.trim().length < 2) return of([]);
          this.buscandoProductos.set(true);
          return this.catalogoWO.buscarProductos(texto).pipe(catchError(() => of([])));
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((lista) => {
        this.productosEncontrados.set(lista);
        this.buscandoProductos.set(false);
      });

    this.servicio.catalogo().subscribe({
      next: (catalogo) => {
        // Si la OC llegó antes que el catálogo, la observación se vuelve a ubicar (lista u "Otro").
        const actual = this.observaciones();
        this.catalogo.set(catalogo);
        if (actual) this.ponerObservaciones(actual);
      },
      error: (e: HttpErrorResponse) => this.error.set(this.mensaje(e, 'No se pudo cargar el catálogo de World Office.'))
    });

    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (id) this.cargar(id);
  }

  hayCambiosSinGuardar(): boolean {
    return this.cambios() && this.editable();
  }

  ngOnDestroy(): void {
    this.detenerConsulta();
  }

  // ---------------- Carga ----------------

  private cargar(id: number, enSegundoPlano = false): void {
    this.servicio.obtener(id, enSegundoPlano).subscribe({
      next: (o) => this.aplicar(o),
      error: (e: HttpErrorResponse) => {
        if (!enSegundoPlano) this.error.set(this.mensaje(e, 'No se pudo cargar la orden de compra.'));
      }
    });
  }

  private aplicar(o: OrdenCompra): void {
    const antes = this.orden();
    this.orden.set(o);
    this.proveedor.set(o.idTercero ? { idTercero: o.idTercero, identificacion: o.proveedorIdentificacion ?? '', nombre: o.proveedorNombre ?? '', plazo: o.plazoDias } : null);
    this.textoProveedor = o.proveedorNombre ?? '';
    this.idDireccion.set(o.idDireccion);
    this.idFormaPago.set(o.idFormaPago);
    this.cotizacionOrigen.set(o.cotizacionOrigen);
    this.concepto.set(o.concepto ?? this.conceptoPorDefecto(o.cotizacionOrigen));
    this.ponerObservaciones(o.observaciones);
    this.textos.set({});
    const masDatos: Record<number, string> = {};
    for (const [numero, valor] of Object.entries(o.masDatos)) masDatos[Number(numero)] = valor;
    this.masDatos.set(masDatos);
    this.cambiandoProducto.set(null);
    const existenciasPrevias = new Map(this.renglones().map((r) => [r.idInventario, r.existencias]));
    this.renglones.set(
      o.renglones.map((r) => ({
        clave: this.siguienteClave++,
        idInventario: r.idInventario,
        codigo: r.codigo,
        descripcion: r.descripcion,
        unidadMedida: r.unidadMedida,
        iva: r.iva,
        idBodega: r.idBodega,
        cantidad: r.cantidad,
        valorUnitario: r.valorUnitario,
        nota: r.nota ?? '',
        existencias: existenciasPrevias.get(r.idInventario) ?? null
      }))
    );
    if (o.idTercero && this.editable()) this.cargarDirecciones(o.idTercero, false);
    if (!antes || antes.id !== o.id) this.traerUltimasCompras(o.renglones.map((r) => r.idInventario));
    if (this.editable()) this.completarExistencias();
    this.cambios.set(false);
    this.confirmandoEnvio.set(false);

    if (o.estado === 'PorCrear') this.iniciarConsulta(SEGUNDOS_CREANDO);
    else if (o.estado === 'Creada' && !o.instanciaDocumentoId) this.iniciarConsulta(SEGUNDOS_ENTRANDO_AL_FLUJO);
    else if (o.estado === 'Creada' && o.aprobacionEnWO === 'Pendiente') this.iniciarConsulta(SEGUNDOS_PENDIENTE_WO);
    else this.detenerConsulta();

    if (antes?.estado === 'PorCrear' && o.estado === 'Creada')
      this.snackBar.open(`Orden de compra creada en World Office: ${o.prefijoWO} ${o.numeroWO}`, 'Cerrar', { duration: 8000 });
    if (antes && !antes.instanciaDocumentoId && o.instanciaDocumentoId)
      this.snackBar.open('La orden de compra ya entró al flujo de aprobación.', 'Cerrar', { duration: 6000 });
  }

  private ponerObservaciones(valor: string | null): void {
    const sugeridas = this.catalogo()?.observacionesSugeridas ?? [];
    if (!valor) {
      this.observacionElegida.set(null);
      this.observacionLibre.set('');
    } else if (sugeridas.includes(valor) || !this.catalogo()) {
      // Sin catálogo todavía se deja como elegida; si no está en la lista, al llegar el catálogo pasa a "Otro".
      this.observacionElegida.set(valor);
      this.observacionLibre.set('');
    } else {
      this.observacionElegida.set(OTRA_OBSERVACION);
      this.observacionLibre.set(valor);
    }
  }

  /** Las opciones del select: las de siempre y, si la guardada no está entre ellas, también esa. */
  readonly opcionesObservaciones = computed(() => {
    const sugeridas = this.catalogo()?.observacionesSugeridas ?? [];
    const elegida = this.observacionElegida();
    return elegida && elegida !== OTRA_OBSERVACION && !sugeridas.includes(elegida) ? [elegida, ...sugeridas] : sugeridas;
  });

  elegirObservacion(valor: string): void {
    this.observacionElegida.set(valor);
    this.marcarCambio();
    if (valor === OTRA_OBSERVACION) setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('.oc__observacion-libre input')?.focus());
  }

  // ---------------- Proveedor ----------------

  buscarProveedor(texto: string | ClienteCatalogo): void {
    if (typeof texto !== 'string') return;
    this.textoProveedor = texto;
    this.busquedaProveedor$.next(texto);
  }

  elegirProveedor(evento: MatAutocompleteSelectedEvent): void {
    const p = evento.option.value as ClienteCatalogo;
    this.proveedor.set(p);
    this.textoProveedor = p.nombre;
    if (p.idFormaPagoSugerida != null) this.idFormaPago.set(p.idFormaPagoSugerida);
    this.idDireccion.set(null);
    this.cargarDirecciones(p.idTercero, true);
    this.marcarCambio();
  }

  quitarProveedor(): void {
    this.proveedor.set(null);
    this.textoProveedor = '';
    this.direcciones.set([]);
    this.idDireccion.set(null);
    this.marcarCambio();
  }

  private cargarDirecciones(idTercero: number, elegirPrincipal: boolean): void {
    this.catalogoWO.direcciones(idTercero).subscribe((lista) => {
      this.direcciones.set(lista);
      if (elegirPrincipal) this.idDireccion.set(lista.find((d) => d.principal)?.idDireccion ?? lista[0]?.idDireccion ?? null);
    });
  }

  textoDireccion(d: DireccionCliente): string {
    return [d.direccion, d.ciudad].filter((s) => !!s).join(' - ') || `Sucursal ${d.idDireccion}`;
  }

  /** Días de crédito con que se crea en WO (el Vencimiento de cada línea): los del proveedor, o 30. */
  plazoDias(): number {
    const plazo = this.proveedor()?.plazo ?? 0;
    return plazo > 0 ? plazo : 30;
  }

  // ---------------- Cotización de origen ----------------

  private conceptoPorDefecto(cotizacion: string | null): string {
    return cotizacion ? `BASADO EN COTIZACIÓN COT ${cotizacion}` : 'ORDEN DE COMPRA';
  }

  /** El concepto sigue a la COT mientras nadie lo haya escrito a mano (igual que la Api). */
  private cambiarCotizacionOrigen(nueva: string | null): void {
    if (this.concepto().trim() === this.conceptoPorDefecto(this.cotizacionOrigen()) || !this.concepto().trim())
      this.concepto.set(this.conceptoPorDefecto(nueva));
    this.cotizacionOrigen.set(nueva);
    this.marcarCambio();
  }

  traerCotizacion(): void {
    const numero = leerNumero(this.textoCotizacion);
    if (numero == null || numero <= 0) {
      this.snackBar.open('Escribe el número de la cotización (solo el número, ej. 18250).', 'Cerrar', { duration: 4000 });
      return;
    }
    this.buscandoCotizacion.set(true);
    this.servicio.cotizacion(numero, this.orden()?.id ?? null).subscribe({
      next: (cot) => {
        this.buscandoCotizacion.set(false);
        this.cotizacionWO.set(cot);
        const yaEnLaOc = new Set(this.renglones().map((r) => r.idInventario));
        this.lineasCotizacion.set(
          cot.renglones.map((r) => {
            const pendiente = Math.max(0, r.cantidad - r.cantidadEnOrdenesCompra - r.cantidadEnPortal);
            return { r, pendiente, cantidad: pendiente, elegida: pendiente > 0 && r.productoActivo && !yaEnLaOc.has(r.idInventario) };
          })
        );
        if (String(cot.numero) !== this.cotizacionOrigen()) this.cambiarCotizacionOrigen(String(cot.numero));
      },
      error: (e: HttpErrorResponse) => {
        this.buscandoCotizacion.set(false);
        this.snackBar.open(this.mensaje(e, 'No se encontró la cotización.'), 'Cerrar', { duration: 6000 });
      }
    });
  }

  cerrarCotizacion(): void {
    this.cotizacionWO.set(null);
    this.lineasCotizacion.set([]);
  }

  quitarCotizacionOrigen(): void {
    this.cerrarCotizacion();
    this.textoCotizacion = '';
    this.cambiarCotizacionOrigen(null);
  }

  marcarLinea(l: LineaCotizacion, elegida: boolean): void {
    this.lineasCotizacion.update((lista) => lista.map((x) => (x === l ? { ...x, elegida } : x)));
  }

  marcarTodas(elegida: boolean): void {
    this.lineasCotizacion.update((lista) => lista.map((x) => ({ ...x, elegida: elegida && x.r.productoActivo && x.cantidad > 0 })));
  }

  cantidadLinea(l: LineaCotizacion, texto: string): void {
    const cantidad = leerNumero(texto) ?? 0;
    this.lineasCotizacion.update((lista) => lista.map((x) => (x === l ? { ...x, cantidad, elegida: cantidad > 0 && x.r.productoActivo } : x)));
  }

  /** Pasa las líneas marcadas a la OC: cantidad pendiente, costo de la última compra, IVA de la COT. */
  agregarDeCotizacion(): void {
    const elegidas = this.lineasElegidas();
    if (elegidas.length === 0) return;
    const compras = new Map(this.ultimasCompras());
    for (const l of elegidas) if (l.r.ultimaCompra) compras.set(l.r.idInventario, l.r.ultimaCompra);
    this.ultimasCompras.set(compras);
    this.renglones.update((lista) => [
      ...lista,
      ...elegidas.map((l) => ({
        clave: this.siguienteClave++,
        idInventario: l.r.idInventario,
        codigo: l.r.codigo,
        descripcion: l.r.descripcion,
        unidadMedida: l.r.unidadMedida,
        iva: l.r.ultimaCompra?.iva ?? l.r.iva,
        idBodega: BODEGA_PRINCIPAL,
        cantidad: l.cantidad,
        valorUnitario: l.r.ultimaCompra?.valorUnitario ?? 0,
        nota: '',
        existencias: null
      }))
    ]);
    this.completarExistencias();
    this.marcarCambio();
    this.snackBar.open(`${elegidas.length} producto(s) agregado(s) desde la COT ${this.cotizacionWO()?.numero}. Revisa los costos.`, 'Cerrar', { duration: 5000 });
    this.cerrarCotizacion();
  }

  // ---------------- Productos ----------------

  buscarProducto(texto: string | ProductoCatalogo): void {
    if (typeof texto !== 'string') return;
    this.textoProducto = texto;
    this.busquedaProducto$.next(texto);
  }

  agregarProducto(evento: MatAutocompleteSelectedEvent): void {
    const p = evento.option.value as ProductoCatalogo;
    const r = this.nuevoRenglon(p, 1, null);
    this.renglones.update((lista) => [...lista, r]);
    this.textoProducto = '';
    this.limpiarBusquedaProductos();
    evento.option.deselect();
    this.marcarCambio();
    this.proponerCostos([r.clave]);
  }

  /** Bodega principal (donde llega la compra; se puede cambiar). El costo, si no viene, lo propone la última compra. */
  private nuevoRenglon(p: ProductoCatalogo, cantidad: number, costo: number | null): RenglonEditable {
    const compra = this.ultimasCompras().get(p.idInventario);
    return {
      clave: this.siguienteClave++,
      idInventario: p.idInventario,
      codigo: p.codigo,
      descripcion: p.descripcion,
      unidadMedida: p.unidadMedida,
      iva: compra?.iva ?? p.iva,
      idBodega: BODEGA_PRINCIPAL,
      cantidad,
      valorUnitario: costo ?? compra?.valorUnitario ?? 0,
      nota: '',
      existencias: p.existencias
    };
  }

  private limpiarBusquedaProductos(): void {
    this.productosEncontrados.set([]);
    // Sin esto, volver a escribir lo mismo no buscaba (distinctUntilChanged).
    this.busquedaProducto$.next('');
  }

  /**
   * Trae la última compra de esas líneas y, donde el costo sigue en 0, lo pone con ese costo y su IVA
   * (no toca lo que la persona ya escribió).
   */
  private proponerCostos(claves: number[]): void {
    const set = new Set(claves);
    const ids = [...new Set(this.renglones().filter((r) => set.has(r.clave)).map((r) => r.idInventario))];
    if (ids.length === 0) return;
    this.servicio.ultimasCompras(ids).subscribe((lista) => {
      if (lista.length === 0) return;
      const m = new Map(this.ultimasCompras());
      for (const c of lista) m.set(c.idInventario, c);
      this.ultimasCompras.set(m);
      this.renglones.update((rs) =>
        rs.map((r) => {
          const c = m.get(r.idInventario);
          return set.has(r.clave) && c && !r.valorUnitario ? { ...r, valorUnitario: c.valorUnitario, iva: c.iva } : r;
        })
      );
    });
  }

  /** Las líneas sin existencias (guardadas o traídas de la COT) las consultan al catálogo por código. */
  private completarExistencias(): void {
    const codigos = [...new Set(this.renglones().filter((r) => !r.existencias).map((r) => r.codigo))];
    if (codigos.length === 0) return;
    this.catalogoWO.productosPorCodigo(codigos).subscribe({
      next: (productos) => {
        const porId = new Map(productos.map((p) => [p.idInventario, p.existencias]));
        this.renglones.update((rs) => rs.map((r) => (r.existencias ? r : { ...r, existencias: porId.get(r.idInventario) ?? [] })));
      },
      error: () => undefined
    });
  }

  textoExistencias(existencias: ExistenciaBodega[]): string {
    const n = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
    return existencias.length === 0 ? 'Sin existencias' : existencias.map((e) => `${e.bodega}: ${n.format(e.existencia)}`).join(' · ');
  }

  existenciaEnBodega(r: RenglonEditable): number | null {
    if (!r.existencias) return null;
    return r.existencias.find((e) => e.idBodega === r.idBodega)?.existencia ?? 0;
  }

  /** Lo que hay en todas las bodegas (tooltip de la existencia). */
  existenciaTodas(r: RenglonEditable): string {
    return r.existencias ? this.textoExistencias(r.existencias.filter((e) => e.existencia !== 0)) : '';
  }

  // ---------------- Cambiar el producto de una línea ----------------

  empezarCambio(r: RenglonEditable): void {
    this.textoCambio = '';
    this.limpiarBusquedaProductos();
    this.cambiandoProducto.set(r.clave);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('.cot__cambiar input')?.focus());
  }

  buscarCambio(texto: string | ProductoCatalogo): void {
    if (typeof texto !== 'string') return;
    this.textoCambio = texto;
    this.busquedaProducto$.next(texto);
  }

  /** Cambia el producto y conserva cantidad, bodega y nota; el costo pasa al de la última compra del nuevo. */
  cambiarProducto(r: RenglonEditable, evento: MatAutocompleteSelectedEvent): void {
    const p = evento.option.value as ProductoCatalogo;
    this.actualizarRenglon(r, {
      idInventario: p.idInventario,
      codigo: p.codigo,
      descripcion: p.descripcion,
      unidadMedida: p.unidadMedida,
      iva: p.iva,
      valorUnitario: 0,
      existencias: p.existencias
    });
    this.cancelarCambio();
    this.proponerCostos([r.clave]);
  }

  cancelarCambio(): void {
    this.cambiandoProducto.set(null);
    this.textoCambio = '';
    this.limpiarBusquedaProductos();
  }

  // ---------------- Pegar desde Excel ----------------

  abrirPegado(texto = ''): void {
    this.textoPegado = texto;
    this.lineasPegadas.set([]);
    this.pegadoAbierto.set(true);
    if (texto) this.revisarPegado();
    else setTimeout(() => this.host.nativeElement.querySelector<HTMLTextAreaElement>('.cot__pegado-texto')?.focus());
  }

  cerrarPegado(): void {
    this.pegadoAbierto.set(false);
    this.textoPegado = '';
    this.lineasPegadas.set([]);
  }

  cambiarTextoPegado(texto: string): void {
    this.textoPegado = texto;
    this.lineasPegadas.set([]);
  }

  /** Si lo pegado son varias celdas o varias líneas de Excel, se abre "Pegar desde Excel" con eso. */
  alPegar(e: ClipboardEvent): void {
    const texto = e.clipboardData?.getData('text') ?? '';
    if (!/[\t\n]/.test(texto.trim())) return;
    e.preventDefault();
    this.abrirPegado(texto);
  }

  revisarPegado(): void {
    const filas = this.leerPegado(this.textoPegado);
    if (filas.length === 0) {
      this.lineasPegadas.set([]);
      return;
    }
    this.revisandoPegado.set(true);
    this.catalogoWO.productosPorCodigo([...new Set(filas.map((f) => f.codigo).filter((c) => !!c))]).subscribe({
      next: (productos) => {
        this.revisandoPegado.set(false);
        const porCodigo = new Map(productos.map((p) => [p.codigo.trim().toUpperCase(), p]));
        const lineaDe = new Map<number, number>();
        this.renglones().forEach((r, i) => {
          if (!lineaDe.has(r.idInventario)) lineaDe.set(r.idInventario, i + 1);
        });
        this.lineasPegadas.set(
          filas.map((f) => {
            const producto = porCodigo.get(f.codigo.toUpperCase()) ?? null;
            let error: string | null = null;
            if (!f.codigo) error = 'Falta el código';
            else if (!producto) error = 'El código no existe en World Office o está inactivo';
            else if (f.cantidad == null || f.cantidad <= 0) error = f.textoCantidad ? `Cantidad inválida: "${f.textoCantidad}"` : 'Falta la cantidad';
            else if (f.textoValor && (f.valor == null || f.valor < 0)) error = `Costo inválido: "${f.textoValor}"`;
            return {
              linea: f.linea, codigo: f.codigo, cantidad: f.cantidad, valor: f.valor, producto, error,
              repetidoEn: producto ? (lineaDe.get(producto.idInventario) ?? null) : null
            };
          })
        );
        // La última compra de lo pegado: es el costo que se toma si no vino en el pegado.
        this.traerUltimasCompras(productos.map((p) => p.idInventario));
      },
      error: (e: HttpErrorResponse) => {
        this.revisandoPegado.set(false);
        this.snackBar.open(this.mensaje(e, 'No se pudieron revisar los códigos.'), 'Cerrar', { duration: 5000 });
      }
    });
  }

  /** Columnas Código · Cantidad · Costo, separadas por tabulador (Excel) o punto y coma. */
  private leerPegado(texto: string) {
    const lineas = texto.replace(/\r/g, '').split('\n');
    const separador = lineas.some((l) => l.includes('\t')) ? '\t' : lineas.some((l) => l.includes(';')) ? ';' : '\t';
    const filas: { linea: number; codigo: string; cantidad: number | null; valor: number | null; textoCantidad: string; textoValor: string }[] = [];
    lineas.forEach((l, i) => {
      if (!l.trim()) return;
      const [codigo = '', textoCantidad = '', textoValor = ''] = l.split(separador).map((c) => c.trim());
      const cantidad = leerNumero(textoCantidad);
      // Una fila de títulos ("Código  Cantidad  Costo") al comienzo no es un producto.
      if (filas.length === 0 && cantidad == null && /[a-z]/i.test(textoCantidad)) return;
      filas.push({ linea: i + 1, codigo, cantidad, valor: textoValor ? leerNumero(textoValor) : null, textoCantidad, textoValor });
    });
    return filas;
  }

  agregarPegado(): void {
    const validas = this.pegadasValidas();
    if (validas.length === 0) return;
    const sumar = this.modoRepetido() === 'sumar';
    const nuevas: number[] = [];
    this.renglones.update((lista) => {
      const nueva = [...lista];
      for (const l of validas) {
        const p = l.producto!;
        const existente = sumar ? nueva.findIndex((r) => r.idInventario === p.idInventario) : -1;
        if (existente >= 0) {
          const r = nueva[existente];
          nueva[existente] = { ...r, cantidad: (r.cantidad || 0) + l.cantidad!, valorUnitario: l.valor ?? r.valorUnitario };
        } else {
          const r = this.nuevoRenglon(p, l.cantidad!, l.valor);
          nuevas.push(r.clave);
          nueva.push(r);
        }
      }
      return nueva;
    });
    this.marcarCambio();
    this.proponerCostos(nuevas);
    const omitidas = this.lineasPegadas().length - validas.length;
    this.snackBar.open(
      `${validas.length} línea(s) agregada(s)${omitidas ? `; ${omitidas} con error no se agregaron` : ''}. Revisa los costos.`, 'Cerrar', { duration: 5000 });
    this.cerrarPegado();
  }

  /** El costo que se tomaría para una línea pegada sin costo (última compra), o null. */
  costoPropuesto(l: LineaPegada): number | null {
    return l.producto ? (this.ultimasCompras().get(l.producto.idInventario)?.valorUnitario ?? null) : null;
  }

  private traerUltimasCompras(ids: number[]): void {
    const faltan = [...new Set(ids)].filter((id) => !this.ultimasCompras().has(id));
    if (faltan.length === 0) return;
    this.servicio.ultimasCompras(faltan).subscribe((lista) => {
      const m = new Map(this.ultimasCompras());
      for (const c of lista) m.set(c.idInventario, c);
      this.ultimasCompras.set(m);
    });
  }

  ultimaCompra(r: RenglonEditable): UltimaCompra | null {
    return this.ultimasCompras().get(r.idInventario) ?? null;
  }

  textoUltimaCompra(c: UltimaCompra): string {
    const fecha = new Date(c.fecha).toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: '2-digit' });
    return `OC ${c.numeroOC} · ${fecha} · ${c.proveedor}`;
  }

  // ---------------- Números ----------------

  textoNumero(r: RenglonEditable, campo: CampoNumero): string {
    return this.textos()[`${r.clave}-${campo}`] ?? formatearNumero(r[campo]);
  }

  escribirNumero(r: RenglonEditable, campo: CampoNumero, texto: string): void {
    this.textos.update((t) => ({ ...t, [`${r.clave}-${campo}`]: texto }));
    this.actualizarRenglon(r, { [campo]: leerNumero(texto) ?? 0 });
  }

  soltarNumero(r: RenglonEditable, campo: CampoNumero): void {
    const clave = `${r.clave}-${campo}`;
    this.textos.update((t) => Object.fromEntries(Object.entries(t).filter(([k]) => k !== clave)));
  }

  numeroInvalido(r: RenglonEditable, campo: CampoNumero): boolean {
    const texto = this.textos()[`${r.clave}-${campo}`];
    return texto != null && texto.trim() !== '' && leerNumero(texto) == null;
  }

  formatear(valor: number): string {
    return formatearNumero(valor);
  }

  /** Mismo manejo de flechas que en cotizaciones (ver CotizacionEditorComponent.navegar). */
  navegar(e: KeyboardEvent): void {
    const el = e.target as HTMLElement;
    if (el.dataset['fila'] == null || el.dataset['col'] == null) return;
    const fila = Number(el.dataset['fila']);
    const col = Number(el.dataset['col']);
    const input = el instanceof HTMLInputElement ? el : null;
    if (input && e.key === 'F2') {
      e.preventDefault();
      input.setSelectionRange(input.value.length, input.value.length);
      return;
    }
    const inicio = input?.selectionStart ?? 0;
    const fin = input?.selectionEnd ?? 0;
    const largo = input?.value.length ?? 0;
    const todoSeleccionado = !input || (inicio === 0 && fin === largo);

    let destino: [number, number] | null = null;
    if (e.key === 'ArrowLeft' && (todoSeleccionado || (inicio === 0 && fin === 0))) destino = [fila, col - 1];
    else if (e.key === 'ArrowRight' && (todoSeleccionado || inicio === largo)) destino = [fila, col + 1];
    else if (e.key === 'ArrowUp' && input) destino = [fila - 1, col];
    else if ((e.key === 'ArrowDown' && input) || e.key === 'Enter') destino = [fila + 1, col];
    if (!destino) return;

    let [f, c] = destino;
    if (c < 0) [f, c] = [f - 1, COLUMNAS_NAVEGABLES - 1];
    if (c >= COLUMNAS_NAVEGABLES) [f, c] = [f + 1, 0];
    const objetivo = this.host.nativeElement.querySelector<HTMLElement>(`[data-fila="${f}"][data-col="${c}"]`);
    e.preventDefault();
    if (!objetivo) {
      if (e.key === 'Enter' || e.key === 'ArrowDown') this.host.nativeElement.querySelector<HTMLInputElement>('.cot__buscar-producto input')?.focus();
      return;
    }
    objetivo.focus();
    if (objetivo instanceof HTMLInputElement) objetivo.select();
  }

  actualizarRenglon(r: RenglonEditable, cambios: Partial<RenglonEditable>): void {
    this.renglones.update((lista) => lista.map((x) => (x.clave === r.clave ? { ...x, ...cambios } : x)));
    this.marcarCambio();
  }

  quitarRenglon(r: RenglonEditable): void {
    if (this.cambiandoProducto() === r.clave) this.cancelarCambio();
    this.renglones.update((lista) => lista.filter((x) => x.clave !== r.clave));
    this.marcarCambio();
  }

  totalRenglon(r: RenglonEditable): number {
    return totalesRenglon(r.cantidad || 0, r.valorUnitario || 0, r.iva).total;
  }

  cambiarMasDato(numero: number, valor: string): void {
    this.masDatos.update((m) => ({ ...m, [numero]: valor }));
    this.marcarCambio();
  }

  marcarCambio(): void {
    this.cambios.set(true);
    this.confirmandoEnvio.set(false);
  }

  // ---------------- Acciones ----------------

  guardar(): void {
    this.ocupado.set(true);
    this.guardar$().subscribe({
      next: (o) => {
        this.ocupado.set(false);
        this.despuesDeGuardar(o);
        this.snackBar.open('Borrador guardado.', 'Cerrar', { duration: 3000 });
      },
      error: (e: HttpErrorResponse) => this.fallo(e, 'No se pudo guardar la orden de compra.')
    });
  }

  /** Primer clic: muestra la advertencia; el envío real es con "Sí, crear y enviar a aprobación". */
  pedirEnvio(): void {
    this.error.set(null);
    this.confirmandoEnvio.set(true);
    setTimeout(() => this.host.nativeElement.querySelector('.oc__confirmar')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }

  enviar(): void {
    this.ocupado.set(true);
    this.guardar$()
      .pipe(
        switchMap((o) => {
          this.despuesDeGuardar(o);
          return this.servicio.enviar(o.id);
        })
      )
      .subscribe({
        next: (o) => {
          this.ocupado.set(false);
          this.aplicar(o);
          this.snackBar.open('Enviada. World Office le asignará el número en menos de un minuto.', 'Cerrar', { duration: 6000 });
        },
        error: (e: HttpErrorResponse) => {
          this.confirmandoEnvio.set(false);
          this.fallo(e, 'No se pudo enviar la orden de compra.');
        }
      });
  }

  copiar(): void {
    const id = this.orden()?.id;
    if (!id) return;
    this.servicio.copiar(id).subscribe({
      next: (o) => {
        this.router.navigate(['/ordenes-compra', o.id]).then(() => this.aplicar(o));
        this.snackBar.open('Copia creada como borrador nuevo.', 'Cerrar', { duration: 4000 });
      },
      error: (e: HttpErrorResponse) => this.fallo(e, 'No se pudo copiar la orden de compra.')
    });
  }

  eliminar(): void {
    const id = this.orden()?.id;
    if (!id) return;
    if (!this.confirmandoBorrado()) {
      this.confirmandoBorrado.set(true);
      return;
    }
    this.servicio.eliminar(id).subscribe({
      next: () => {
        this.cambios.set(false);
        this.router.navigate(['/ordenes-compra']);
      },
      error: (e: HttpErrorResponse) => this.fallo(e, 'No se pudo borrar la orden de compra.')
    });
  }

  private guardar$(): Observable<OrdenCompra> {
    this.error.set(null);
    this.confirmandoBorrado.set(false);
    const dto = this.armarDto();
    const id = this.orden()?.id;
    return id ? this.servicio.actualizar(id, dto) : this.servicio.crear(dto);
  }

  private despuesDeGuardar(o: OrdenCompra): void {
    const eraNueva = !this.orden();
    this.aplicar(o);
    if (eraNueva) this.location.replaceState(`/ordenes-compra/${o.id}`);
  }

  private armarDto(): GuardarOrdenCompra {
    const masDatos: Record<number, string> = {};
    for (const [numero, valor] of Object.entries(this.masDatos())) if (valor?.trim()) masDatos[Number(numero)] = valor.trim();
    return {
      idTercero: this.proveedor()?.idTercero ?? null,
      idDireccion: this.idDireccion(),
      idFormaPago: this.idFormaPago(),
      cotizacionOrigen: this.cotizacionOrigen(),
      concepto: this.concepto().trim() || null,
      observaciones: this.observaciones() || null,
      masDatos,
      renglones: this.renglones().map((r) => ({
        idInventario: r.idInventario,
        idBodega: r.idBodega,
        cantidad: Number(r.cantidad) || 0,
        valorUnitario: Number(r.valorUnitario) || 0,
        iva: r.iva,
        nota: r.nota.trim() || null
      }))
    };
  }

  // ---------------- Consulta automática ----------------

  private iniciarConsulta(segundos: number): void {
    if (this.consulta && this.segundosConsulta === segundos) return;
    this.detenerConsulta();
    this.segundosConsulta = segundos;
    this.consulta = setInterval(() => {
      const id = this.orden()?.id;
      if (id) this.cargar(id, true);
    }, segundos * 1000);
  }

  private detenerConsulta(): void {
    if (this.consulta) clearInterval(this.consulta);
    this.consulta = null;
    this.segundosConsulta = 0;
  }

  // ---------------- Apoyo ----------------

  private fallo(e: HttpErrorResponse, porDefecto: string): void {
    this.ocupado.set(false);
    this.error.set(this.mensaje(e, porDefecto));
  }

  private mensaje(e: HttpErrorResponse, porDefecto: string): string {
    return e.error?.mensaje ?? porDefecto;
  }

  nombreProveedor = (c: ClienteCatalogo | string | null): string => (typeof c === 'string' ? c : (c?.nombre ?? ''));

  readonly sinTexto = (): string => '';
}
