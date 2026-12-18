import { Component, EventEmitter, Input, OnInit, Output, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { CajaService } from '../../core/services/caja.service';
import { InputMilesDirective } from '../../shared/input-miles.directive';
import {
  AdjuntoGiro,
  Beneficiario,
  CajaResumen,
  ConceptoCaja,
  ETIQUETA_ESTADO_GIRO,
  ETIQUETA_MOVIMIENTO,
  Giro,
  OrdenCompraGiro,
  OrdenCompraPendientePago
} from '../../core/models/caja.model';

/** Minúsculas, sin tildes, sin puntos de miles ni espacios repetidos (para buscar). */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(\d)[.,](?=\d{3}(\D|$))/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function mensaje(e: HttpErrorResponse, porDefecto: string): string {
  return e.error?.mensaje ?? porDefecto;
}

/** Abre un PDF/archivo en otra pestaña; la pestaña se abre dentro del clic (Safari bloquea window.open después de una espera). */
export function abrirEnPestana(peticion: import('rxjs').Observable<Blob>, alFallar: () => void): void {
  const ventana = window.open('', '_blank');
  peticion.subscribe({
    next: (blob) => {
      const url = URL.createObjectURL(blob);
      if (ventana) ventana.location.href = url;
      else window.location.href = url;
    },
    error: () => {
      ventana?.close();
      alFallar();
    }
  });
}

/** Fotos, PDF, Word y Excel: lo mismo que acepta el servidor. */
export const TIPOS_ARCHIVO_CAJA = 'image/*,application/pdf,.doc,.docx,.xls,.xlsx';
export const MAXIMO_ARCHIVOS_CAJA = 10;
const MAXIMO_BYTES_ARCHIVO = 15_000_000;
/** Por carga: el nginx del frontend corta las peticiones de más de 60 MB. */
const MAXIMO_BYTES_CARGA = 50_000_000;

/**
 * Varias fotos y/o archivos (2026-12-03): se pueden agregar de a uno o varios a la vez (en el celular
 * abre la cámara o la galería) y quitar antes de guardar.
 */
@Component({
  selector: 'app-selector-archivos',
  standalone: true,
  imports: [MatButtonModule, MatIconModule],
  template: `
    <div class="dlg__archivos">
      <button mat-stroked-button type="button" (click)="selector.click()" [disabled]="archivos.length >= maximo">
        <mat-icon>add_a_photo</mat-icon> {{ etiqueta }}
      </button>
      <input #selector type="file" [accept]="tipos" multiple hidden (change)="agregar($event)" />
      @for (a of archivos; track a; let i = $index) {
        <div class="dlg__archivo-elegido">
          <mat-icon>{{ a.type.startsWith('image/') ? 'image' : 'description' }}</mat-icon>
          <span class="dlg__crece dlg__nombre-archivo">{{ a.name }}</span>
          <span class="dlg__tenue dlg__tamano">{{ tamano(a.size) }}</span>
          <button mat-icon-button type="button" (click)="quitar(i)" [attr.aria-label]="'Quitar ' + a.name"><mat-icon>close</mat-icon></button>
        </div>
      } @empty {
        <span class="dlg__tenue">{{ ayuda }}</span>
      }
      @if (aviso()) {
        <p class="dlg__error-campo">{{ aviso() }}</p>
      }
    </div>
  `,
  styleUrl: './caja-dialogos.scss'
})
export class SelectorArchivosComponent {
  @Input() archivos: File[] = [];
  @Output() readonly archivosChange = new EventEmitter<File[]>();
  @Input() etiqueta = 'Agregar fotos o archivos';
  @Input() ayuda = 'Fotos, PDF, Word o Excel · hasta 10 archivos (15 MB cada uno, 50 MB en total)';
  readonly tipos = TIPOS_ARCHIVO_CAJA;
  readonly maximo = MAXIMO_ARCHIVOS_CAJA;
  readonly aviso = signal<string | null>(null);

  agregar(evento: Event): void {
    const campo = evento.target as HTMLInputElement;
    const nuevos = Array.from(campo.files ?? []);
    campo.value = ''; // permite volver a elegir el mismo archivo
    const pesados = nuevos.filter((a) => a.size > MAXIMO_BYTES_ARCHIVO).map((a) => a.name);
    const lista = [...this.archivos];
    const sinCupo: string[] = [];
    let total = lista.reduce((s, a) => s + a.size, 0);
    for (const a of nuevos.filter((x) => x.size > 0 && x.size <= MAXIMO_BYTES_ARCHIVO)) {
      if (lista.length >= this.maximo || total + a.size > MAXIMO_BYTES_CARGA) {
        sinCupo.push(a.name);
        continue;
      }
      lista.push(a);
      total += a.size;
    }
    this.aviso.set(
      pesados.length ? `Pesan más de 15 MB y no se agregaron: ${pesados.join(', ')}.`
        : sinCupo.length ? `No caben en esta carga (máx. ${this.maximo} archivos y 50 MB): ${sinCupo.join(', ')}. Súbelos después.` : null);
    this.archivos = lista;
    this.archivosChange.emit(this.archivos);
  }

  quitar(indice: number): void {
    this.archivos = this.archivos.filter((_, i) => i !== indice);
    this.aviso.set(null);
    this.archivosChange.emit(this.archivos);
  }

  tamano(bytes: number): string {
    return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
  }
}

// =====================================================================================
// Nuevo giro
// =====================================================================================

export interface NuevoGiroData {
  caja: CajaResumen;
  conceptos: ConceptoCaja[];
  /** "Corregir giro": datos del giro anulado para registrarlo de nuevo (solo cambia el valor). */
  base?: BaseGiro;
}

export interface BaseGiro {
  numeroAnulado: number;
  beneficiario: Beneficiario;
  conceptoId: number | null;
  ordenesCompraIds: number[];
  nota: string | null;
  valor: number;
}

@Component({
  selector: 'app-nuevo-giro-dialog',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule,
    MatIconModule, MatCheckboxModule, MatAutocompleteModule, MatButtonToggleModule, InputMilesDirective],
  template: `
    <h2 mat-dialog-title>Nuevo giro — {{ data.caja.nombre }}</h2>
    <mat-dialog-content class="dlg">
      @if (data.base; as b) {
        <p class="dlg__aviso-correccion" role="status">
          <mat-icon>edit_note</mat-icon>
          <span>Corrección del giro #{{ b.numeroAnulado }} (ya anulado): revisa los datos y escribe el valor correcto.</span>
        </p>
      }
      <p class="dlg__disponible">
        Efectivo disponible: <strong>{{ data.caja.saldoActual | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong>
      </p>

      <!-- Persona -->
      @if (!creandoPersona()) {
        <div class="dlg__fila">
          <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
            <mat-label>Persona que recibe (nombre o cédula)</mat-label>
            <input matInput [ngModel]="textoPersona" (ngModelChange)="buscarPersona($event)" [matAutocomplete]="auto" name="persona" />
            <mat-autocomplete #auto="matAutocomplete" [displayWith]="nombrePersona" (optionSelected)="elegirPersona($event.option.value)">
              @for (p of personas(); track p.id) {
                <mat-option [value]="p" [disabled]="!p.activo">
                  {{ p.nombre }} <span class="dlg__tenue">· C.C. {{ p.cedula }}{{ p.activo ? '' : ' · inactivo' }}</span>
                </mat-option>
              }
            </mat-autocomplete>
          </mat-form-field>
          <button mat-stroked-button type="button" (click)="nuevaPersona()"><mat-icon>person_add</mat-icon> Nueva persona</button>
        </div>
        @if (persona(); as p) {
          <p class="dlg__elegido"><mat-icon>check_circle</mat-icon> {{ p.nombre }} · C.C. {{ p.cedula }}{{ p.telefono ? ' · ' + p.telefono : '' }}</p>
        }
      } @else {
        <fieldset class="dlg__persona">
          <legend>Nueva persona</legend>
          <div class="dlg__fila">
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Nombre completo</mat-label>
              <input matInput [(ngModel)]="nuevo.nombre" name="nNombre" required />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>Cédula</mat-label>
              <input matInput [(ngModel)]="nuevo.cedula" name="nCedula" inputmode="numeric" maxlength="20" required
                (input)="nuevo.cedula = soloDigitos($event)" />
            </mat-form-field>
          </div>
          <div class="dlg__fila">
            <mat-form-field appearance="outline" class="dlg__indicativo" subscriptSizing="dynamic">
              <mat-label>Indicativo</mat-label>
              <span matTextPrefix>+</span>
              <input matInput [(ngModel)]="nuevo.indicativo" name="nIndicativo" inputmode="numeric" maxlength="3"
                (input)="nuevo.indicativo = soloDigitos($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Teléfono (opcional)</mat-label>
              <input matInput [(ngModel)]="nuevo.telefono" name="nTelefono" inputmode="numeric" maxlength="12"
                placeholder="3001234567" (input)="nuevo.telefono = soloDigitos($event)" />
              @if (errorTelefono()) {
                <mat-hint class="dlg__error-campo">{{ errorTelefono() }}</mat-hint>
              }
            </mat-form-field>
          </div>
          <div class="dlg__fila">
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Correo (opcional)</mat-label>
              <input matInput [(ngModel)]="nuevo.correo" name="nCorreo" type="email" inputmode="email" maxlength="150"
                placeholder="nombre@empresa.com" />
              @if (errorCorreo()) {
                <mat-hint class="dlg__error-campo">{{ errorCorreo() }}</mat-hint>
              }
            </mat-form-field>
          </div>
          <mat-button-toggle-group [(ngModel)]="nuevo.esInterno" name="nInterno" aria-label="Interno o externo">
            <mat-button-toggle [value]="true">Interno</mat-button-toggle>
            <mat-button-toggle [value]="false">Externo</mat-button-toggle>
          </mat-button-toggle-group>
          <div class="dlg__acciones-persona">
            <button mat-button type="button" (click)="creandoPersona.set(false)">Cancelar</button>
            <button mat-flat-button type="button" (click)="guardarPersona()"
              [disabled]="ocupado() || !nuevo.nombre.trim() || nuevo.cedula.length < 4 || !!errorTelefono() || !!errorCorreo()">Guardar persona</button>
          </div>
        </fieldset>
      }

      <!-- OC de contado: buscador predictivo -->
      @if (ordenes().length > 0) {
        <div class="dlg__oc">
          <p class="dlg__subtitulo">OC de contado esperando pago en efectivo ({{ ordenes().length }})</p>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>Buscar OC por número, proveedor o valor</mat-label>
            <mat-icon matPrefix>search</mat-icon>
            <input matInput [ngModel]="textoOc()" (ngModelChange)="buscarOc($event)" [matAutocomplete]="autoOc" name="buscarOc" />
            <mat-autocomplete #autoOc="matAutocomplete" [displayWith]="sinTexto" (optionSelected)="agregarOc($event.option.value)">
              @for (o of ocFiltradas(); track o.instanciaDocumentoId) {
                <mat-option [value]="o">
                  <strong>OC {{ o.numeroReferencia }}</strong> · {{ o.proveedor }} ·
                  <strong>{{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong>
                </mat-option>
              } @empty {
                <mat-option disabled>Ninguna OC pendiente coincide con «{{ textoOc() }}»</mat-option>
              }
            </mat-autocomplete>
          </mat-form-field>
          @for (o of ocElegidas(); track o.instanciaDocumentoId) {
            <div class="dlg__oc-elegida">
              <mat-icon>receipt_long</mat-icon>
              <span class="dlg__crece">OC {{ o.numeroReferencia }} · {{ o.proveedor }}</span>
              <strong>{{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong>
              <button mat-icon-button type="button" (click)="quitarOc(o)" [attr.aria-label]="'Quitar OC ' + o.numeroReferencia">
                <mat-icon>close</mat-icon>
              </button>
            </div>
          }
          @if (totalOc() > 0) {
            <p class="dlg__tenue">Las OC elegidas suman {{ totalOc() | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}.
              Lo que se entregue de más queda como vuelta pendiente.</p>
          } @else {
            <p class="dlg__tenue">Opcional: si este giro paga OC, búscalas y agrégalas aquí.</p>
          }
        </div>
      }

      <!-- Concepto: con OC es el fijo de pago de OC -->
      @if (elegidas().size > 0) {
        <p class="dlg__concepto-fijo">
          <mat-icon>lock</mat-icon>
          <span>Concepto: <strong>{{ nombreConceptoOc }}</strong><br /><span class="dlg__tenue">Se pone solo cuando el giro paga OC.</span></span>
        </p>
      } @else {
        @if (!creandoConcepto()) {
          <div class="dlg__fila">
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Concepto</mat-label>
              <mat-select [(ngModel)]="conceptoId" name="concepto">
                @for (c of conceptosManuales(); track c.id) {
                  <mat-option [value]="c.id">{{ c.nombre }}</mat-option>
                }
              </mat-select>
              @if (conceptosManuales().length === 0) {
                <mat-hint>Todavía no hay conceptos: crea el primero con "Nuevo concepto".</mat-hint>
              }
            </mat-form-field>
            <button mat-stroked-button type="button" (click)="nuevoConcepto()"><mat-icon>add</mat-icon> Nuevo concepto</button>
          </div>
        } @else {
          <div class="dlg__fila">
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Nombre del concepto nuevo</mat-label>
              <input matInput [(ngModel)]="nombreConcepto" name="nombreConcepto" maxlength="100" placeholder="Ej. TRANSPORTE"
                (keydown.enter)="guardarConcepto()" cdkFocusInitial />
            </mat-form-field>
            <button mat-button type="button" (click)="creandoConcepto.set(false)">Cancelar</button>
            <button mat-flat-button type="button" (click)="guardarConcepto()" [disabled]="ocupado() || !nombreConcepto.trim()">Guardar</button>
          </div>
        }
      }

      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Valor entregado</mat-label>
        <span matTextPrefix>$&nbsp;</span>
        <input matInput appMiles [(ngModel)]="valor" name="valor" />
        @if (valor && totalOc() > 0 && valor > totalOc()) {
          <mat-hint>Vuelta esperada: {{ valor - totalOc() | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</mat-hint>
        }
      </mat-form-field>

      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>Nota (opcional)</mat-label>
        <textarea matInput rows="2" [(ngModel)]="nota" name="nota" maxlength="500"></textarea>
      </mat-form-field>

      @if (error()) {
        <p class="dlg__error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancelar</button>
      <button mat-flat-button (click)="girar()" [disabled]="ocupado() || !persona() || (!conceptoId && elegidas().size === 0) || !valor">Registrar giro</button>
    </mat-dialog-actions>
  `,
  styleUrl: './caja-dialogos.scss'
})
export class NuevoGiroDialogComponent implements OnInit {
  readonly data = inject<NuevoGiroData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<NuevoGiroDialogComponent, Giro>);
  private readonly servicio = inject(CajaService);
  private readonly busqueda$ = new Subject<string>();

  /** Los que se eligen a mano: el de pago de OC lo pone el sistema al marcar OC. */
  readonly conceptosManuales = signal(this.data.conceptos.filter((c) => c.activo && !c.esPagoOrdenCompra));
  readonly creandoConcepto = signal(false);
  nombreConcepto = '';
  readonly nombreConceptoOc = this.data.conceptos.find((c) => c.esPagoOrdenCompra)?.nombre ?? 'PAGO ORDEN DE COMPRA';
  readonly personas = signal<Beneficiario[]>([]);
  readonly persona = signal<Beneficiario | null>(null);
  readonly creandoPersona = signal(false);
  readonly ordenes = signal<OrdenCompraPendientePago[]>([]);
  readonly elegidas = signal(new Set<number>());
  readonly ocupado = signal(false);
  readonly error = signal<string | null>(null);
  readonly textoOc = signal('');
  readonly ocElegidas = computed(() => this.ordenes().filter((o) => this.elegidas().has(o.instanciaDocumentoId)));
  readonly totalOc = computed(() => this.ocElegidas().reduce((s, o) => s + o.valor, 0));
  /** Busca cada palabra escrita en el número de OC, el proveedor y el valor (con o sin puntos); máx. 50 resultados. */
  readonly ocFiltradas = computed(() => {
    const palabras = normalizar(this.textoOc().replace(/\$/g, '')).split(' ').filter(Boolean);
    return this.ordenes()
      .filter((o) => !this.elegidas().has(o.instanciaDocumentoId))
      .filter((o) => {
        const texto = normalizar(`oc ${o.numeroReferencia ?? ''} ${o.proveedor ?? ''} ${Math.round(o.valor)}`);
        return palabras.every((p) => texto.includes(p));
      })
      .slice(0, 50);
  });

  textoPersona = '';
  conceptoId: number | null = this.conceptosManuales().length === 1 ? this.conceptosManuales()[0].id : null;
  valor: number | null = null;
  nota = '';
  nuevo = { nombre: '', cedula: '', indicativo: '57', telefono: '', correo: '', esInterno: true as boolean | null };

  /** Deja solo números en el campo (cédula, indicativo, teléfono) mientras se escribe. */
  soloDigitos(evento: Event): string {
    const campo = evento.target as HTMLInputElement;
    const limpio = campo.value.replace(/\D/g, '');
    if (campo.value !== limpio) campo.value = limpio;
    return limpio;
  }

  errorTelefono(): string | null {
    const { indicativo, telefono } = this.nuevo;
    if (!telefono) return null;
    if (!indicativo) return 'Falta el indicativo del país (Colombia = 57).';
    if (telefono.length < 7) return 'El teléfono tiene que tener entre 7 y 12 números.';
    return null;
  }

  errorCorreo(): string | null {
    const correo = this.nuevo.correo.trim();
    return correo && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo) ? 'Escribe un correo válido, ej. nombre@empresa.com' : null;
  }

  constructor() {
    this.busqueda$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((t) => this.servicio.buscarBeneficiarios(t).pipe(catchError(() => of([] as Beneficiario[])))),
        takeUntilDestroyed()
      )
      .subscribe((lista) => this.personas.set(lista));
  }

  ngOnInit(): void {
    this.busqueda$.next('');
    const base = this.data.base;
    if (base) {
      this.persona.set(base.beneficiario);
      this.textoPersona = base.beneficiario.nombre;
      if (base.conceptoId !== null && this.conceptosManuales().some((c) => c.id === base.conceptoId)) this.conceptoId = base.conceptoId;
      this.nota = base.nota ?? '';
      this.valor = base.valor;
    }
    this.servicio.ordenesPendientes(this.data.caja.id).subscribe({
      next: (o) => {
        this.ordenes.set(o);
        // Las OC del giro anulado vuelven a quedar libres: se marcan de una vez.
        if (base?.ordenesCompraIds.length) this.elegidas.set(new Set(base.ordenesCompraIds.filter((id) => o.some((x) => x.instanciaDocumentoId === id))));
      }
    });
  }

  nombrePersona = (p: Beneficiario | string | null): string => (typeof p === 'string' ? p : (p?.nombre ?? ''));

  buscarPersona(texto: unknown): void {
    // Al elegir una opción llega el objeto, no texto (ver el mismo caso en el editor de cotizaciones).
    if (typeof texto !== 'string') return;
    this.textoPersona = texto;
    this.persona.set(null);
    this.busqueda$.next(texto.trim());
  }

  elegirPersona(p: Beneficiario): void {
    this.persona.set(p);
  }

  nuevaPersona(): void {
    const texto = this.textoPersona.trim();
    this.nuevo = { nombre: /^\d+$/.test(texto) ? '' : texto, cedula: /^\d+$/.test(texto) ? texto : '', indicativo: '57', telefono: '', correo: '', esInterno: true };
    this.creandoPersona.set(true);
  }

  guardarPersona(): void {
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio
      .crearBeneficiario({
        nombre: this.nuevo.nombre,
        cedula: this.nuevo.cedula,
        telefono: this.nuevo.telefono ? `+${this.nuevo.indicativo || '57'} ${this.nuevo.telefono}` : null,
        correo: this.nuevo.correo.trim() || null,
        esInterno: this.nuevo.esInterno
      })
      .subscribe({
        next: (p) => {
          this.ocupado.set(false);
          this.persona.set(p);
          this.textoPersona = p.nombre;
          this.creandoPersona.set(false);
        },
        error: (e: HttpErrorResponse) => {
          this.ocupado.set(false);
          this.error.set(mensaje(e, 'No se pudo guardar la persona.'));
        }
      });
  }

  nuevoConcepto(): void {
    this.nombreConcepto = '';
    this.creandoConcepto.set(true);
  }

  /** Quien gira también crea conceptos (renombrarlos o desactivarlos es del administrador). */
  guardarConcepto(): void {
    const nombre = this.nombreConcepto.trim();
    if (!nombre) return;
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio.crearConcepto(this.data.caja.id, nombre).subscribe({
      next: (c) => {
        this.ocupado.set(false);
        this.conceptosManuales.set([...this.conceptosManuales(), c].sort((a, b) => a.nombre.localeCompare(b.nombre)));
        this.conceptoId = c.id;
        this.creandoConcepto.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado.set(false);
        this.error.set(mensaje(e, 'No se pudo crear el concepto.'));
      }
    });
  }

  sinTexto = (): string => '';

  buscarOc(texto: unknown): void {
    // Al elegir una opción llega el objeto, no texto.
    if (typeof texto === 'string') this.textoOc.set(texto);
  }

  agregarOc(o: OrdenCompraPendientePago): void {
    this.elegidas.set(new Set(this.elegidas()).add(o.instanciaDocumentoId));
    this.textoOc.set('');
    this.proponerValor();
  }

  quitarOc(o: OrdenCompraPendientePago): void {
    const elegidas = new Set(this.elegidas());
    elegidas.delete(o.instanciaDocumentoId);
    this.elegidas.set(elegidas);
    this.proponerValor();
  }

  /** Propone el valor de las OC si todavía no se escribió uno mayor. */
  private proponerValor(): void {
    if (!this.valor || this.valor < this.totalOc() || this.elegidas().size === 0) this.valor = this.totalOc() || null;
  }

  girar(): void {
    const persona = this.persona();
    const conOc = this.elegidas().size > 0;
    if (!persona || (!this.conceptoId && !conOc) || !this.valor) return;
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio
      .crearGiro(this.data.caja.id, {
        beneficiarioId: persona.id,
        conceptoId: conOc ? null : this.conceptoId,
        valorEntregado: this.valor,
        nota: this.nota.trim() || null,
        ordenesCompraIds: [...this.elegidas()]
      })
      .subscribe({
        next: (giro) => this.ref.close(giro),
        error: (e: HttpErrorResponse) => {
          this.ocupado.set(false);
          this.error.set(mensaje(e, 'No se pudo registrar el giro.'));
        }
      });
  }
}

