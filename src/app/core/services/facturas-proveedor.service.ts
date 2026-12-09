import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ActualizarConfiguracionFacturasProveedor,
  AprobacionFactura,
  BandejaFacturasProveedor,
  CrearFacturasCompraResultado,
  ConfiguracionFacturasProveedor,
  CuentaGastoOpcion,
  FacturaGastoPrevisualizacion,
  FacturaGastoSeleccion,
  DetalleFacturaAutomatica,
  DetalleRemisionSinFactura
} from '../models/facturas-proveedor.model';

@Injectable({ providedIn: 'root' })
export class FacturasProveedorService {
  private readonly baseUrl = `${environment.apiUrl}/facturas-proveedor`;

  constructor(private readonly http: HttpClient) {}

  // Fechas como 'yyyy-MM-dd' (DateOnly del backend).
  bandeja(desde: string, hasta: string): Observable<BandejaFacturasProveedor> {
    return this.http.get<BandejaFacturasProveedor>(this.baseUrl, { params: { desde, hasta } });
  }

  detalle(facturaId: number): Observable<DetalleFacturaAutomatica> {
    return this.http.get<DetalleFacturaAutomatica>(`${this.baseUrl}/${facturaId}`);
  }

  detalleRemision(idAsientoContable: number): Observable<DetalleRemisionSinFactura> {
    return this.http.get<DetalleRemisionSinFactura>(`${this.baseUrl}/remisiones/${idAsientoContable}`);
  }

  /** Fase 2: aprobar → el Sincronizador graba la FCJ en WO. */
  aprobar(dto: { facturas: AprobacionFactura[] }): Observable<CrearFacturasCompraResultado> {
    return this.http.post<CrearFacturasCompraResultado>(`${this.baseUrl}/aprobar`, dto);
  }

  /** Una aprobación que WO no aceptó vuelve a la bandeja. */
  descartar(creacionId: number): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/creaciones/${creacionId}/descartar`, {});
  }

  // ---- FCJ de gasto (facturas "Manuales", sin remisión) ----
  cuentasGasto(): Observable<CuentaGastoOpcion[]> {
    return this.http.get<CuentaGastoOpcion[]>(`${this.baseUrl}/gastos/cuentas`);
  }

  previsualizarGastos(facturas: FacturaGastoSeleccion[]): Observable<FacturaGastoPrevisualizacion[]> {
    return this.http.post<FacturaGastoPrevisualizacion[]>(`${this.baseUrl}/gastos/previsualizar`, { facturas });
  }

  aprobarGastos(facturas: FacturaGastoSeleccion[]): Observable<CrearFacturasCompraResultado> {
    return this.http.post<CrearFacturasCompraResultado>(`${this.baseUrl}/gastos/aprobar`, { facturas });
  }

  actualizarConfiguracion(dto: ActualizarConfiguracionFacturasProveedor): Observable<ConfiguracionFacturasProveedor> {
    return this.http.put<ConfiguracionFacturasProveedor>(`${this.baseUrl}/configuracion`, dto);
  }
}
