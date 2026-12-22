export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  nombre: string;
  email: string;
  roles: string[];
  // Si alguno de los roles del usuario tiene el permiso administrativo de buscar y devolver
  // cualquier documento — ver Rol.PuedeDevolverCualquierDocumento en el backend.
  puedeDevolverCualquierDocumento: boolean;
  // Control de alistamiento — ver Rol.PuedeGestionarAlistamiento/PuedeVerAlistamiento en el backend.
  puedeGestionarAlistamiento: boolean;
  puedeVerAlistamiento: boolean;
  // Módulo de Cuentas por Pagar — ver Rol.PuedeVerCuentasPorPagar en el backend.
  puedeVerCuentasPorPagar: boolean;
  // Menú "Pagos" (pagador de cuentas) — ver Rol.PuedePagarCuentas en el backend.
  puedePagarCuentas?: boolean;
  // Alistamiento de FERREALIADOS (2026-11-13) — dashboard aparte, permisos aparte.
  puedeGestionarAlistamientoFerrealiados?: boolean;
  puedeVerAlistamientoFerrealiados?: boolean;
  // Consulta de pagos, solo lectura (contable, 2026-11-23) — ver Rol.PuedeConsultarPagos en el backend.
  puedeConsultarPagos?: boolean;
  // Conciliación de facturas de proveedor vs OC (2026-11-24) — ver Rol.PuedeVerConciliacion en el backend.
  puedeVerConciliacion?: boolean;
  // Menú Cotizaciones (2026-11-25) — ver Rol.PuedeCrearCotizaciones en el backend.
  puedeCrearCotizaciones?: boolean;
  // Menú Cajas (2026-11-27): administrador o girador de alguna caja menor.
  puedeVerCajas?: boolean;
  // Facturas de proveedor automáticas (2026-12-07): aprueba las FCJ que se graban en WO.
  puedeContabilizarFacturasProveedor?: boolean;
  // Menú Órdenes de compra (2026-12-21) — ver Rol.PuedeCrearOrdenesCompra en el backend.
  puedeCrearOrdenesCompra?: boolean;
}