// =====================================================================================
// Captura de un valor (recarga, legalización, vuelta, arqueo) o un motivo (anulación)
// =====================================================================================

export interface ValorDialogData {
  titulo: string;
  descripcion?: string;
  /** Sin etiqueta = no pide valor (solo nota/motivo, ej. anular). */
  etiquetaValor?: string;
  valorInicial?: number | null;
  /** Sin etiqueta = no pide nota. */
  etiquetaNota?: string;
  notaObligatoria?: boolean;
  textoBoton: string;
  peligro?: boolean;
}

export interface ValorDialogResultado {
  valor: number | null;
  nota: string | null;
}

@Component({
  selector: 'app-valor-caja-dialog',
  standalone: true,
  imports: [FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule, InputMilesDirective],
  template: `
    <h2 mat-dialog-title>{{ data.titulo }}</h2>
    <mat-dialog-content class="dlg">
      @if (data.descripcion) {
        <p class="dlg__tenue">{{ data.descripcion }}</p>
      }
      @if (data.etiquetaValor) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ data.etiquetaValor }}</mat-label>
          <span matTextPrefix>$&nbsp;</span>
          <input matInput appMiles [(ngModel)]="valor" name="valor" cdkFocusInitial />
        </mat-form-field>
      }
      @if (data.etiquetaNota) {
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ data.etiquetaNota }}</mat-label>
          <textarea matInput rows="2" [(ngModel)]="nota" name="nota" maxlength="500"></textarea>
        </mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>Cancelar</button>
      <button mat-flat-button [class.dlg__peligro]="data.peligro" (click)="aceptar()" [disabled]="!valido()">{{ data.textoBoton }}</button>
    </mat-dialog-actions>
  `,
  styleUrl: './caja-dialogos.scss'
})
export class ValorCajaDialogComponent {
  readonly data = inject<ValorDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ValorCajaDialogComponent, ValorDialogResultado>);

  valor: number | null = this.data.valorInicial ?? null;
  nota = '';

  valido(): boolean {
    if (this.data.etiquetaValor && (this.valor === null || this.valor < 0)) return false;
    if (this.data.notaObligatoria && !this.nota.trim()) return false;
    return true;
  }

  aceptar(): void {
    if (!this.valido()) return;
    this.ref.close({ valor: this.data.etiquetaValor ? this.valor : null, nota: this.nota.trim() || null });
  }
}

