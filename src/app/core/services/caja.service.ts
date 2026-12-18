import { Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SIN_RUEDA } from '../interceptors/loading.interceptor';
import {
  PagoOrdenCompra,
  Beneficiario,
  CajaResumen,
  ConceptoCaja,
  CrearGiro,
  EtapaAdjuntoGiro,
  FiltroGiros,
  FiltroHistorial,
  Giro,
  GirosPagina,
  GuardarBeneficiario,
  HistorialCaja,
  MovimientoCaja,
  OrdenCompraPendientePago,
  ResultadoArqueo
} from '../models/caja.model';

/** Cajas menores de efectivo (2026-11-27). */
@Injectable({ providedIn: 'root' })
export class CajaService {
  private readonly baseUrl = `${environment.apiUrl}/cajas`;
  private readonly sinRueda = { context: new HttpContext().set(SIN_RUEDA, true) };

  constructor(private readonly http: HttpClient) {}

  listar(): Observable<CajaResumen[]> {
    return this.http.get<CajaResumen[]>(this.baseUrl);
  }

  obtener(cajaId: number): Observable<CajaResumen> {
    return this.http.get<CajaResumen>(`${this.baseUrl}/${cajaId}`);
  }

  actualizar(cajaId: number, tope: number, saldoMinimoAlerta: number, exigirGiro: boolean, horasCorreccionGirador: number | null = null): Observable<CajaResumen> {
    return this.http.put<CajaResumen>(`${this.baseUrl}/${cajaId}`, { tope, saldoMinimoAlerta, exigirGiro, horasCorreccionGirador });
  }

  conceptos(cajaId: number): Observable<ConceptoCaja[]> {
    return this.http.get<ConceptoCaja[]>(`${this.baseUrl}/${cajaId}/conceptos`);
  }

  crearConcepto(cajaId: number, nombre: string): Observable<ConceptoCaja> {
    return this.http.post<ConceptoCaja>(`${this.baseUrl}/${cajaId}/conceptos`, { nombre, activo: true });
  }

  actualizarConcepto(cajaId: number, concepto: ConceptoCaja): Observable<ConceptoCaja> {
    return this.http.put<ConceptoCaja>(`${this.baseUrl}/${cajaId}/conceptos/${concepto.id}`, { nombre: concepto.nombre, activo: concepto.activo });
  }

  buscarBeneficiarios(texto: string): Observable<Beneficiario[]> {
    return this.http.get<Beneficiario[]>(`${this.baseUrl}/beneficiarios`, { params: { texto }, ...this.sinRueda });
  }

  crearBeneficiario(dto: GuardarBeneficiario): Observable<Beneficiario> {
    return this.http.post<Beneficiario>(`${this.baseUrl}/beneficiarios`, dto);
  }

  actualizarBeneficiario(id: number, dto: GuardarBeneficiario): Observable<Beneficiario> {
    return this.http.put<Beneficiario>(`${this.baseUrl}/beneficiarios/${id}`, dto);
  }

  recargar(cajaId: number, valor: number, nota: string | null): Observable<MovimientoCaja> {
    return this.http.post<MovimientoCaja>(`${this.baseUrl}/${cajaId}/recargas`, { valor, nota });
  }

  arqueo(cajaId: number, efectivoContado: number, motivo: string | null): Observable<ResultadoArqueo> {
    return this.http.post<ResultadoArqueo>(`${this.baseUrl}/${cajaId}/arqueos`, { efectivoContado, motivo });
  }

  anularMovimiento(cajaId: number, movimientoId: number, motivo: string): Observable<MovimientoCaja> {
    return this.http.post<MovimientoCaja>(`${this.baseUrl}/${cajaId}/movimientos/${movimientoId}/anular`, { motivo });
  }

  historial(cajaId: number, filtro: FiltroHistorial): Observable<HistorialCaja> {
    return this.http.get<HistorialCaja>(`${this.baseUrl}/${cajaId}/movimientos`, { params: this.parametros(filtro) });
  }

  private parametros(filtro: object): HttpParams {
    let params = new HttpParams();
    for (const [clave, valor] of Object.entries(filtro)) {
      if (valor !== null && valor !== undefined && valor !== '') params = params.set(clave, String(valor));
    }
    return params;
  }

  ordenesPendientes(cajaId: number): Observable<OrdenCompraPendientePago[]> {
    return this.http.get<OrdenCompraPendientePago[]>(`${this.baseUrl}/${cajaId}/ordenes-pendientes`);
  }

  giros(cajaId: number, filtro: FiltroGiros): Observable<GirosPagina> {
    return this.http.get<GirosPagina>(`${this.baseUrl}/${cajaId}/giros`, { params: this.parametros(filtro) });
  }

  giro(cajaId: number, giroId: number): Observable<Giro> {
    return this.http.get<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}`);
  }

  crearGiro(cajaId: number, dto: CrearGiro): Observable<Giro> {
    return this.http.post<Giro>(`${this.baseUrl}/${cajaId}/giros`, dto);
  }

  /** Legalización cuadrada: utilizado + vueltas tiene que dar exacto lo girado (el servidor lo vuelve a validar). */
  /** En un giro de OC van los pagos de cada OC y valorVueltas son las vueltas que entrega ahora. */
  legalizar(cajaId: number, giroId: number, valorGastado: number, valorVueltas: number, nota: string | null,
    pagosOc: PagoOrdenCompra[] | null = null, otrosGastos: { conceptoCajaId: number; valor: number }[] | null = null): Observable<Giro> {
    return this.http.post<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}/legalizar`, { valorGastado, valorVueltas, nota, pagosOc, otrosGastos });
  }

  recibirVuelta(cajaId: number, giroId: number, valor: number, nota: string | null): Observable<Giro> {
    return this.http.post<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}/vueltas`, { valor, nota });
  }

  /** El administrador ratifica que la plata de una OC del giro no se usó: vuelve a la caja y la OC queda libre para otro giro. */
  marcarOcNoUsada(cajaId: number, giroId: number, instanciaDocumentoId: number, motivo: string): Observable<Giro> {
    return this.http.post<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}/ordenes/${instanciaDocumentoId}/no-usada`, { motivo });
  }

  anularGiro(cajaId: number, giroId: number, motivo: string): Observable<Giro> {
    return this.http.post<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}/anular`, { motivo });
  }

  /** Varias fotos y/o archivos de una vez (máx. 10, 15 MB cada uno). */
  subirAdjuntos(cajaId: number, giroId: number, archivos: File[], etapa: EtapaAdjuntoGiro): Observable<Giro> {
    const form = new FormData();
    for (const archivo of archivos) form.append('archivos', archivo, archivo.name);
    form.append('etapa', etapa);
    return this.http.post<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}/adjuntos`, form);
  }

  adjunto(cajaId: number, giroId: number, adjuntoId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${cajaId}/giros/${giroId}/adjuntos/${adjuntoId}`, { responseType: 'blob' });
  }

  eliminarAdjunto(cajaId: number, giroId: number, adjuntoId: number): Observable<Giro> {
    return this.http.delete<Giro>(`${this.baseUrl}/${cajaId}/giros/${giroId}/adjuntos/${adjuntoId}`);
  }

  pdf(cajaId: number, giroId: number): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/${cajaId}/giros/${giroId}/pdf`, { responseType: 'blob' });
  }
}
