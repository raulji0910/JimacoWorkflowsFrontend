import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { FacturasProveedorService } from '../../core/services/facturas-proveedor.service';
import {
  CrearFacturasCompraResultado,
  CuentaGastoOpcion,
  FacturaAutomatica,
  FacturaGastoPrevisualizacion,
  FacturaGastoSeleccion,
  FormaPagoGasto,
  LineaGasto
} from '../../core/models/facturas-proveedor.model';

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// Buscador de cuenta: la misma lista agrupada del pago extraordinario (TiposGiro). Las cuentas sin producto de
// servicio en WO se ven pero no se pueden escoger (no hay con qué grabar el renglón).
@Component({
  selector: 'app-selector-cuenta-gasto',
  standalone: true,
  imports: [FormsModule, MatFormFieldModule, MatInputModule, MatAutocompleteModule, MatIconModule],
  template: `
    <mat-form-field appearance="outline" class="sc" subscriptSizing="dynamic">
      <mat-label>{{ etiqueta() }}</mat-label>
      <input matInput [matAutocomplete]="auto" [ngModel]="texto()" (ngModelChange)="buscar($event)"
        placeholder="Código o concepto, ej. 5135 o peajes" autocomplete="off" />
      <mat-autocomplete #auto="matAutocomplete" [displayWith]="mostrar" (optionSelected)="elegir($event)" class="sc__panel">
        @for (g of agrupadas(); track g.grupo) {
          <mat-optgroup [label]="g.grupo">
            @for (c of g.cuentas; track c.id) {
              <mat-option [value]="c" [disabled]="!c.disponible">
                {{ c.nombre }}@if (!c.disponible) { <small> · sin producto en WO</small> }
              </mat-option>
            }
          </mat-optgroup>
        } @empty {
          <mat-option disabled>Ninguna cuenta coincide con "{{ texto() }}"</mat-option>
        }
      </mat-autocomplete>
      @if (sugerida()) {
        <mat-hint>Sugerida: la que más usa este proveedor en WO</mat-hint>
      }
    </mat-form-field>
  `,
  styles: `
    .sc { width: 100%; }
  `
})
export class SelectorCuentaGastoComponent {
  readonly cuentas = input.required<CuentaGastoOpcion[]>();
  readonly valor = input<number | null>(null);
  readonly etiqueta = input('Cuenta');
  readonly sugerida = input(false);
  readonly cambio = output<number>();

  private readonly escrito = signal<string | null>(null);
  readonly elegida = computed(() => this.cuentas().find((c) => c.id === this.valor()) ?? null);
  readonly texto = computed(() => this.escrito() ?? this.elegida()?.nombre ?? '');

  readonly agrupadas = computed(() => {
    const filtro = normalizar(this.escrito() ?? '');
    const grupos = new Map<string, CuentaGastoOpcion[]>();
    for (const c of this.cuentas()) {
      if (filtro && !c.codigoCuenta.startsWith(filtro) && !normalizar(c.nombre).includes(filtro) && !normalizar(c.grupo ?? '').includes(filtro)) continue;
      const g = c.grupo ?? 'Otros';
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g)!.push(c);
    }
    return [...grupos.entries()].map(([grupo, cuentas]) => ({ grupo, cuentas }));
  });

  readonly mostrar = (c: CuentaGastoOpcion | string | null): string => (typeof c === 'string' ? c : (c?.nombre ?? ''));

  buscar(texto: string | CuentaGastoOpcion): void {
    if (typeof texto !== 'string') return;
    this.escrito.set(texto);
  }

  elegir(e: MatAutocompleteSelectedEvent): void {
    const c = e.option.value as CuentaGastoOpcion;
    this.escrito.set(null);
    this.cambio.emit(c.id);
  }
}

interface Estado {
  formaPago: FormaPagoGasto;
  cuentas: Record<string, number | null>; // por tasa de IVA
  revisada: boolean;
  ivas: Record<number, number>; // IVA cambiado por línea del XML (índice → %)
}