// =====================================================================================
// Legalización cuadrada (2026-12-03)
// =====================================================================================

export interface LegalizarGiroData {
  cajaId: number;
  giroId: number;
  numero: number;
  beneficiario: string;
  valorEntregado: number;
  /** Giro de OC con vuelta pendiente: se legaliza con lo que de verdad se pagó por cada OC. */
  ordenesCompra?: OrdenCompraGiro[];
  /** Vueltas ya recibidas del giro de OC (con "Recibir vuelta"). */
  vueltasRecibidas?: number;
  /** Conceptos de la caja para los gastos que no son de las OC. */
  conceptos?: ConceptoCaja[];
}

interface FilaOtroGasto {
  conceptoId: number | null;
  valor: number | null;
}

/**
 * Pedido del usuario (2026-12-03): "se coloca lo utilizado ... en la misma legalización se colocan las
 * vueltas a entregar y si no cuadra el sistema no lo debe dejar legalizar". Utilizado ≤ girado y
 * utilizado + vueltas = girado, exacto; el botón no se habilita hasta que cuadra (y el servidor lo repite).
 *
 * Giro de OC (mismo día): "o les cobran más o les cobran menos" y la vuelta que falta nunca llega. Se escribe
 * lo pagado por cada OC (arranca en el valor de la OC); lo utilizado es la suma; con lo ya recibido y las
 * vueltas de ahora tiene que cuadrar. Si algún pago difiere de la OC la nota (motivo) es obligatoria.
 */
