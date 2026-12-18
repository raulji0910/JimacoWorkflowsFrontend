import { InputMilesDirective } from '../../shared/input-miles.directive';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CajaService } from '../../core/services/caja.service';
import {
  CajaResumen,
  ConceptoCaja,
  ETIQUETA_ESTADO_GIRO,
  ETIQUETA_MOVIMIENTO,
  EstadoGiroCaja,
  Giro,
  GiroResumen,
  GirosPagina,
  HistorialCaja,
  MovimientoCaja,
  TipoMovimientoCaja
} from '../../core/models/caja.model';
import { PaginadorComponent } from '../../shared/paginador.component';
import {
  AccionGiro,
  GiroDetalleDialogComponent,
  LegalizarGiroDialogComponent,
  LegalizarGiroData,
  NuevoGiroDialogComponent,
  BaseGiro,
  ValorCajaDialogComponent,
  ValorDialogData,
  ValorDialogResultado
} from './caja-dialogos';
import { CajaFiltrosComponent, FILTROS_VACIOS, FiltrosCaja, rangoUtc } from './caja-filtros.component';

// Cajas menores (2026-11-27): saldo en tiempo real, giros pendientes, historial y (administrador) configuración.
@Component({
  selector: 'app-caja-detalle',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule, RouterLink, MatButtonModule, MatIconModule, MatTabsModule, MatFormFieldModule,
    MatInputModule, MatSelectModule, MatSlideToggleModule, MatTooltipModule, PaginadorComponent, InputMilesDirective, CajaFiltrosComponent],
  templateUrl: './caja-detalle.component.html',
  styleUrls: ['./caja-detalle.component.scss', './caja-dialogos.scss']
})
export class CajaDetalleComponent implements OnInit {
  private readonly servicio = inject(CajaService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);
  private readonly cajaId = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));

  readonly estados = ETIQUETA_ESTADO_GIRO;
  readonly tipos = ETIQUETA_MOVIMIENTO;
  readonly tamanoPagina = 50;

  // Opciones del segundo filtro de cada pestaña (tipo de movimiento o estado del giro).
  readonly opcionesTipo = (Object.keys(ETIQUETA_MOVIMIENTO) as TipoMovimientoCaja[]).map((t) => ({ valor: t, etiqueta: ETIQUETA_MOVIMIENTO[t] }));
  readonly opcionesPendientes = (['Abierto', 'VueltaPendiente'] as EstadoGiroCaja[]).map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO_GIRO[e] }));
  readonly opcionesEstado = (Object.keys(ETIQUETA_ESTADO_GIRO) as EstadoGiroCaja[]).map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO_GIRO[e] }));

  readonly caja = signal<CajaResumen | null>(null);
  readonly error = signal<string | null>(null);
  readonly pendientes = signal<GirosPagina | null>(null);
  readonly todos = signal<GirosPagina | null>(null);
  readonly historial = signal<HistorialCaja | null>(null);
  readonly conceptos = signal<ConceptoCaja[]>([]);
  readonly cargandoHistorial = signal(false);
  readonly cargandoGiros = signal(false);
  readonly pagina = signal(1);
  readonly paginaGiros = signal(1);
  readonly esAdmin = computed(() => this.caja()?.esAdministrador ?? false);

  // Filtros de cada pestaña (2026-12-03: los tres con la misma barra de búsqueda).
  readonly filtrosPendientes: FiltrosCaja = { ...FILTROS_VACIOS };
  readonly filtrosGiros: FiltrosCaja = { ...FILTROS_VACIOS };
  readonly filtrosHistorial: FiltrosCaja = { ...FILTROS_VACIOS };

  // Configuración
  tope: number | null = 0;
  saldoMinimo: number | null = 0;
  horasCorreccion: number | null = 24;
  nuevoConcepto = '';

  ngOnInit(): void {
    this.recargar();
    this.servicio.conceptos(this.cajaId).subscribe({ next: (c) => this.conceptos.set(c) });
  }

  /** Vuelve a leer saldo, pendientes y (si ya se abrieron) las otras pestañas. */
  recargar(): void {
    this.servicio.obtener(this.cajaId).subscribe({
      next: (c) => {
        this.caja.set(c);
        this.tope = c.tope;
        this.saldoMinimo = c.saldoMinimoAlerta;
        this.horasCorreccion = c.horasCorreccionGirador;
        this.error.set(null);
      },
      error: (e: HttpErrorResponse) => this.error.set(e.error?.mensaje ?? 'No se pudo cargar la caja.')
    });
    this.cargarPendientes();
    if (this.todos() !== null) this.cargarTodos();
    if (this.historial() !== null) this.cargarHistorial();
  }

  cambioPestana(indice: number): void {
    if (indice === 1 && this.todos() === null) this.cargarTodos();
    if (indice === 2 && this.historial() === null) this.cargarHistorial();
  }

  /** Pendientes: todos los que coinciden (no se paginan; son los que hay que mover hoy). */
  cargarPendientes(): void {
    const f = this.filtrosPendientes;
    this.servicio
      .giros(this.cajaId, {
        soloPendientes: true,
        estado: (f.opcion || null) as EstadoGiroCaja | null,
        conceptoId: f.conceptoId,
        texto: f.texto.trim() || null,
        ...rangoUtc(f),
        tamanoPagina: 1000
      })
      .subscribe({ next: (g) => this.pendientes.set(g) });
  }

  cargarTodos(pagina = this.paginaGiros()): void {
    const f = this.filtrosGiros;
    this.paginaGiros.set(pagina);
    this.cargandoGiros.set(true);
    this.servicio
      .giros(this.cajaId, {
        estado: (f.opcion || null) as EstadoGiroCaja | null,
        conceptoId: f.conceptoId,
        texto: f.texto.trim() || null,
        ...rangoUtc(f),
        pagina,
        tamanoPagina: this.tamanoPagina
      })
      .subscribe({
        next: (g) => {
          this.todos.set(g);
          this.cargandoGiros.set(false);
        },
        error: () => this.cargandoGiros.set(false)
      });
  }

  cargarHistorial(pagina = this.pagina()): void {
    const f = this.filtrosHistorial;
    this.pagina.set(pagina);
    this.cargandoHistorial.set(true);
    this.servicio
      .historial(this.cajaId, {
        tipo: (f.opcion || null) as TipoMovimientoCaja | null,
        conceptoId: f.conceptoId,
        texto: f.texto.trim() || null,
        ...rangoUtc(f),
        pagina,
        tamanoPagina: this.tamanoPagina
      })
      .subscribe({
        next: (h) => {
          this.historial.set(h);
          this.cargandoHistorial.set(false);
        },
        error: () => this.cargandoHistorial.set(false)
      });
  }

  /** Hay algún filtro escrito en esa pestaña (para decir "con los filtros" en vez de "no hay"). */
  conFiltros(f: FiltrosCaja): boolean {
    return !!(f.opcion || f.conceptoId || f.desde || f.hasta || f.texto.trim());
  }

  // ---------------- Acciones ----------------

  nuevoGiro(): void {
    const caja = this.caja();
    if (!caja) return;
    this.dialog
      .open(NuevoGiroDialogComponent, { data: { caja, conceptos: this.conceptos() }, width: '640px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((giro?: Giro) => {
        this.servicio.conceptos(this.cajaId).subscribe({ next: (c) => this.conceptos.set(c) });
        if (!giro) return;
        this.avisar(`Giro #${giro.numero} registrado.` + (giro.vueltaPendiente > 0 ? ` Vuelta pendiente: $${this.miles(giro.vueltaPendiente)}.` : ''));
        this.recargar();
        this.verGiro(giro.id);
      });
  }

  recargarCaja(): void {
    const caja = this.caja();
    if (!caja) return;
    this.pedir({
      titulo: 'Recargar la caja',
      descripcion: `Para llegar al tope faltan $${this.miles(caja.faltaParaTope)}.`,
      etiquetaValor: 'Valor que entra a la caja',
      valorInicial: caja.faltaParaTope || null,
      etiquetaNota: 'Nota (opcional)',
      textoBoton: 'Registrar recarga'
    }, (r) => this.servicio.recargar(this.cajaId, r.valor ?? 0, r.nota), 'Recarga registrada.');
  }

  arqueo(): void {
    const caja = this.caja();
    if (!caja) return;
    this.pedir({
      titulo: 'Arqueo de caja',
      descripcion: `Cuenta el efectivo físico. El sistema dice $${this.miles(caja.saldoActual)}; si no cuadra, se registra un ajuste por la diferencia.`,
      etiquetaValor: 'Efectivo contado',
      etiquetaNota: 'Motivo (obligatorio si hay diferencia)',
      textoBoton: 'Registrar arqueo'
    }, (r) => this.servicio.arqueo(this.cajaId, r.valor ?? 0, r.nota), null, (resultado) => {
      const d = (resultado as { diferencia: number }).diferencia;
      this.avisar(d === 0 ? 'La caja cuadra con el sistema.' : `Ajuste registrado por $${this.miles(d)}.`);
    });
  }

  anularMovimiento(m: MovimientoCaja): void {
    this.pedir({
      titulo: `Anular ${this.tipos[m.tipo].toLowerCase()} de $${this.miles(m.valor)}`,
      descripcion: 'El movimiento queda en el historial como anulado y el saldo se corrige.',
      etiquetaNota: 'Motivo de la anulación',
      notaObligatoria: true,
      textoBoton: 'Anular',
      peligro: true
    }, (r) => this.servicio.anularMovimiento(this.cajaId, m.id, r.nota ?? ''), 'Movimiento anulado.');
  }

  verGiro(giroId: number): void {
    this.dialog
      .open(GiroDetalleDialogComponent, { data: { cajaId: this.cajaId, giroId, esAdministrador: this.esAdmin() }, width: '640px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((accion?: AccionGiro) => {
        if (accion) this.accionGiro(giroId, accion);
        // Pudo agregar o quitar soportes: se refresca el conteo de archivos.
        else this.recargar();
      });
  }

  accionGiro(giroId: number, accion: AccionGiro): void {
    const giro = [...(this.pendientes()?.giros ?? []), ...(this.todos()?.giros ?? [])].find((g) => g.id === giroId);
    switch (accion) {
      case 'legalizar':
        this.legalizar(giroId, giro);
        break;
      case 'vuelta':
        this.pedir({
          titulo: `Recibir vuelta del giro #${giro?.numero ?? ''}`,
          descripcion: giro ? `${giro.beneficiario} debe $${this.miles(giro.vueltaPendiente)}.` : undefined,
          etiquetaValor: 'Valor recibido',
          valorInicial: giro ? Math.round(giro.vueltaPendiente) : null,
          etiquetaNota: 'Nota (opcional)',
          textoBoton: 'Registrar vuelta'
        }, (r) => this.servicio.recibirVuelta(this.cajaId, giroId, r.valor ?? 0, r.nota), 'Vuelta registrada.');
        break;
      case 'anular':
        this.pedir({
          titulo: `Anular giro #${giro?.numero ?? ''}`,
          descripcion: 'El efectivo vuelve a la caja y el giro queda anulado en el historial.',
          etiquetaNota: 'Motivo de la anulación',
          notaObligatoria: true,
          textoBoton: 'Anular giro',
          peligro: true
        }, (r) => this.servicio.anularGiro(this.cajaId, giroId, r.nota ?? ''), 'Giro anulado.');
        break;
      case 'corregir':
        this.corregir(giroId);
        break;
    }
  }

  /**
   * 2026-12-03: valores mal ingresados. No se editan movimientos (el PDF firmado y los saldos del historial
   * dejarían de cuadrar): se anula el giro con su motivo y se abre uno nuevo con los mismos datos.
   */
  private corregir(giroId: number): void {
    this.servicio.giro(this.cajaId, giroId).subscribe({
      next: (g) => {
        const base: BaseGiro = {
          numeroAnulado: g.numero,
          beneficiario: g.beneficiario,
          conceptoId: g.ordenesCompra.length ? null : g.concepto.id,
          // Las OC cuya plata no se usó no van en la corrección (se pagan aparte).
          ordenesCompraIds: g.ordenesCompra.filter((o) => !o.liberada).map((o) => o.instanciaDocumentoId),
          nota: g.nota,
          valor: g.valorEntregado
        };
        this.pedir({
          titulo: `Corregir giro #${g.numero}`,
          descripcion: `Se anula el giro #${g.numero} (el efectivo vuelve a la caja) y se abre un giro nuevo con los mismos datos para que pongas el valor correcto.`,
          etiquetaNota: 'Qué estuvo mal (motivo de la anulación)',
          notaObligatoria: true,
          textoBoton: 'Anular y corregir',
          peligro: true
        }, (r) => this.servicio.anularGiro(this.cajaId, giroId, r.nota ?? ''), `Giro #${g.numero} anulado.`,
        () => this.servicio.obtener(this.cajaId).subscribe({
          next: (caja) => {
            this.caja.set(caja);
            this.dialog
              // Sin foco en la persona (ya viene elegida): así no se despliega su lista encima del formulario.
              .open(NuevoGiroDialogComponent, { data: { caja, conceptos: this.conceptos(), base }, width: '640px', maxWidth: '95vw', autoFocus: 'dialog' })
              .afterClosed()
              .subscribe((nuevo?: Giro) => {
                this.recargar();
                if (!nuevo) {
                  this.avisar(`El giro #${g.numero} quedó anulado. Registra el correcto con "Nuevo giro".`);
                  return;
                }
                this.avisar(`Giro #${nuevo.numero} registrado en lugar del #${g.numero}.`);
                this.verGiro(nuevo.id);
              });
          }
        }));
      },
      error: (e: HttpErrorResponse) => this.avisar(e.error?.mensaje ?? 'No se pudo cargar el giro.')
    });
  }

  /**
   * Legalización cuadrada: utilizado + vueltas = girado (si no cuadra, no deja). Un giro de OC con vuelta
   * pendiente se legaliza con lo que de verdad se pagó por cada OC (por eso se carga el giro completo).
   */
  private legalizar(giroId: number, resumen?: GiroResumen): void {
    const abrir = (data: LegalizarGiroData) =>
      this.dialog
        .open(LegalizarGiroDialogComponent, { data, width: '560px', maxWidth: '95vw' })
        .afterClosed()
        .subscribe((giro?: Giro) => {
          if (!giro) return;
          this.avisar(`Giro #${giro.numero} legalizado y cerrado.` + (giro.valorVueltasRecibidas > 0 ? ` Vueltas: $${this.miles(giro.valorVueltasRecibidas)}.` : ''));
          this.recargar();
        });
    if (resumen && resumen.estado === 'Abierto') {
      abrir({ cajaId: this.cajaId, giroId, numero: resumen.numero, beneficiario: resumen.beneficiario, valorEntregado: resumen.valorEntregado });
      return;
    }
    // Giro de OC, o abierto desde el historial (no está en las listas cargadas).
    this.servicio.giro(this.cajaId, giroId).subscribe({
      next: (g) => abrir({
        cajaId: this.cajaId, giroId, numero: g.numero, beneficiario: g.beneficiario.nombre, valorEntregado: g.valorEntregado,
        ordenesCompra: g.estado === 'VueltaPendiente' ? g.ordenesCompra : undefined,
        vueltasRecibidas: g.estado === 'VueltaPendiente' ? g.valorVueltasRecibidas : undefined,
        conceptos: this.conceptos()
      }),
      error: (e: HttpErrorResponse) => this.avisar(e.error?.mensaje ?? 'No se pudo cargar el giro.')
    });
  }

  // ---------------- Configuración ----------------

  guardarConfiguracion(): void {
    const horas = Number(this.horasCorreccion);
    if (!Number.isInteger(horas) || horas < 0 || horas > 720) {
      this.avisar('Las horas para corregir giros van de 0 a 720 (30 días).');
      return;
    }
    this.servicio.actualizar(this.cajaId, this.tope ?? 0, this.saldoMinimo ?? 0, this.caja()?.exigirGiroDesde != null, horas).subscribe({
      next: (c) => {
        this.caja.set(c);
        this.avisar('Configuración guardada.');
      },
      error: (e: HttpErrorResponse) => this.avisar(e.error?.mensaje ?? 'No se pudo guardar.')
    });
  }

  crearConcepto(): void {
    const nombre = this.nuevoConcepto.trim();
    if (!nombre) return;
    this.servicio.crearConcepto(this.cajaId, nombre).subscribe({
      next: (c) => {
        this.conceptos.set([...this.conceptos(), c].sort((a, b) => a.nombre.localeCompare(b.nombre)));
        this.nuevoConcepto = '';
      },
      error: (e: HttpErrorResponse) => this.avisar(e.error?.mensaje ?? 'No se pudo crear el concepto.')
    });
  }

  alternarConcepto(concepto: ConceptoCaja): void {
    this.servicio.actualizarConcepto(this.cajaId, { ...concepto, activo: !concepto.activo }).subscribe({
      next: (c) => this.conceptos.set(this.conceptos().map((x) => (x.id === c.id ? c : x))),
      error: (e: HttpErrorResponse) => this.avisar(e.error?.mensaje ?? 'No se pudo actualizar el concepto.')
    });
  }

  /** Encender/apagar "Exigir giro a las OC" (guarda solo eso: tope y aviso quedan como están guardados). */
  alternarExigirGiro(encender: boolean): void {
    const c = this.caja();
    if (!c) return;
    this.servicio.actualizar(this.cajaId, c.tope, c.saldoMinimoAlerta, encender).subscribe({
      next: (r) => {
        this.caja.set(r);
        this.avisar(encender
          ? 'Encendido: las OC de contado que lleguen desde ahora al paso de entrega exigen giro de la caja.'
          : 'Apagado: las OC de contado se aprueban sin giro de la caja.');
      },
      error: (e: HttpErrorResponse) => {
        this.avisar(e.error?.mensaje ?? 'No se pudo guardar.');
        this.caja.set({ ...c });
      }
    });
  }


  // ---------------- Apoyo ----------------

  /** Abre el diálogo de valor/motivo y, si se acepta, ejecuta la acción. */
  private pedir(
    data: ValorDialogData,
    accion: (r: ValorDialogResultado) => Observable<unknown>,
    exito: string | null,
    alTerminar?: (resultado: unknown) => void
  ): void {
    this.dialog
      .open(ValorCajaDialogComponent, { data, width: '480px', maxWidth: '95vw' })
      .afterClosed()
      .subscribe((r?: ValorDialogResultado) => {
        if (!r) return;
        accion(r).subscribe({
          next: (resultado) => {
            if (exito) this.avisar(exito);
            alTerminar?.(resultado);
            this.recargar();
          },
          error: (e: HttpErrorResponse) => this.avisar(e.error?.mensaje ?? 'No se pudo completar la acción.')
        });
      });
  }

  private avisar(texto: string): void {
    this.snackBar.open(texto, 'Cerrar', { duration: 5000 });
  }

  miles(valor: number): string {
    return Math.round(valor).toLocaleString('es-CO');
  }

}
