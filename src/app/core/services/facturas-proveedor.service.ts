import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ActualizarConfiguracionFacturasProveedor,
  BandejaFacturasProveedor,
  ConfiguracionFacturasProveedor,
  DetalleFacturaAutomatica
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

  actualizarConfiguracion(dto: ActualizarConfiguracionFacturasProveedor): Observable<ConfiguracionFacturasProveedor> {
    return this.http.put<ConfiguracionFacturasProveedor>(`${this.baseUrl}/configuracion`, dto);
  }
}