// FCJ de gasto (2026-12-09): las facturas "Manuales" (proveedor sin remisiones: servicios, peajes, arriendos…) se
// graban en WO como FC con un producto de servicio por cada tasa de IVA. El contador escoge la cuenta de cada renglón
// y si es crédito o contado; la API calcula IVA (el del XML, o el que el contador le cambie a cada línea), retenciones y la cuenta por pagar desde WO.
@Component({
  selector: 'app-crear-gastos-dialog',
  standalone: true,
  imports: [
    CurrencyPipe,
    DatePipe,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatSelectModule,
    MatCheckboxModule,
    MatTooltipModule,
    MatProgressBarModule,
    SelectorCuentaGastoComponent
  ],
  template: `
    <h2 mat-dialog-title>Crear FCJ de gasto en World Office</h2>
    <mat-dialog-content class="cg">
      @if (cargando()) {
        <mat-progress-bar mode="indeterminate" />
      }

      <section class="cg__todas">
        <span class="cg__todas-titulo"><mat-icon>tune</mat-icon> Aplicar a las {{ data.facturas.length }}</span>
        <app-selector-cuenta-gasto class="cg__todas-cuenta" [cuentas]="cuentas()" [valor]="cuentaTodas()" etiqueta="Cuenta para todas"
          (cambio)="cuentaTodas.set($event)" />
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="cg__fp">
          <mat-label>Forma de pago</mat-label>
          <mat-select [ngModel]="formaPagoTodas()" (ngModelChange)="formaPagoTodas.set($event)">
            <mat-option [value]="2">Crédito</mat-option>
            <mat-option [value]="1">Contado</mat-option>
          </mat-select>
        </mat-form-field>
        <button mat-stroked-button type="button" (click)="aplicarATodas()" [disabled]="cargando()">
          <mat-icon>done_all</mat-icon> Aplicar
        </button>
      </section>

      @for (f of vistas(); track f.facturaId) {
        <article class="cg__factura" [class.cg__factura--error]="f.error" [class.cg__factura--lista]="lista(f)">
          <header class="cg__cabeza">
            <div>
              <strong>{{ f.numero }}</strong> · {{ f.nombreProveedor }}
              <div class="cg__sub">
                NIT {{ f.nitProveedor }} · {{ f.fechaEmision | date: 'dd/MM/yyyy' }}
                @if (f.tipoProveedor) { · {{ f.tipoProveedor }} }
              </div>
            </div>
            <div class="cg__total">
              <span class="cg__sub">Total XML</span>
              <strong>{{ f.total | currency: 'COP' : 'symbol' : '1.0-0' }}</strong>
            </div>
          </header>

          @if (f.error) {
            <p class="cg__error"><mat-icon>block</mat-icon> {{ f.error }}</p>
          }

          @if (f.lineas?.length) {
            <details class="cg__lineas" [open]="f.lineas!.length <= 12 || cambiadas(f) > 0">
              <summary>
                Líneas del XML ({{ f.lineas!.length }}) · IVA por línea
                @if (cambiadas(f) > 0) { <span class="cg__marca">{{ cambiadas(f) }} con IVA cambiado</span> }
              </summary>
              <div class="cg__lineas-todas">
                <label>Poner a todas las líneas
                  <select class="cg__iva" [ngModel]="null" (ngModelChange)="ivaTodasLineas(f, $event)">
                    <option [ngValue]="null">—</option>
                    @for (t of tasas; track t) { <option [ngValue]="t">IVA {{ t }} %</option> }
                  </select>
                </label>
                @if (cambiadas(f) > 0) {
                  <button mat-button type="button" (click)="restaurarIva(f.facturaId)"><mat-icon>undo</mat-icon> Dejar el IVA del XML</button>
                }
              </div>
              <div class="cg__tabla">
                <table>
                  <thead><tr><th>Descripción</th><th class="num">Cant.</th><th class="num">Subtotal</th><th>IVA</th></tr></thead>
                  <tbody>
                    @for (l of f.lineas; track l.indice) {
                      <tr [class.cg__cambiada]="l.porcentajeIva !== (l.porcentajeIvaXml ?? 0)">
                        <td>{{ l.descripcion }}</td>
                        <td class="num">{{ l.cantidad }}</td>
                        <td class="num">{{ l.subtotal | currency: 'COP' : 'symbol' : '1.0-0' }}</td>
                        <td>
                          <select class="cg__iva" [ngModel]="l.porcentajeIva" (ngModelChange)="cambiarIvaLinea(f, l.indice, $event)"
                            [disabled]="cargando()">
                            @for (t of tasasDe(l); track t) { <option [ngValue]="t">{{ t }} %</option> }
                          </select>
                          @if (l.porcentajeIva !== (l.porcentajeIvaXml ?? 0)) {
                            <small class="cg__sub"> XML: {{ l.porcentajeIvaXml ?? 0 }} %</small>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </details>
          }

          @if (f.grupos.length) {
            <div class="cg__renglones">
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="cg__fp">
                <mat-label>Forma de pago</mat-label>
                <mat-select [ngModel]="estado(f.facturaId).formaPago" (ngModelChange)="cambiarFormaPago(f.facturaId, $event)">
                  <mat-option [value]="2">Crédito</mat-option>
                  <mat-option [value]="1">Contado</mat-option>
                </mat-select>
              </mat-form-field>
              @for (g of f.grupos; track g.porcentajeIva) {
                <div class="cg__renglon">
                  <div class="cg__tasa" [matTooltip]="g.descripciones.join(' · ')">
                    <strong>IVA {{ g.porcentajeIva }} %</strong>
                    <span class="cg__sub">Base {{ g.base | currency: 'COP' : 'symbol' : '1.0-0' }} · IVA {{ g.iva | currency: 'COP' : 'symbol' : '1.0-0' }}</span>
                  </div>
                  <app-selector-cuenta-gasto class="cg__cuenta" [cuentas]="cuentas()" [valor]="estado(f.facturaId).cuentas[clave(g.porcentajeIva)] ?? null"
                    [sugerida]="g.sugerida" [etiqueta]="f.grupos.length > 1 ? 'Cuenta del renglón ' + g.porcentajeIva + ' %' : 'Cuenta'"
                    (cambio)="cambiarCuenta(f.facturaId, g.porcentajeIva, $event)" />
                </div>
              }
            </div>
          }

          @if (f.propuesta; as p) {
            <dl class="cg__cifras">
              <div><dt>Base</dt><dd>{{ p.base | currency: 'COP' : 'symbol' : '1.0-0' }}</dd></div>
              <div><dt>IVA</dt><dd>{{ p.iva | currency: 'COP' : 'symbol' : '1.0-0' }}</dd></div>
              <div><dt>Retefuente</dt><dd>{{ p.reteFuente | currency: 'COP' : 'symbol' : '1.0-0' }}</dd></div>
              <div><dt>ReteICA</dt><dd>{{ p.reteIca | currency: 'COP' : 'symbol' : '1.0-0' }}</dd></div>
              @if (p.reteIva) {
                <div><dt>ReteIVA</dt><dd>{{ p.reteIva | currency: 'COP' : 'symbol' : '1.0-0' }}</dd></div>
              }
              <div class="cg__neto"><dt>{{ p.contado ? 'Sale de caja' : 'A pagar' }}</dt><dd>{{ p.netoAPagar | currency: 'COP' : 'symbol' : '1.0-0' }}</dd></div>
            </dl>
            <p class="cg__criterio">{{ p.criterioReteFuente }} {{ p.criterioReteIca }}</p>
            <details class="cg__asiento">
              <summary>Asiento contable ({{ p.asiento.length }} líneas)</summary>
              <div class="cg__tabla">
                <table>
                  <thead><tr><th>Cuenta</th><th>Concepto</th><th>Débito</th><th>Crédito</th></tr></thead>
                  <tbody>
                    @for (l of p.asiento; track $index) {
                      <tr>
                        <td>{{ l.cuenta }}</td>
                        <td>{{ l.concepto }}</td>
                        <td class="num">{{ l.debito ? (l.debito | currency: 'COP' : 'symbol' : '1.0-0') : '' }}</td>
                        <td class="num">{{ l.credito ? (l.credito | currency: 'COP' : 'symbol' : '1.0-0') : '' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </details>
            @if (!p.retencionesSeguras) {
              <div class="cg__avisos">
                <ul>
                  @for (a of p.avisos; track $index) {
                    <li>{{ a }}</li>
                  }
                </ul>
                <mat-checkbox [ngModel]="estado(f.facturaId).revisada" (ngModelChange)="cambiarRevisada(f.facturaId, $event)">
                  La revisé: crearla así
                </mat-checkbox>
              </div>
            }
          } @else if (!f.error && f.grupos.length) {
            <p class="cg__sub">Escogé la cuenta {{ f.grupos.length > 1 ? 'de cada renglón' : '' }} para ver la factura que se crearía.</p>
          }
        </article>
      }

      @if (error()) {
        <p class="cg__error">{{ error() }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions class="cg__acciones">
      <span class="cg__sub">
        Se graban en WO como <strong>{{ data.prefijo }}</strong> (factura de compra), a tu nombre y con la fecha de cada factura.
      </span>
      <span class="cg__espacio"></span>
      <button mat-button mat-dialog-close [disabled]="enviando()">Cancelar</button>
      <button mat-flat-button (click)="aprobar()" [disabled]="enviando() || cargando() || listas().length === 0">
        <mat-icon>cloud_upload</mat-icon>
        Aprobar y crear {{ listas().length }} en WO
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .cg { display: flex; flex-direction: column; gap: 0.9rem; }
    .cg__todas { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; padding: 0.7rem 0.8rem; border-radius: 10px;
      background: var(--mat-sys-surface-container); }
    .cg__todas-titulo { display: flex; align-items: center; gap: 0.3rem; font-weight: 500; }
    .cg__todas-cuenta { flex: 1 1 18rem; min-width: 0; }
    .cg__fp { width: 9.5rem; }
    .cg__factura { display: flex; flex-direction: column; gap: 0.6rem; padding: 0.8rem 0.9rem; border-radius: 10px;
      border: 1px solid var(--mat-sys-outline-variant); }
    .cg__factura--lista { border-color: color-mix(in srgb, #2e7d32 55%, transparent); }
    .cg__factura--error { background: color-mix(in srgb, var(--mat-sys-error) 5%, var(--mat-sys-surface)); }
    .cg__cabeza { display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
    .cg__total { text-align: right; display: flex; flex-direction: column; }
    .cg__total strong, .cg__cifras dd, .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
    .cg__sub { color: var(--mat-sys-on-surface-variant); font-size: 0.85rem; }
    .cg__renglones { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: flex-start; }
    .cg__renglon { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; flex: 1 1 26rem; min-width: 0; }
    .cg__tasa { display: flex; flex-direction: column; min-width: 10rem; }
    .cg__cuenta { flex: 1 1 16rem; min-width: 0; }
    .cg__cifras { display: flex; flex-wrap: wrap; gap: 0.4rem 1.4rem; margin: 0; }
    .cg__cifras div { display: flex; flex-direction: column; }
    .cg__cifras dt { font-size: 0.8rem; color: var(--mat-sys-on-surface-variant); }
    .cg__cifras dd { margin: 0; }
    .cg__neto dd { font-weight: 600; }
    .cg__criterio { margin: 0; font-size: 0.82rem; color: var(--mat-sys-on-surface-variant); }
    .cg__asiento summary, .cg__lineas summary { cursor: pointer; font-size: 0.88rem; }
    .cg__lineas .cg__tabla { max-height: 16rem; overflow-y: auto; }
    .cg__lineas-todas { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem; font-size: 0.85rem; margin-top: 0.4rem; }
    .cg__lineas-todas label { display: flex; align-items: center; gap: 0.4rem; }
    .cg__iva { font: inherit; padding: 0.15rem 0.3rem; border-radius: 6px; border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); }
    .cg__cambiada td { background: color-mix(in srgb, #ef6c00 8%, transparent); }
    .cg__marca { margin-left: 0.4rem; padding: 0 0.45rem; border-radius: 999px; font-size: 0.78rem;
      background: color-mix(in srgb, #ef6c00 18%, transparent); }
    .cg__tabla { overflow-x: auto; }
    .cg__tabla table { border-collapse: collapse; width: 100%; font-size: 0.85rem; margin-top: 0.4rem; }
    .cg__tabla th, .cg__tabla td { padding: 0.25rem 0.5rem; border-bottom: 1px solid var(--mat-sys-outline-variant); text-align: left; }
    .cg__tabla .num { text-align: right; }
    .cg__avisos { padding: 0.5rem 0.8rem; border-radius: 8px;
      background: color-mix(in srgb, #ef6c00 9%, var(--mat-sys-surface)); border: 1px solid color-mix(in srgb, #ef6c00 40%, transparent); }
    .cg__avisos ul { margin: 0 0 0.3rem; padding-left: 1.1rem; font-size: 0.88rem; }
    .cg__error { display: flex; gap: 0.4rem; align-items: center; margin: 0; color: var(--mat-sys-error); }
    .cg__acciones { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .cg__espacio { flex: 1; }
  `
})
export class CrearGastosDialogComponent implements OnInit {
  readonly data = inject<{ facturas: FacturaAutomatica[]; prefijo: string }>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<CrearGastosDialogComponent, CrearFacturasCompraResultado>);
  private readonly servicio = inject(FacturasProveedorService);

  readonly cuentas = signal<CuentaGastoOpcion[]>([]);
  readonly vistas = signal<FacturaGastoPrevisualizacion[]>([]);
  private readonly estados = signal<Record<number, Estado>>({});
  readonly cargando = signal(true);
  readonly enviando = signal(false);
  readonly error = signal<string | null>(null);
  readonly cuentaTodas = signal<number | null>(null);
  readonly formaPagoTodas = signal<FormaPagoGasto>(2);
  private consulta = 0;

  /** Las que se pueden aprobar: con propuesta y, si tienen avisos, marcadas como revisadas. */
  readonly listas = computed(() => this.vistas().filter((f) => this.lista(f)));

  ngOnInit(): void {
    const iniciales: Record<number, Estado> = {};
    for (const f of this.data.facturas) iniciales[f.facturaId] = { formaPago: f.contado ? 1 : 2, cuentas: {}, revisada: false, ivas: {} };
    this.estados.set(iniciales);
    this.servicio.cuentasGasto().subscribe({
      next: (c) => this.cuentas.set(c),
      error: (e) => this.error.set(e.error?.mensaje ?? 'No se pudo traer la lista de cuentas.')
    });
    this.previsualizar();
  }

  clave(porcentaje: number): string {
    return String(porcentaje);
  }

  estado(facturaId: number): Estado {
    return this.estados()[facturaId] ?? { formaPago: 2, cuentas: {}, revisada: false, ivas: {} };
  }

  readonly tasas = [0, 5, 19];

  /** Las tasas del selector de una línea: 0, 5, 19 y la del XML si es otra. */
  tasasDe(l: LineaGasto): number[] {
    const xml = l.porcentajeIvaXml ?? 0;
    return this.tasas.includes(xml) ? this.tasas : [...this.tasas, xml].sort((a, b) => a - b);
  }

  cambiadas(f: FacturaGastoPrevisualizacion): number {
    return (f.lineas ?? []).filter((l) => l.porcentajeIva !== (l.porcentajeIvaXml ?? 0)).length;
  }

  cambiarIvaLinea(f: FacturaGastoPrevisualizacion, indice: number, porcentaje: number): void {
    const linea = f.lineas?.find((l) => l.indice === indice);
    this.actualizar(f.facturaId, (e) => {
      const ivas = { ...e.ivas };
      if (porcentaje === (linea?.porcentajeIvaXml ?? 0)) delete ivas[indice];
      else ivas[indice] = porcentaje;
      return { ...e, ivas, revisada: false };
    });
    this.previsualizar();
  }

  ivaTodasLineas(f: FacturaGastoPrevisualizacion, porcentaje: number | null): void {
    if (porcentaje === null) return;
    const ivas: Record<number, number> = {};
    for (const l of f.lineas ?? []) if (porcentaje !== (l.porcentajeIvaXml ?? 0)) ivas[l.indice] = porcentaje;
    this.actualizar(f.facturaId, (e) => ({ ...e, ivas, revisada: false }));
    this.previsualizar();
  }

  restaurarIva(facturaId: number): void {
    this.actualizar(facturaId, (e) => ({ ...e, ivas: {}, revisada: false }));
    this.previsualizar();
  }

  lista(f: FacturaGastoPrevisualizacion): boolean {
    return !f.error && !!f.propuesta && (f.propuesta.retencionesSeguras || this.estado(f.facturaId).revisada);
  }

  private actualizar(facturaId: number, cambio: (e: Estado) => Estado): void {
    this.estados.update((todos) => ({ ...todos, [facturaId]: cambio(this.estado(facturaId)) }));
  }

  cambiarFormaPago(facturaId: number, formaPago: FormaPagoGasto): void {
    this.actualizar(facturaId, (e) => ({ ...e, formaPago, revisada: false }));
    this.previsualizar();
  }

  cambiarCuenta(facturaId: number, porcentaje: number, tipoGiroId: number): void {
    this.actualizar(facturaId, (e) => ({ ...e, cuentas: { ...e.cuentas, [this.clave(porcentaje)]: tipoGiroId }, revisada: false }));
    this.previsualizar();
  }

  cambiarRevisada(facturaId: number, revisada: boolean): void {
    this.actualizar(facturaId, (e) => ({ ...e, revisada }));
  }

  /** La cuenta escogida arriba va a TODOS los renglones de todas las facturas; la forma de pago, a todas. */
  aplicarATodas(): void {
    const cuenta = this.cuentaTodas();
    const formaPago = this.formaPagoTodas();
    const nuevos: Record<number, Estado> = {};
    for (const f of this.vistas()) {
      const e = this.estado(f.facturaId);
      const cuentas = { ...e.cuentas };
      if (cuenta !== null) for (const g of f.grupos) cuentas[this.clave(g.porcentajeIva)] = cuenta;
      nuevos[f.facturaId] = { ...e, formaPago, cuentas, revisada: false };
    }
    this.estados.update((todos) => ({ ...todos, ...nuevos }));
    this.previsualizar();
  }

  private seleccion(conRevision: boolean): FacturaGastoSeleccion[] {
    return this.data.facturas.map((f) => {
      const e = this.estado(f.facturaId);
      return {
        facturaId: f.facturaId,
        formaPago: e.formaPago,
        renglones: Object.entries(e.cuentas).map(([pct, id]) => ({ porcentajeIva: Number(pct), tipoGiroId: id })),
        cambiosIva: Object.entries(e.ivas).map(([indice, pct]) => ({ indice: Number(indice), porcentajeIva: pct })),
        ...(conRevision ? { revisada: e.revisada } : {})
      };
    });
  }

  private previsualizar(): void {
    const numero = ++this.consulta;
    this.cargando.set(true);
    this.error.set(null);
    this.servicio.previsualizarGastos(this.seleccion(false)).subscribe({
      next: (vistas) => {
        if (numero !== this.consulta) return; // llegó una respuesta vieja: hay otra consulta en curso
        // Las cuentas sugeridas quedan como escogidas, para que se aprueben tal como se ven.
        this.estados.update((todos) => {
          const copia = { ...todos };
          for (const v of vistas) {
            const e = copia[v.facturaId] ?? { formaPago: v.formaPago, cuentas: {}, revisada: false, ivas: {} };
            const cuentas = { ...e.cuentas };
            for (const g of v.grupos) if (cuentas[this.clave(g.porcentajeIva)] == null && g.tipoGiroId != null) cuentas[this.clave(g.porcentajeIva)] = g.tipoGiroId;
            copia[v.facturaId] = { ...e, cuentas };
          }
          return copia;
        });
        this.vistas.set(vistas);
        this.cargando.set(false);
      },
      error: (e) => {
        if (numero !== this.consulta) return;
        this.cargando.set(false);
        this.error.set(e.error?.mensaje ?? 'No se pudo calcular la factura.');
      }
    });
  }

  aprobar(): void {
    const ids = new Set(this.listas().map((f) => f.facturaId));
    const facturas = this.seleccion(true).filter((s) => ids.has(s.facturaId));
    if (!facturas.length) return;
    this.enviando.set(true);
    this.error.set(null);
    this.servicio.aprobarGastos(facturas).subscribe({
      next: (r) => this.ref.close(r),
      error: (e) => {
        this.enviando.set(false);
        this.error.set(e.error?.mensaje ?? 'No se pudo aprobar.');
      }
    });
  }
}
