// Cajas menores de efectivo (2026-11-27). Ver CajaService en el backend.

export type Empresa = 'Jimaco' | 'Ferrealiados';
export type TipoMovimientoCaja = 'Recarga' | 'Giro' | 'Vuelta' | 'Reintegro' | 'Ajuste';
export type EstadoGiroCaja = 'Abierto' | 'VueltaPendiente' | 'Cerrado' | 'Anulado';
/** Soporte del giro (en cualquier momento) o de la legalización (facturas/recibos de lo utilizado). */
export type EtapaAdjuntoGiro = 'Soporte' | 'Legalizacion';

export interface CajaResumen {
  id: number;
  empresa: Empresa;
  nombre: string;
  tope: number;
  saldoMinimoAlerta: number;
  saldoActual: number;
  girosAbiertos: number;
  valorGirosAbiertos: number;
  girosConVueltaPendiente: number;
  valorVueltasPendientes: number;
  faltaParaTope: number;
  saldoBajo: boolean;
  esAdministrador: boolean;
  esGirador: boolean;
  fechaActualizacion: string | null;
  actualizadoPor: string | null;
  /** "Exigir giro a las OC" encendido desde (null = apagado). */
  exigirGiroDesde: string | null;
  /** Horas que tiene quien giró para anular/corregir sus giros (0 = solo el administrador). */
  horasCorreccionGirador: number;
  /** OC que llegaron al paso de entrega con "Exigir giro" encendido y todavía no tienen giro. */
  ordenesEsperandoGiro: number;
  valorOrdenesEsperandoGiro: number;
}

export interface ConceptoCaja {
  id: number;
  nombre: string;
  activo: boolean;
  /** Concepto fijo de los giros que pagan OC (lo pone el sistema, no se elige a mano). */
  esPagoOrdenCompra?: boolean;
}

export interface Beneficiario {
  id: number;
  nombre: string;
  cedula: string;
  telefono: string | null;
  correo: string | null;
  esInterno: boolean | null;
  activo: boolean;
}

export interface GuardarBeneficiario {
  nombre: string;
  cedula: string;
  telefono: string | null;
  correo: string | null;
  esInterno: boolean | null;
  activo?: boolean;
}

export interface MovimientoCaja {
  id: number;
  tipo: TipoMovimientoCaja;
  valor: number;
  saldoDespues: number;
  fecha: string;
  usuario: string;
  nota: string | null;
  giroId: number | null;
  giroNumero: number | null;
  beneficiario: string | null;
  concepto: string | null;
  anulado: boolean;
  motivoAnulacion: string | null;
  anuladoPor: string | null;
  fechaAnulacion: string | null;
}

export interface HistorialCaja {
  movimientos: MovimientoCaja[];
  total: number;
  totalEntradas: number;
  totalSalidas: number;
}

export interface FiltroHistorial {
  desde?: string | null;
  hasta?: string | null;
  tipo?: TipoMovimientoCaja | null;
  conceptoId?: number | null;
  texto?: string | null;
  incluirAnulados?: boolean;
  pagina?: number;
  tamanoPagina?: number;
}

export interface OrdenCompraGiro {
  instanciaDocumentoId: number;
  numeroReferencia: string | null;
  proveedor: string | null;
  valor: number;
  pasoActual: string | null;
  /** Lo que de verdad se pagó (igual a valor si no hubo diferencia). */
  valorPagado: number;
  /** 2026-12-18: la plata de esta OC no se usó y la OC se puede pagar en otro giro. */
  liberada?: boolean;
  fechaLiberacion?: string | null;
  liberadaPor?: string | null;
  motivoLiberacion?: string | null;
  /** Número del giro que la pagó después (si ya). */
  pagadaEnGiroNumero?: number | null;
  /** El administrador puede marcar aquí que la plata de esta OC no se usó (giro cerrado, OC sin aprobar). */
  puedeMarcarNoUsada?: boolean;
}

/** Lo pagado por una OC al legalizar un giro de OC. */
export interface PagoOrdenCompra {
  instanciaDocumentoId: number;
  valorPagado: number;
}

export interface OrdenCompraPendientePago {
  instanciaDocumentoId: number;
  numeroReferencia: string | null;
  proveedor: string | null;
  valor: number;
  fechaCreacion: string;
  pasoActual: string;
}

export interface GiroResumen {
  id: number;
  numero: number;
  estado: EstadoGiroCaja;
  fecha: string;
  beneficiario: string;
  beneficiarioCedula: string;
  concepto: string;
  valorEntregado: number;
  valorLegalizado: number | null;
  vueltaPendiente: number;
  giradoPor: string;
  horasPendiente: number;
  ordenesCompra: string[];
  nota: string | null;
  notaLegalizacion: string | null;
  cantidadAdjuntos: number;
}

/** Filtros de las pestañas Pendientes y Giros (los mismos del historial). */
export interface FiltroGiros {
  soloPendientes?: boolean;
  estado?: EstadoGiroCaja | null;
  conceptoId?: number | null;
  desde?: string | null;
  hasta?: string | null;
  texto?: string | null;
  pagina?: number;
  tamanoPagina?: number;
}

export interface GirosPagina {
  giros: GiroResumen[];
  total: number;
  totalEntregado: number;
}

export interface AdjuntoGiro {
  id: number;
  etapa: EtapaAdjuntoGiro;
  nombreArchivo: string;
  contentType: string;
  tamanoBytes: number;
  fecha: string;
  subidoPor: string;
}

export interface Giro {
  id: number;
  cajaId: number;
  empresa: Empresa;
  numero: number;
  estado: EstadoGiroCaja;
  fecha: string;
  beneficiario: Beneficiario;
  concepto: ConceptoCaja;
  valorEntregado: number;
  nota: string | null;
  giradoPor: string;
  valorLegalizado: number | null;
  fechaLegalizacion: string | null;
  legalizadoPor: string | null;
  notaLegalizacion: string | null;
  valorVueltasRecibidas: number;
  vueltaPendiente: number;
  tieneSoporte: boolean;
  soporteNombreArchivo: string | null;
  fechaAnulacion: string | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
  ordenesCompra: OrdenCompraGiro[];
  movimientos: MovimientoCaja[];
  adjuntos: AdjuntoGiro[];
  /** El usuario puede anular/corregir este giro (administrador, o quien lo giró dentro del plazo). */
  puedeAnular: boolean;
  /** Plata del giro de OC usada en algo que no es de las OC. */
  otrosGastos: OtroGastoGiro[] | null;
}

export interface OtroGastoGiro {
  conceptoCajaId: number;
  concepto: string;
  valor: number;
}

export interface CrearGiro {
  beneficiarioId: number;
  /** null cuando el giro paga OC: el servidor pone el concepto fijo de pago de OC. */
  conceptoId: number | null;
  valorEntregado: number;
  nota: string | null;
  ordenesCompraIds: number[];
}

export interface ResultadoArqueo {
  saldoSistema: number;
  efectivoContado: number;
  diferencia: number;
  ajuste: MovimientoCaja | null;
}

export const ETIQUETA_MOVIMIENTO: Record<TipoMovimientoCaja, string> = {
  Recarga: 'Recarga',
  Giro: 'Giro',
  Vuelta: 'Vuelta',
  Reintegro: 'Reintegro',
  Ajuste: 'Ajuste (arqueo)'
};

export const ETIQUETA_ESTADO_GIRO: Record<EstadoGiroCaja, string> = {
  Abierto: 'Por legalizar',
  VueltaPendiente: 'Vuelta pendiente',
  Cerrado: 'Cerrado',
  Anulado: 'Anulado'
};
