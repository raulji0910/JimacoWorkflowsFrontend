// Facturas de proveedor automáticas (2026-12-04), fase 1: XML DIAN ↔ remisiones de proveedor (RPJ) ↔ OC,
// con la FCJ que propone el sistema. Todavía no escribe en World Office.

export type EstadoFacturaAutomatica =
  | 'Lista'
  | 'RevisarRetenciones'
  | 'Diferencia'
  | 'FaltaRemision'
  | 'Manual'
  | 'Registrada'
  | 'PorCrear'
  | 'CreadaEnWO'
  | 'ErrorCreacion';
export type ResultadoComparacion = 'Coincide' | 'Difiere' | 'SinRemision' | 'SinDatos';

export interface FacturaAutomatica {
  facturaId: number;
  numero: string;
  fechaEmision: string;
  nitProveedor: string;
  nombreProveedor: string;
  subtotal: number;
  iva: number;
  total: number;
  estado: EstadoFacturaAutomatica;
  remisiones: number[];
  ordenesCompra: number[];
  diferenciaSubtotal: number | null;
  diferenciaIva: number | null;
  reteFuente: number | null;
  reteIca: number | null;
  netoAPagar: number | null;
  contado: boolean | null;
  detalle: string;
  avisos: string[];
  facturaCompraNumero: number | null;
  comparacion: ResultadoComparacion | null;
  diferenciasComparacion: string[];
  propuestaSegura: boolean | null;
  // Tercer lado del cruce: lo recibido a precio de la OC y la diferencia con la remisión.
  valorSegunOrdenCompra: number | null;
  diferenciaOrdenCompra: number | null;
  cuadraOrdenCompra: boolean | null;
  // Fase 2: la aprobación / creación en WO.
  creacionId: number | null;
  documentoWO: string | null;
  mensajeError: string | null;
  aprobadoPor: string | null;
  fechaAprobacion: string | null;
}

export interface RemisionSinFactura {
  numero: number;
  fecha: string;
  nitProveedor: string;
  nombreProveedor: string;
  subtotal: number;
  iva: number;
  ordenesCompra: number[];
  dias: number;
  elaboro: string | null;
  idAsientoContable: number;
}

export interface DetalleRemisionSinFactura {
  remision: RemisionSinFactura;
  detalle: RemisionDetalle;
  ordenesCompra: OrdenCompraCruce[];
  valorSegunOrdenCompra: number;
  cuadraOrdenCompra: boolean;
  facturasDelProveedor: FacturaAutomatica[];
}

export interface ResumenFacturasAutomaticas {
  listas: number;
  revisarRetenciones: number;
  conDiferencia: number;
  faltaRemision: number;
  manuales: number;
  registradas: number;
  coinciden: number;
  difieren: number;
  remisionesSinFactura: number;
  aprobadas: number;
  conError: number;
}

export interface ConfiguracionFacturasProveedor {
  toleranciaPesos: number;
  valorUvt: number;
  umbralReteFuenteUvt: number;
  umbralReteIcaUvt: number;
  tarifaReteFuente: number;
  prefijoFacturaCompra: string;
  crearEnWorldOffice: boolean;
  fechaActualizacion: string | null;
  actualizadoPor: string | null;
  // Desde qué fecha toma el módulo facturas y remisiones ('yyyy-MM-dd').
  fechaInicio: string;
}

export interface BandejaFacturasProveedor {
  desde: string;
  hasta: string;
  resumen: ResumenFacturasAutomaticas;
  facturas: FacturaAutomatica[];
  remisionesSinFactura: RemisionSinFactura[];
  ultimaSincronizacionRemisiones: string | null;
  configuracion: ConfiguracionFacturasProveedor;
}

export interface LineaAsiento {
  cuenta: string;
  concepto: string;
  debito: number;
  credito: number;
}

export interface FcjPropuesta {
  base: number;
  iva: number;
  reteFuente: number;
  tasaReteFuente: number;
  cuentaReteFuente: string;
  criterioReteFuente: string;
  reteIca: number;
  tarifaIcaPorMil: number;
  criterioReteIca: string;
  contado: boolean;
  cuentaCredito: string;
  netoAPagar: number;
  retencionesSeguras: boolean;
  avisos: string[];
  asiento: LineaAsiento[];
  nota: string;
}

