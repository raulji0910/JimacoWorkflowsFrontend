// Órdenes de compra armadas en el portal, creadas en World Office y metidas solas al flujo de aprobación
// (2026-12-21) — ver Entidades/OrdenCompraPortal.cs en el backend.
import { EstadoCatalogo } from './cotizacion.model';

export type EstadoOrdenCompra = 'Borrador' | 'PorCrear' | 'Creada' | 'Error';

export interface UltimaCompra {
  idInventario: number;
  idTercero: number;
  proveedor: string;
  valorUnitario: number;
  iva: number;
  fecha: string;
  numeroOC: number;
}

export interface CatalogoOrdenCompra {
  bodegas: { idBodega: string; nombre: string }[];
  formasPago: { idFormaPago: number; nombre: string }[];
  camposMasDatos: { numero: number; etiqueta: string }[];
  observacionesSugeridas: string[];
  estado: EstadoCatalogo;
  fechaCotizaciones: string | null;
}

export interface CotizacionParaOcRenglon {
  orden: number;
  idInventario: number;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  cantidad: number;
  /** Precio de venta de la COT (referencia). */
  valorVenta: number;
  iva: number;
  nota: string | null;
  /** Ya pedido en OC de World Office que citan esta COT. */
  cantidadEnOrdenesCompra: number;
  /** En otras OC del portal que todavía no se reflejan en WO. */
  cantidadEnPortal: number;
  productoActivo: boolean;
  ultimaCompra: UltimaCompra | null;
}

export interface CotizacionParaOc {
  idAsientoContable: number;
  prefijo: string;
  numero: number;
  fecha: string;
  clienteNombre: string | null;
  clienteIdentificacion: string | null;
  vendedor: string | null;
  personalizado1: string | null;
  personalizado2: string | null;
  fechaSincronizacion: string;
  renglones: CotizacionParaOcRenglon[];
}

export interface OrdenCompraRenglonInput {
  idInventario: number;
  idBodega: string;
  cantidad: number;
  valorUnitario: number;
  /** Fracción (0.19); null = la del producto. */
  iva: number | null;
  nota: string | null;
}

export interface GuardarOrdenCompra {
  idTercero: number | null;
  idDireccion: number | null;
  idFormaPago: number | null;
  cotizacionOrigen: string | null;
  concepto: string | null;
  observaciones: string | null;
  masDatos: Record<number, string>;
  renglones: OrdenCompraRenglonInput[];
}

export interface OrdenCompraRenglon {
  orden: number;
  idInventario: number;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  idBodega: string;
  cantidad: number;
  valorUnitario: number;
  iva: number;
  nota: string | null;
  subtotal: number;
  valorIva: number;
  total: number;
}

export interface OrdenCompra {
  id: number;
  estado: EstadoOrdenCompra;
  usuarioId: number;
  usuarioNombre: string;
  idTercero: number | null;
  proveedorIdentificacion: string | null;
  proveedorNombre: string | null;
  idDireccion: number | null;
  direccionTexto: string | null;
  idFormaPago: number | null;
  formaPagoNombre: string | null;
  plazoDias: number;
  cotizacionOrigen: string | null;
  clienteCotizacion: string | null;
  concepto: string | null;
  observaciones: string | null;
  masDatos: Record<string, string>;
  subtotal: number;
  iva: number;
  total: number;
  totalCantidades: number;
  fechaCreacion: string;
  fechaActualizacion: string;
  fechaDocumento: string | null;
  fechaEnvio: string | null;
  prefijoWO: string | null;
  numeroWO: number | null;
  fechaCreacionWO: string | null;
  mensajeError: string | null;
  instanciaDocumentoId: number | null;
  estadoAprobacion: string | null;
  pasoActual: string | null;
  renglones: OrdenCompraRenglon[];
  /** Cómo va en World Office: EnEspera (paso 1 sin decidir), Pendiente (falta escribirlo en WO), Reflejada, Conflicto. */
  aprobacionEnWO: 'EnEspera' | 'Pendiente' | 'Reflejada' | 'Conflicto' | null;
  fechaEscrituraWO: string | null;
  conflictoWO: string | null;
}

export interface OrdenCompraResumen {
  id: number;
  estado: EstadoOrdenCompra;
  usuarioNombre: string;
  proveedorNombre: string | null;
  cotizacionOrigen: string | null;
  renglones: number;
  total: number;
  fechaActualizacion: string;
  fechaEnvio: string | null;
  prefijoWO: string | null;
  numeroWO: number | null;
  mensajeError: string | null;
  instanciaDocumentoId: number | null;
  estadoAprobacion: string | null;
  pasoActual: string | null;
}

/** Cómo se le muestra al usuario el estado de la OC en el flujo de aprobación (EstadoInstanciaDocumento del backend). */
export const ETIQUETA_APROBACION: Record<string, string> = {
  EnProceso: 'En aprobación',
  Devuelto: 'Devuelta',
  Completado: 'Aprobada',
  Rechazado: 'Rechazada'
};