@Component({
  selector: 'app-legalizar-giro-dialog',
  standalone: true,
  imports: [CurrencyPipe, FormsModule, MatDialogModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatIconModule,
    InputMilesDirective, SelectorArchivosComponent],
  template: `
    <h2 mat-dialog-title>Legalizar giro #{{ data.numero }}</h2>
    <mat-dialog-content class="dlg">
      <p class="dlg__disponible">
        Se entregaron <strong>{{ data.valorEntregado | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong> a {{ data.beneficiario }}.
        @if (recibidas > 0) {
          Ya devolvió <strong>{{ recibidas | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong> de vueltas.
        }
      </p>
      @if (!legalizado()) {
        @if (esOc) {
          <p class="dlg__tenue">Escribe lo que de verdad se le pagó al proveedor por cada OC.</p>
          @for (o of ordenes; track o.instanciaDocumentoId; let i = $index) {
            <div class="dlg__fila dlg__fila--arriba dlg__pago-oc">
              <div class="dlg__crece">
                <strong>OC {{ o.numeroReferencia }}</strong> · {{ o.proveedor }}
                <div class="dlg__tenue">Valor de la OC: {{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}
                  @if (pagos()[i] === 0) {
                    <span class="dlg__diferencia">· no se usó: se devuelven {{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} y la OC queda libre para otro giro</span>
                  } @else if (pagos()[i] !== null && pagos()[i] !== round(o.valor)) {
                    <span class="dlg__diferencia">· cobraron {{ abs((pagos()[i] ?? 0) - round(o.valor)) | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}
                      {{ (pagos()[i] ?? 0) > round(o.valor) ? 'de más' : 'de menos' }}</span>
                  }
                </div>
              </div>
              <mat-form-field appearance="outline" class="dlg__pagado" subscriptSizing="dynamic">
                <mat-label>Pagado</mat-label>
                <span matTextPrefix>$&nbsp;</span>
                <input matInput appMiles [ngModel]="pagos()[i]" (ngModelChange)="cambiarPago(i, $event)" [name]="'pagado' + i" />
              </mat-form-field>
            </div>
          }
          @if (otros().length) {
            <p class="dlg__subtitulo">Otros gastos (no son de las OC)</p>
            @for (gasto of otros(); track $index; let j = $index) {
              <div class="dlg__fila dlg__fila--arriba dlg__otro-gasto">
                <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
                  <mat-label>Concepto</mat-label>
                  <mat-select [ngModel]="gasto.conceptoId" (ngModelChange)="cambiarOtro(j, { conceptoId: $event })" [name]="'otroConcepto' + j">
                    @for (k of conceptosGasto; track k.id) {
                      <mat-option [value]="k.id">{{ k.nombre }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline" class="dlg__pagado" subscriptSizing="dynamic">
                  <mat-label>Valor</mat-label>
                  <span matTextPrefix>$&nbsp;</span>
                  <input matInput appMiles [ngModel]="gasto.valor" (ngModelChange)="cambiarOtro(j, { valor: $event })" [name]="'otroValor' + j" />
                </mat-form-field>
                <button mat-icon-button type="button" (click)="quitarOtro(j)" [attr.aria-label]="'Quitar gasto ' + (j + 1)"><mat-icon>delete_outline</mat-icon></button>
              </div>
            }
          }
          <button mat-button type="button" class="dlg__agregar-gasto" (click)="agregarOtro(null)"><mat-icon>add</mat-icon> Otro gasto</button>
          <div class="dlg__fila dlg__fila--arriba">
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Vueltas que entrega ahora</mat-label>
              <span matTextPrefix>$&nbsp;</span>
              <input matInput appMiles [ngModel]="vueltas()" (ngModelChange)="vueltas.set($event)" name="vueltas" cdkFocusInitial />
              <mat-hint>0 si ya no devuelve más</mat-hint>
            </mat-form-field>
          </div>
        } @else {
          <div class="dlg__fila dlg__fila--arriba">
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Valor utilizado</mat-label>
              <span matTextPrefix>$&nbsp;</span>
              <input matInput appMiles [ngModel]="utilizado()" (ngModelChange)="utilizado.set($event)" name="utilizado" cdkFocusInitial />
            </mat-form-field>
            <mat-form-field appearance="outline" class="dlg__crece" subscriptSizing="dynamic">
              <mat-label>Vueltas que entrega</mat-label>
              <span matTextPrefix>$&nbsp;</span>
              <input matInput appMiles [ngModel]="vueltas()" (ngModelChange)="vueltas.set($event)" name="vueltas" />
              <mat-hint>0 si utilizó todo</mat-hint>
            </mat-form-field>
          </div>
        }

        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ notaObligatoria() ? 'Motivo: en qué se usó y por qué cambió (obligatorio)' : (esOc ? 'Nota (opcional)' : 'Nota (en qué se utilizó)') }}</mat-label>
          <textarea matInput rows="2" [ngModel]="nota()" (ngModelChange)="nota.set($event)" name="nota" maxlength="500" #campoNota></textarea>
        </mat-form-field>

        <div class="dlg__cuadre" [class.dlg__cuadre--ok]="cuadre().ok" role="status">
          <mat-icon>{{ cuadre().ok ? 'check_circle' : 'error' }}</mat-icon>
          <span>{{ cuadre().texto }}</span>
          @if (esOc && faltan() > 0) {
            <button mat-stroked-button type="button" class="dlg__usar-gasto" (click)="agregarOtro(faltan())">
              Se usó en otro gasto ({{ faltan() | currency: 'COP' : 'symbol-narrow' : '1.0-0' }})
            </button>
          }
        </div>

        <app-selector-archivos [(archivos)]="archivos" etiqueta="Fotos de facturas o recibos" />
      }
      @if (error()) {
        <p class="dlg__error" role="alert">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (legalizado(); as g) {
        <button mat-flat-button (click)="ref.close(g)">Cerrar</button>
      } @else {
        <button mat-button mat-dialog-close>Cancelar</button>
        <button mat-flat-button (click)="legalizar()" [disabled]="ocupado() || !cuadre().ok">Legalizar</button>
      }
    </mat-dialog-actions>
  `,
  styleUrl: './caja-dialogos.scss'
})
export class LegalizarGiroDialogComponent {
  readonly data = inject<LegalizarGiroData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<LegalizarGiroDialogComponent, Giro>);
  private readonly servicio = inject(CajaService);

  readonly ordenes = this.data.ordenesCompra ?? [];
  readonly esOc = this.ordenes.length > 0;
  readonly recibidas = this.data.vueltasRecibidas ?? 0;

  readonly utilizado = signal<number | null>(null);
  /** Lo pagado por cada OC (mismo orden que ordenes); arranca en el valor de la OC. */
  readonly pagos = signal<(number | null)[]>(this.ordenes.map((o) => Math.round(o.valor)));
  readonly vueltas = signal<number | null>(null);
  readonly nota = signal('');
  readonly ocupado = signal(false);
  readonly error = signal<string | null>(null);
  /** Quedó legalizado pero fallaron los archivos: ya no se puede volver a legalizar, solo cerrar. */
  readonly legalizado = signal<Giro | null>(null);
  archivos: File[] = [];

  /** Las OC de WO traen centavos: lo pagado va al peso y solo es diferencia si cambia el peso. */
  readonly hayDiferencia = computed(() => this.ordenes.some((o, i) => this.pagos()[i] !== null && this.pagos()[i] !== Math.round(o.valor)));

  /** Conceptos para los otros gastos: activos y que no sean el de pago de OC. */
  readonly conceptosGasto = (this.data.conceptos ?? []).filter((k) => k.activo && !k.esPagoOrdenCompra);
  /** 2026-12-04: plata del giro de OC usada en otra cosa; puede haber varios. */
  readonly otros = signal<FilaOtroGasto[]>([]);
  readonly totalOtros = computed(() => this.otros().reduce((s, g) => s + (g.valor ?? 0), 0));
  readonly notaObligatoria = computed(() => this.hayDiferencia() || this.otros().length > 0);
  /** Lo que falta para cuadrar (solo si ya están las vueltas y lo pagado); 0 si cuadra o sobra. */
  readonly faltan = computed(() => {
    const vueltas = this.vueltas();
    const pagos = this.pagos();
    if (vueltas === null || pagos.some((p) => p === null)) return 0;
    const usado = pagos.reduce<number>((s, p) => s + (p ?? 0), 0) + this.totalOtros();
    return Math.max(0, this.data.valorEntregado - usado - this.recibidas - vueltas);
  });

  agregarOtro(valor: number | null): void {
    this.otros.update((l) => [...l, { conceptoId: this.conceptosGasto.length === 1 ? this.conceptosGasto[0].id : null, valor }]);
  }

  cambiarOtro(i: number, cambio: Partial<FilaOtroGasto>): void {
    this.otros.update((l) => l.map((g, j) => (j === i ? { ...g, ...cambio } : g)));
  }

  quitarOtro(i: number): void {
    this.otros.update((l) => l.filter((_, j) => j !== i));
  }

  readonly cuadre = computed(() => {
    const girado = this.data.valorEntregado;
    const pesos = (v: number) => '$' + Math.round(v).toLocaleString('es-CO');
    let utilizado: number | null;
    if (this.esOc) {
      const pagos = this.pagos();
      // 0 = el vale no se usó para esa OC (2026-12-07): vale, con el motivo en la nota.
      if (pagos.some((p) => p === null || p < 0)) return { ok: false, texto: 'Escribe lo pagado por cada OC (0 si no se usó).' };
      if (this.otros().some((g) => g.conceptoId === null || !g.valor || g.valor <= 0))
        return { ok: false, texto: 'Completa el concepto y el valor de cada gasto adicional (o quítalo).' };
      utilizado = pagos.reduce<number>((s, p) => s + (p ?? 0), 0) + this.totalOtros();
    } else {
      utilizado = this.utilizado();
      if (utilizado === null) return { ok: false, texto: 'Escribe el valor utilizado.' };
    }
    if (utilizado > girado) return { ok: false, texto: `Lo utilizado (${pesos(utilizado)}) no puede ser mayor que lo girado (${pesos(girado)}).` };
    const vueltas = this.vueltas();
    const faltante = girado - utilizado - this.recibidas;
    if (vueltas === null) return { ok: false, texto: `Escribe las vueltas que entrega (deben ser ${pesos(Math.max(0, faltante))}).` };
    const suma = utilizado + this.recibidas + vueltas;
    const ya = this.recibidas > 0 ? ` + ${pesos(this.recibidas)} ya devueltos` : '';
    if (suma === girado) {
      if (this.notaObligatoria() && !this.nota().trim())
        return {
          ok: false,
          texto: this.otros().length
            ? 'Hay gastos que no son de las OC: escribe en el motivo en qué se usó esa plata.'
            : 'Lo pagado no es el valor de la OC: escribe el motivo de la diferencia.'
        };
      return { ok: true, texto: `Cuadra: ${pesos(utilizado)} utilizado${ya} + ${pesos(vueltas)} de vueltas = ${pesos(girado)}.` };
    }
    const diferencia = girado - suma;
    return {
      ok: false,
      texto: `No cuadra: ${pesos(utilizado)}${ya} + ${pesos(vueltas)} = ${pesos(suma)} de ${pesos(girado)} girados. ` +
        (diferencia > 0 ? `Faltan ${pesos(diferencia)}.` : `Sobran ${pesos(-diferencia)}.`)
    };
  });

  readonly abs = Math.abs;
  readonly round = Math.round;

  cambiarPago(i: number, valor: number | null): void {
    this.pagos.update((p) => p.map((v, j) => (j === i ? valor : v)));
  }

  legalizar(): void {
    const vueltas = this.vueltas();
    if (!this.cuadre().ok || vueltas === null) return;
    const pagos = this.esOc ? this.ordenes.map((o, i) => ({ instanciaDocumentoId: o.instanciaDocumentoId, valorPagado: this.pagos()[i] ?? 0 })) : null;
    const otros = this.esOc ? this.otros().map((g) => ({ conceptoCajaId: g.conceptoId ?? 0, valor: g.valor ?? 0 })) : null;
    const utilizado = pagos ? pagos.reduce((s, p) => s + p.valorPagado, 0) + this.totalOtros() : this.utilizado() ?? 0;
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio.legalizar(this.data.cajaId, this.data.giroId, utilizado, vueltas, this.nota().trim() || null, pagos, otros).subscribe({
      next: (giro) => {
        if (this.archivos.length === 0) {
          this.ref.close(giro);
          return;
        }
        this.servicio.subirAdjuntos(this.data.cajaId, this.data.giroId, this.archivos, 'Legalizacion').subscribe({
          next: (conArchivos) => this.ref.close(conArchivos),
          error: (e: HttpErrorResponse) => {
            this.ocupado.set(false);
            this.legalizado.set(giro);
            this.error.set(`El giro quedó legalizado, pero no se pudieron subir los archivos: ${mensaje(e, 'error al subir')} ` +
              'Agrégalos desde el detalle del giro con "Agregar soportes".');
          }
        });
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado.set(false);
        this.error.set(mensaje(e, 'No se pudo legalizar el giro.'));
      }
    });
  }
}