export interface RenglonXml {
  codigo: string | null;
  descripcion: string;
  cantidad: number;
  valorUnitario: number;
  subtotal: number;
  porcentajeIva: number | null;
}

export interface RenglonRemision {
  codigo: string | null;
  descripcion: string;
  cantidad: number;
  valorUnitario: number;
  base: number;
  porcentajeIva: number;
  cuentaInventario: string | null;
  numeroOrdenCompra: number | null;
  cantidadOrdenCompra: number | null;
  valorUnitarioOrdenCompra: number | null;
}

export interface OrdenCompraCruce {
  numero: number;
  fecha: string | null;
  emisor: string | null;
  subtotal: number | null;
  iva: number | null;
  recibidoEnEstaFactura: number;
  recibidoAPrecioOc: number;
}

export interface RemisionDetalle {
  numero: number;
  fecha: string;
  elaboro: string | null;
  subtotal: number;
  iva: number;
  renglones: RenglonRemision[];
}

export interface FacturaCompraRegistrada {
  numero: number;
  fecha: string;
  base: number;
  iva: number;
  reteFuente: number;
  reteIca: number;
  reteIva: number;
  contado: boolean;
  neto: number;
}

export interface DetalleFacturaAutomatica {
  factura: FacturaAutomatica;
  renglonesFactura: RenglonXml[];
  remisiones: RemisionDetalle[];
  propuesta: FcjPropuesta | null;
  retencionesXml: { reteFuente: number; reteIca: number; reteIva: number };
  facturaCompra: FacturaCompraRegistrada | null;
  ordenesCompra: OrdenCompraCruce[] | null;
}

export type ActualizarConfiguracionFacturasProveedor = Pick<
  ConfiguracionFacturasProveedor,
  | 'toleranciaPesos'
  | 'valorUvt'
  | 'umbralReteFuenteUvt'
  | 'umbralReteIcaUvt'
  | 'tarifaReteFuente'
  | 'prefijoFacturaCompra'
  | 'crearEnWorldOffice'
  | 'fechaInicio'
>;

export interface AprobacionFactura {
  facturaId: number;
  revisada?: boolean;
  reteFuente?: number | null;
  reteIca?: number | null;
}

export interface CrearFacturasCompraResultado {
  aprobadas: number;
  rechazadas: string[];
}

// ---- FCJ de gasto (2026-12-09): facturas "Manuales" (sin remisión) que se graban como FC con producto de servicio ----

/** Una cuenta del selector (la lista del pago extraordinario) y si tiene producto de servicio en WO. */
export interface CuentaGastoOpcion {
  id: number;
  nombre: string;
  grupo: string | null;
  codigoCuenta: string;
  codigoProducto: string | null;
  disponible: boolean;
}

/** 1 = contado (caja), 2 = crédito (cuenta por pagar). */
export type FormaPagoGasto = 1 | 2;

export interface RenglonGastoSeleccion {
  porcentajeIva: number;
  tipoGiroId: number | null;
}

export interface FacturaGastoSeleccion {
  facturaId: number;
  formaPago: FormaPagoGasto;
  renglones: RenglonGastoSeleccion[];
  revisada?: boolean;
  /** El IVA que el contador le cambió a líneas del XML (índice = posición de la línea). */
  cambiosIva?: { indice: number; porcentajeIva: number }[];
}

/** Una línea del XML: el IVA que trae y el que se usa en la FCJ. */
export interface LineaGasto {
  indice: number;
  descripcion: string;
  cantidad: number;
  subtotal: number;
  porcentajeIvaXml: number | null;
  porcentajeIva: number;
}

/** Un renglón de la FCJ: las líneas del XML de una misma tasa de IVA. */
export interface GrupoIvaGasto {
  porcentajeIva: number;
  base: number;
  iva: number;
  descripciones: string[];
  tipoGiroId: number | null;
  sugerida: boolean;
}

export interface FacturaGastoPrevisualizacion {
  facturaId: number;
  numero: string;
  fechaEmision: string;
  nitProveedor: string;
  nombreProveedor: string;
  subtotal: number;
  iva: number;
  total: number;
  formaPago: FormaPagoGasto;
  grupos: GrupoIvaGasto[];
  propuesta: (FcjPropuesta & { reteIva?: number }) | null;
  error: string | null;
  tipoProveedor: string | null;
  lineas: LineaGasto[] | null;
}
