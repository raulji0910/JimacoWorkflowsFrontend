import { Injectable } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SIN_RUEDA } from '../interceptors/loading.interceptor';
import {
  CatalogoOrdenCompra,
  CotizacionParaOc,
  GuardarOrdenCompra,
  OrdenCompra,
  OrdenCompraResumen,
  UltimaCompra
} from '../models/orden-compra.model';

/** Órdenes de compra del portal (2026-12-21). Productos, proveedores y sucursales se buscan con CotizacionService (catálogo de WO). */
@Injectable({ providedIn: 'root' })
export class OrdenCompraService {
  private readonly baseUrl = `${environment.apiUrl}/ordenes-compra-portal`;
  private readonly sinRueda = { context: new HttpContext().set(SIN_RUEDA, true) };

  constructor(private readonly http: HttpClient) {}

  catalogo(): Observable<CatalogoOrdenCompra> {
    return this.http.get<CatalogoOrdenCompra>(`${this.baseUrl}/catalogo`);
  }

  /** La COT de WO con lo ya pedido de cada producto. `excluir` = la OC que se está editando. */
  cotizacion(numero: number, excluir: number | null): Observable<CotizacionParaOc> {
    const params: Record<string, string> = excluir ? { excluir: String(excluir) } : {};
    return this.http.get<CotizacionParaOc>(`${this.baseUrl}/cotizacion/${numero}`, { params });
  }

  ultimasCompras(idsInventario: number[]): Observable<UltimaCompra[]> {
    return this.http.post<UltimaCompra[]>(`${this.baseUrl}/ultimas-compras`, idsInventario, this.sinRueda);
  }

  listar(): Observable<OrdenCompraResumen[]> {
    return this.http.get<OrdenCompraResumen[]>(this.baseUrl);
  }

  obtener(id: number, enSegundoPlano = false): Observable<OrdenCompra> {
    return this.http.get<OrdenCompra>(`${this.baseUrl}/${id}`, enSegundoPlano ? this.sinRueda : {});
  }

  crear(dto: GuardarOrdenCompra): Observable<OrdenCompra> {
    return this.http.post<OrdenCompra>(this.baseUrl, dto);
  }

  actualizar(id: number, dto: GuardarOrdenCompra): Observable<OrdenCompra> {
    return this.http.put<OrdenCompra>(`${this.baseUrl}/${id}`, dto);
  }

  eliminar(id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }

  enviar(id: number): Observable<OrdenCompra> {
    return this.http.post<OrdenCompra>(`${this.baseUrl}/${id}/enviar`, {});
  }

  copiar(id: number): Observable<OrdenCompra> {
    return this.http.post<OrdenCompra>(`${this.baseUrl}/${id}/copiar`, {});
  }
}