// =====================================================================================
// Detalle de un giro
// =====================================================================================

export interface GiroDetalleData {
  cajaId: number;
  giroId: number;
  esAdministrador: boolean;
}

export type AccionGiro = 'legalizar' | 'vuelta' | 'anular' | 'corregir';

@Component({
  selector: 'app-giro-detalle-dialog',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, SelectorArchivosComponent],
  template: `
    @if (giro(); as g) {
      <h2 mat-dialog-title>Giro #{{ g.numero }} <span class="estado" [class]="'estado estado--' + g.estado">{{ estados[g.estado] }}</span></h2>
      <mat-dialog-content class="dlg">
        <dl class="dlg__datos">
          <dt>Entregado a</dt><dd>{{ g.beneficiario.nombre }} · C.C. {{ g.beneficiario.cedula }}</dd>
          <dt>Concepto</dt><dd>{{ g.concepto.nombre }}</dd>
          <dt>Valor entregado</dt><dd><strong>{{ g.valorEntregado | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong></dd>
          <dt>Girado</dt><dd>{{ g.fecha | date: 'dd/MM/yyyy hh:mm a' }} por {{ g.giradoPor }}</dd>
          @if (g.nota) { <dt>Nota</dt><dd>{{ g.nota }}</dd> }
          @if (g.ordenesCompra.length) {
            <dt>Paga las OC</dt>
            <dd>
              @for (o of g.ordenesCompra; track o.instanciaDocumentoId) {
                <div>OC {{ o.numeroReferencia }} · {{ o.proveedor }} · {{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}
                  @if (o.valorPagado === 0) {
                    → <strong>no se usó</strong>&nbsp;<span class="dlg__diferencia">(se devolvieron {{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }})&nbsp;</span>
                  } @else if (round(o.valorPagado) !== round(o.valor)) {
                    → <strong>pagado {{ o.valorPagado | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong>&nbsp;<span class="dlg__diferencia">({{ abs(round(o.valorPagado) - round(o.valor)) | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} {{ o.valorPagado > o.valor ? 'de más' : 'de menos' }})&nbsp;</span>
                  }
                  <span class="dlg__tenue">({{ o.pasoActual ?? 'aprobada' }})</span>
                  @if (o.liberada) {
                    <div class="dlg__liberada">
                      <mat-icon inline>undo</mat-icon>
                      Liberada{{ o.liberadaPor ? ' por ' + o.liberadaPor : '' }}{{ o.fechaLiberacion ? ' el ' + (o.fechaLiberacion | date: 'dd/MM/yyyy hh:mm a') : '' }}{{ o.motivoLiberacion ? ': ' + o.motivoLiberacion : '' }}
                      · <strong>{{ o.pagadaEnGiroNumero ? 'pagada después en el giro #' + o.pagadaEnGiroNumero : 'esperando otro giro' }}</strong>
                    </div>
                  } @else if (o.puedeMarcarNoUsada) {
                    @if (porLiberar() === o.instanciaDocumentoId) {
                      <div class="dlg__liberar">
                        <p class="dlg__tenue">Se devuelven {{ round(o.valorPagado) | currency: 'COP' : 'symbol-narrow' : '1.0-0' }} a la caja y la OC
                          {{ o.numeroReferencia }} vuelve a "esperando giro" para pagarla en otro. El resto del giro no cambia.</p>
                        <textarea class="dlg__motivo" rows="2" maxlength="500" [(ngModel)]="motivoLiberar"
                          placeholder="Motivo (obligatorio): por qué no se usó esa plata" aria-label="Motivo"></textarea>
                        <div class="dlg__acciones-persona">
                          <button mat-button type="button" (click)="porLiberar.set(null)" [disabled]="ocupado()">Cancelar</button>
                          <button mat-flat-button type="button" (click)="liberar(o)" [disabled]="ocupado() || !motivoLiberar.trim()">
                            Confirmar: no se usó</button>
                        </div>
                      </div>
                    } @else {
                      <button mat-button type="button" class="dlg__boton-liberar" (click)="porLiberar.set(o.instanciaDocumentoId); motivoLiberar = ''"
                        title="Si se ratifica que la plata de esta OC no se usó: vuelve a la caja y la OC se puede pagar en otro giro">
                        Esta OC no se usó</button>
                    }
                  }
                </div>
              }
            </dd>
          }
          @if (g.otrosGastos?.length) {
            <dt>Otros gastos</dt>
            <dd>
              @for (o of g.otrosGastos; track $index) {
                <div>{{ o.concepto }} · {{ o.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</div>
              }
            </dd>
          }
          @if (g.valorLegalizado !== null) {
            <dt>Utilizado</dt><dd>{{ g.valorLegalizado | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}
              <span class="dlg__tenue">· {{ g.fechaLegalizacion | date: 'dd/MM/yyyy hh:mm a' }} por {{ g.legalizadoPor }}</span></dd>
            @if (g.notaLegalizacion) { <dt>Legalización</dt><dd>{{ g.notaLegalizacion }}</dd> }
          }
          @if (g.vueltaPendiente > 0) {
            <dt>Vuelta pendiente</dt><dd class="dlg__alerta">{{ g.vueltaPendiente | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</dd>
          }
          @if (g.valorVueltasRecibidas > 0) {
            <dt>Vueltas recibidas</dt><dd>{{ g.valorVueltasRecibidas | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</dd>
          }
          @if (g.estado === 'Anulado') {
            <dt>Anulado</dt><dd>{{ g.fechaAnulacion | date: 'dd/MM/yyyy hh:mm a' }} por {{ g.anuladoPor }} — {{ g.motivoAnulacion }}</dd>
          }
        </dl>

        <p class="dlg__subtitulo">Soportes ({{ g.adjuntos.length }})</p>
        @for (grupo of grupos(); track grupo.titulo) {
          <p class="dlg__tenue dlg__grupo">{{ grupo.titulo }}</p>
          <ul class="dlg__adjuntos">
            @for (a of grupo.adjuntos; track a.id) {
              <li>
                <button mat-button type="button" class="dlg__adjunto" (click)="abrir(a)">
                  <mat-icon>{{ a.contentType.startsWith('image/') ? 'image' : 'description' }}</mat-icon>
                  <span class="dlg__nombre-archivo">{{ a.nombreArchivo }}</span>
                </button>
                <span class="dlg__tenue">{{ a.fecha | date: 'dd/MM hh:mm a' }} · {{ a.subidoPor }}</span>
                @if (data.esAdministrador && g.estado !== 'Anulado') {
                  @if (porQuitar() === a.id) {
                    <button mat-button type="button" class="dlg__peligro-texto" (click)="quitar(a)" [disabled]="ocupado()">Quitar</button>
                    <button mat-button type="button" (click)="porQuitar.set(null)">No</button>
                  } @else {
                    <button mat-icon-button type="button" (click)="porQuitar.set(a.id)" [attr.aria-label]="'Quitar ' + a.nombreArchivo">
                      <mat-icon>delete_outline</mat-icon>
                    </button>
                  }
                }
              </li>
            }
          </ul>
        } @empty {
          <p class="dlg__tenue">Sin soportes todavía.</p>
        }
        @if (g.estado !== 'Anulado') {
          <app-selector-archivos [(archivos)]="nuevos" etiqueta="Agregar soportes" />
          @if (nuevos.length) {
            <div class="dlg__acciones-persona">
              <button mat-button type="button" (click)="nuevos = []">Cancelar</button>
              <button mat-flat-button type="button" (click)="subir()" [disabled]="ocupado()">
                Guardar {{ nuevos.length }} archivo{{ nuevos.length === 1 ? '' : 's' }}
              </button>
            </div>
          }
        }
        @if (error()) {
          <p class="dlg__error" role="alert">{{ error() }}</p>
        }

        <p class="dlg__subtitulo">Movimientos</p>
        <ul class="dlg__movimientos">
          @for (m of g.movimientos; track m.id) {
            <li [class.dlg__anulado]="m.anulado">
              {{ m.fecha | date: 'dd/MM hh:mm a' }} · {{ tipos[m.tipo] }} ·
              <strong>{{ m.valor | currency: 'COP' : 'symbol-narrow' : '1.0-0' }}</strong> · {{ m.usuario }}
              @if (m.anulado) { <span> (anulado)</span> }
            </li>
          }
        </ul>
      </mat-dialog-content>
      <mat-dialog-actions class="dlg__acciones">
        <button mat-stroked-button (click)="imprimir()"><mat-icon>print</mat-icon> Imprimir para firmar</button>
        <span class="dlg__espacio"></span>
        @if (g.puedeAnular) {
          <button mat-button class="dlg__peligro-texto" (click)="ref.close('anular')">Anular</button>
          <button mat-stroked-button (click)="ref.close('corregir')"
            title="Anula este giro y abre uno nuevo con los mismos datos para poner el valor correcto">Corregir giro</button>
        }
        @if (g.estado === 'Abierto') {
          <button mat-flat-button (click)="ref.close('legalizar')">Legalizar</button>
        }
        @if (g.estado === 'VueltaPendiente') {
          @if (g.ordenesCompra.length) {
            <button mat-stroked-button (click)="ref.close('legalizar')"
              title="Cuando al proveedor le cobraron más o menos que la OC">Legalizar con lo pagado</button>
          }
          <button mat-flat-button (click)="ref.close('vuelta')">Recibir vuelta</button>
        }
        <button mat-button mat-dialog-close>Cerrar</button>
      </mat-dialog-actions>
    } @else {
      <mat-dialog-content><p>{{ error() ?? 'Cargando…' }}</p></mat-dialog-content>
    }
  `,
  styleUrl: './caja-dialogos.scss'
})
export class GiroDetalleDialogComponent implements OnInit {
  readonly data = inject<GiroDetalleData>(MAT_DIALOG_DATA);
  readonly ref = inject(MatDialogRef<GiroDetalleDialogComponent, AccionGiro>);
  private readonly servicio = inject(CajaService);

