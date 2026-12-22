export interface Rol {
  id: number;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  // Permiso administrativo transversal: puede buscar y devolver CUALQUIER documento, sin importar
  // su paso actual ni si tiene el rol habilitado ahí — ver Rol.PuedeDevolverCualquierDocumento
  // en el backend.
  puedeDevolverCualquierDocumento: boolean;
  // Control de alistamiento — ver Rol.PuedeGestionarAlistamiento/PuedeVerAlistamiento en el backend.
  puedeGestionarAlistamiento: boolean;
  puedeVerAlistamiento: boolean;
  // Módulo de Cuentas por Pagar — ver Rol.PuedeVerCuentasPorPagar en el backend.
  puedeVerCuentasPorPagar: boolean;
  // Menú "Pagos" — ver Rol.PuedePagarCuentas en el backend.
  puedePagarCuentas?: boolean;
  puedeGestionarAlistamientoFerrealiados?: boolean;
  puedeVerAlistamientoFerrealiados?: boolean;
  // Consulta de pagos, solo lectura + reporte por correo de cada lote (2026-11-23) — ver Rol.PuedeConsultarPagos.
  puedeConsultarPagos?: boolean;
  // Conciliación de facturas de proveedor vs OC (2026-11-24) — ver Rol.PuedeVerConciliacion en el backend.
  puedeVerConciliacion?: boolean;
  // Cotizaciones creadas desde el portal en World Office (2026-11-25) — ver Rol.PuedeCrearCotizaciones en el backend.
  puedeCrearCotizaciones?: boolean;
  // Facturas de proveedor automáticas (2026-12-07) — ver Rol.PuedeContabilizarFacturasProveedor en el backend.
  puedeContabilizarFacturasProveedor?: boolean;
  // Órdenes de compra creadas desde el portal en WO (2026-12-21) — ver Rol.PuedeCrearOrdenesCompra en el backend.
  puedeCrearOrdenesCompra?: boolean;
  // Cajas menores (2026-11-27): administrador y girador de cada caja.
  puedeAdministrarCajaJimaco?: boolean;
  puedeGirarCajaJimaco?: boolean;
  puedeAdministrarCajaFerrealiados?: boolean;
  puedeGirarCajaFerrealiados?: boolean;
}

export interface RolCrear {
  nombre: string;
  descripcion: string | null;
  puedeDevolverCualquierDocumento: boolean;
  puedeGestionarAlistamiento: boolean;
  puedeVerAlistamiento: boolean;
  // Módulo de Cuentas por Pagar — ver Rol.PuedeVerCuentasPorPagar en el backend.
  puedeVerCuentasPorPagar: boolean;
  // Menú "Pagos" — ver Rol.PuedePagarCuentas en el backend.
  puedePagarCuentas?: boolean;
  puedeGestionarAlistamientoFerrealiados?: boolean;
  puedeVerAlistamientoFerrealiados?: boolean;
  // Consulta de pagos, solo lectura + reporte por correo de cada lote (2026-11-23) — ver Rol.PuedeConsultarPagos.
  puedeConsultarPagos?: boolean;
  // Conciliación de facturas de proveedor vs OC (2026-11-24) — ver Rol.PuedeVerConciliacion en el backend.
  puedeVerConciliacion?: boolean;
  // Cotizaciones creadas desde el portal en World Office (2026-11-25) — ver Rol.PuedeCrearCotizaciones en el backend.
  puedeCrearCotizaciones?: boolean;
  // Facturas de proveedor automáticas (2026-12-07) — ver Rol.PuedeContabilizarFacturasProveedor en el backend.
  puedeContabilizarFacturasProveedor?: boolean;
  // Órdenes de compra creadas desde el portal en WO (2026-12-21) — ver Rol.PuedeCrearOrdenesCompra en el backend.
  puedeCrearOrdenesCompra?: boolean;
  // Cajas menores (2026-11-27): administrador y girador de cada caja.
  puedeAdministrarCajaJimaco?: boolean;
  puedeGirarCajaJimaco?: boolean;
  puedeAdministrarCajaFerrealiados?: boolean;
  puedeGirarCajaFerrealiados?: boolean;
}

export interface RolActualizar {
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  puedeDevolverCualquierDocumento: boolean;
  puedeGestionarAlistamiento: boolean;
  puedeVerAlistamiento: boolean;
  // Módulo de Cuentas por Pagar — ver Rol.PuedeVerCuentasPorPagar en el backend.
  puedeVerCuentasPorPagar: boolean;
  // Menú "Pagos" — ver Rol.PuedePagarCuentas en el backend.
  puedePagarCuentas?: boolean;
  puedeGestionarAlistamientoFerrealiados?: boolean;
  puedeVerAlistamientoFerrealiados?: boolean;
  // Consulta de pagos, solo lectura + reporte por correo de cada lote (2026-11-23) — ver Rol.PuedeConsultarPagos.
  puedeConsultarPagos?: boolean;
  // Conciliación de facturas de proveedor vs OC (2026-11-24) — ver Rol.PuedeVerConciliacion en el backend.
  puedeVerConciliacion?: boolean;
  // Cotizaciones creadas desde el portal en World Office (2026-11-25) — ver Rol.PuedeCrearCotizaciones en el backend.
  puedeCrearCotizaciones?: boolean;
  // Facturas de proveedor automáticas (2026-12-07) — ver Rol.PuedeContabilizarFacturasProveedor en el backend.
  puedeContabilizarFacturasProveedor?: boolean;
  // Órdenes de compra creadas desde el portal en WO (2026-12-21) — ver Rol.PuedeCrearOrdenesCompra en el backend.
  puedeCrearOrdenesCompra?: boolean;
  // Cajas menores (2026-11-27): administrador y girador de cada caja.
  puedeAdministrarCajaJimaco?: boolean;
  puedeGirarCajaJimaco?: boolean;
  puedeAdministrarCajaFerrealiados?: boolean;
  puedeGirarCajaFerrealiados?: boolean;
}
