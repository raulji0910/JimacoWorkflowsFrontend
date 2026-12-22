import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { OrdenCompraService } from '../../core/services/orden-compra.service';
import { ETIQUETA_APROBACION, EstadoOrdenCompra, OrdenCompraResumen } from '../../core/models/orden-compra.model';
import { ETIQUETA_ESTADO_COTIZACION } from '../cotizaciones/estado-cotizacion';

type Filtro = 'Todas' | EstadoOrdenCompra;

// Mis órdenes de compra (2026-12-21): las que armé en el portal, su número en WO y cómo va su aprobación.
@Component({
  selector: 'app-ordenes-compra-list',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule,
    MatButtonToggleModule, MatTooltipModule],
  templateUrl: './ordenes-compra-list.component.html',
  styleUrls: ['../cotizaciones/cotizaciones-list.component.scss', './ordenes-compra-list.component.scss']
})
export class OrdenesCompraListComponent implements OnInit {
  private readonly servicio = inject(OrdenCompraService);
  private readonly router = inject(Router);

  readonly etiquetas = ETIQUETA_ESTADO_COTIZACION;
  readonly etiquetasAprobacion = ETIQUETA_APROBACION;
  readonly ordenes = signal<OrdenCompraResumen[]>([]);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly filtro = signal<Filtro>('Todas');
  readonly buscar = signal('');

  readonly visibles = computed(() => {
    const texto = this.buscar().trim().toUpperCase();
    return this.ordenes().filter(
      (o) =>
        (this.filtro() === 'Todas' || o.estado === this.filtro()) &&
        (!texto ||
          (o.proveedorNombre ?? '').toUpperCase().includes(texto) ||
          (o.cotizacionOrigen ?? '').toUpperCase().includes(texto) ||
          `${o.prefijoWO ?? ''} ${o.numeroWO ?? ''}`.includes(texto))
    );
  });

  readonly conteo = computed(() => {
    const conteo: Record<Filtro, number> = { Todas: 0, Borrador: 0, PorCrear: 0, Creada: 0, Error: 0 };
    for (const o of this.ordenes()) {
      conteo.Todas++;
      conteo[o.estado]++;
    }
    return conteo;
  });

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando.set(true);
    this.servicio.listar().subscribe({
      next: (lista) => {
        this.ordenes.set(lista);
        this.error.set(null);
        this.cargando.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.error.set(e.error?.mensaje ?? 'No se pudieron cargar las órdenes de compra.');
        this.cargando.set(false);
      }
    });
  }

  abrir(o: OrdenCompraResumen): void {
    this.router.navigate(['/ordenes-compra', o.id]);
  }
}