  readonly estados = ETIQUETA_ESTADO_GIRO;
  readonly tipos = ETIQUETA_MOVIMIENTO;
  readonly giro = signal<Giro | null>(null);
  readonly error = signal<string | null>(null);
  readonly ocupado = signal(false);
  readonly porQuitar = signal<number | null>(null);
  /** OC que el administrador está marcando como "no se usó" (2026-12-18). */
  readonly porLiberar = signal<number | null>(null);
  motivoLiberar = '';
  nuevos: File[] = [];

  /** Los del giro y los de la legalización por separado. */
  readonly grupos = computed(() => {
    const adjuntos = this.giro()?.adjuntos ?? [];
    return [
      { titulo: 'Del giro', adjuntos: adjuntos.filter((a) => a.etapa === 'Soporte') },
      { titulo: 'De la legalización', adjuntos: adjuntos.filter((a) => a.etapa === 'Legalizacion') }
    ].filter((g) => g.adjuntos.length > 0);
  });

  ngOnInit(): void {
    this.servicio.giro(this.data.cajaId, this.data.giroId).subscribe({
      next: (g) => this.giro.set(g),
      error: (e: HttpErrorResponse) => this.error.set(mensaje(e, 'No se pudo cargar el giro.'))
    });
  }

  abrir(a: AdjuntoGiro): void {
    abrirEnPestana(this.servicio.adjunto(this.data.cajaId, this.data.giroId, a.id), () => this.error.set(`No se pudo abrir ${a.nombreArchivo}.`));
  }

