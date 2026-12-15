/** Una OC que comparte una Hoja de Alistamiento con otras — ver OcVinculadaAlistamientoDto en el backend. */
export interface OcVinculadaAlistamiento {
  instanciaDocumentoId: number;
  numeroReferencia: string | null;
}

/**
 * Una fila del dashboard de alistamiento — ver HojaAlistamientoResumenDto en el backend. Una misma
 * Cotización puede estar ligada a más de una OC; acá aparece una sola vez y `ocs` lista todas las
 * que la comparten.
 */
export interface HojaAlistamientoResumen {
  documentoVinculadoId: number;
  ocs: OcVinculadaAlistamiento[];
  numeroReferenciaHoja: string;
  cliente: string | null;
  campoEntrega: string | null;
  elaboradoPor: string | null;
  // Cuándo Gerencia Comercial aprobó el primer paso de la OC (no cuándo se generó la hoja) — es el
  // reloj real de Transporte, ver HojaAlistamientoService en el backend.
  fechaAprobacionComercial: string;
  completa: boolean;
  enAlerta: boolean;
  totalRenglones: number;
  renglonesCompletos: number;
  // Informativo para Logística — valor completo del documento (misma fórmula que el PDF real).
  total: number;
  // Remisionado por renglón (2026-10-26) — ver nota en RenglonHojaAlistamiento. `remisionado` =
  // TODOS los renglones al 100%; `remisionadoParcial` = algo llegó pero no todo. Independiente de
  // `completa` — una hoja puede estar atrasada/incompleta en Alistamiento Y remisionada en World
  // Office al mismo tiempo.
  remisionado: boolean;
  remisionadoParcial: boolean;
  // Cuándo pasó a completa (2026-11-11) — null si está incompleta o si se completó antes de existir
  // este dato. Las de las últimas 24 h suben arriba en "Viendo todas" y en "Ver completas".
  fechaCompletada?: string | null;
}

export interface ActualizarCantidadRenglon {
  renglonId: number;
  cantidadDisponible: number;
}

export interface ActualizarCantidadesDisponibles {
  renglones: ActualizarCantidadRenglon[];
}

/** Una Remisión real de World Office que aportó cantidad a un renglón puntual — un mismo renglón puede tener varias si se despachó en partes. */
export interface DespachoRemision {
  numeroRemision: string;
  fecha: string;
  cantidad: number;
}

/** Un renglón visto desde la Hoja de Alistamiento propia (sin los datos de precio/IVA, no aplican acá). */
export interface RenglonHojaAlistamiento {
  id: number;
  codigo: string | null;
  descripcion: string;
  cantidad: number;
  unidadMedida: string | null;
  cantidadDisponible: number;
  // Remisionado (2026-10-26) — suma de despachosRemision, informativo (ya está implícito en la lista).
  cantidadRemisionada: number;
  despachosRemision: DespachoRemision[];
  // ---- Llegadas por RPJ (2026-12-15) — ver usaLlegadasRpj en HojaAlistamientoDetalle ----
  cantidadRecibida?: number;
  cantidadComprada?: number;
  // Lo que Logística marcó como sacado de inventario.
  cantidadInventario?: number;
  // Comprado en OC que todavía no llega por RPJ.
  faltaPorLlegar?: number;
  // Lo que no se compró en ninguna OC de la COT (o la OC compartida no alcanzó): sale de inventario.
  debeSalirDeInventario?: number;
  llegadas?: LlegadaRpj[] | null;
  /** Lo marcado a mano antes de las RPJ que todavía sostiene el disponible (se respeta). */
  marcadoAntesDeRpj?: number | null;
  // Solo en el navegador: el valor que edita el input (inventario si la hoja usa RPJ, si no el
  // disponible de siempre). Se llena al cargar.
  valorManual?: number;
}

/** Una llegada por RPJ a una OC de la COT, con la cantidad que le tocó a esta hoja (2026-12-15). */
export interface LlegadaRpj {
  numeroOrdenCompra: string;
  numeroRemisionProveedor: string;
  fecha: string;
  cantidad: number;
}

/** Algo comprado/recibido en una OC de la COT con un código que la COT no tiene — informativo. */
export interface ProductoFueraDeCotizacion {
  codigo: string | null;
  descripcion: string;
  numeroOrdenCompra: string;
  comprada: number;
  recibida: number;
}

/** La Hoja de Alistamiento como pantalla propia — ver HojaAlistamientoDetalleDto en el backend. */
export interface HojaAlistamientoDetalle {
  id: number;
  ocs: OcVinculadaAlistamiento[];
  numeroReferencia: string;
  cliente: string | null;
  direccion: string | null;
  ciudad: string | null;
  telefono: string | null;
  campoEntrega: string | null;
  fechaAprobacionComercial: string;
  completa: boolean;
  // Informativo para Logística — misma fórmula que el PDF real de la Hoja de Alistamiento.
  subtotal: number;
  totalIva: number;
  total: number;
  remisionado: boolean;
  remisionadoParcial: boolean;
  renglones: RenglonHojaAlistamiento[];
  // Llegadas por RPJ (2026-12-15): true cuando lo recibido se calcula solo desde las RPJ de World
  // Office — el campo manual pasa a ser "De inventario". Por ahora solo Jimaco.
  usaLlegadasRpj?: boolean;
  llegadasActualizadas?: string | null;
  productosFueraDeCotizacion?: ProductoFueraDeCotizacion[] | null;
}