  subir(): void {
    if (this.nuevos.length === 0) return;
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio.subirAdjuntos(this.data.cajaId, this.data.giroId, this.nuevos, 'Soporte').subscribe({
      next: (g) => {
        this.giro.set(g);
        this.nuevos = [];
        this.ocupado.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado.set(false);
        this.error.set(mensaje(e, 'No se pudieron subir los archivos.'));
      }
    });
  }

  quitar(a: AdjuntoGiro): void {
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio.eliminarAdjunto(this.data.cajaId, this.data.giroId, a.id).subscribe({
      next: (g) => {
        this.giro.set(g);
        this.porQuitar.set(null);
        this.ocupado.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado.set(false);
        this.error.set(mensaje(e, 'No se pudo quitar el archivo.'));
      }
    });
  }

  liberar(o: OrdenCompraGiro): void {
    const motivo = this.motivoLiberar.trim();
    if (!motivo) return;
    this.ocupado.set(true);
    this.error.set(null);
    this.servicio.marcarOcNoUsada(this.data.cajaId, this.data.giroId, o.instanciaDocumentoId, motivo).subscribe({
      next: (g) => {
        this.giro.set(g);
        this.porLiberar.set(null);
        this.ocupado.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.ocupado.set(false);
        this.error.set(mensaje(e, 'No se pudo marcar la OC como no usada.'));
      }
    });
  }

  readonly abs = Math.abs;
  readonly round = Math.round;

  imprimir(): void {
    abrirEnPestana(this.servicio.pdf(this.data.cajaId, this.data.giroId), () => this.error.set('No se pudo generar el PDF.'));
  }

}
