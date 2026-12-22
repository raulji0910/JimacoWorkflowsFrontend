import { Routes } from '@angular/router';
import { authGuard, adminGuard, puedeDevolverCualquierDocumentoGuard, puedeVerAlistamientoGuard, puedeVerAlistamientoFerrealiadosGuard, puedeVerCuentasPorPagarGuard, puedeVerPagosGuard, puedeVerSeguimientoPagosGuard, puedeVerConciliacionGuard, puedeVerFacturasProveedorGuard, puedeCrearCotizacionesGuard,
  puedeCrearOrdenesCompraGuard, puedeVerCajasGuard } from './core/guards/auth.guard';
import { cambiosSinGuardarGuard } from './core/guards/cambios-sin-guardar.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login.component').then((m) => m.LoginComponent)
  },
  {
    // Fuera del authGuard a propósito: se accede desde el link del correo de notificación, sin
    // sesión iniciada — la autorización la da el token de la URL, no el login normal.
    path: 'accion-correo/:id',
    loadComponent: () => import('./features/accion-correo/accion-correo.component').then((m) => m.AccionCorreoComponent)
  },
  {
    path: '',
    loadComponent: () => import('./layout/layout.component').then((m) => m.LayoutComponent),
    canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'pendientes', pathMatch: 'full' },
      {
        path: 'pendientes',
        loadComponent: () => import('./features/documentos/pendientes-list.component').then((m) => m.PendientesListComponent)
      },
      {
        path: 'documentos/nuevo',
        loadComponent: () => import('./features/documentos/documento-nuevo.component').then((m) => m.DocumentoNuevoComponent)
      },
      {
        path: 'documentos/mios',
        loadComponent: () =>
          import('./features/documentos/mis-documentos-list.component').then((m) => m.MisDocumentosListComponent)
      },
      {
        path: 'documentos/buscar',
        loadComponent: () => import('./features/documentos/buscar-documento.component').then((m) => m.BuscarDocumentoComponent),
        canActivate: [puedeDevolverCualquierDocumentoGuard]
      },
      {
        path: 'documentos/:id',
        loadComponent: () => import('./features/documentos/documento-detalle.component').then((m) => m.DocumentoDetalleComponent)
      },
      {
        path: 'alistamiento',
        loadComponent: () =>
          import('./features/alistamiento/alistamiento-dashboard.component').then((m) => m.AlistamientoDashboardComponent),
        canActivate: [puedeVerAlistamientoGuard]
      },
      {
        path: 'alistamiento/:id',
        loadComponent: () =>
          import('./features/alistamiento/hoja-alistamiento-detalle.component').then((m) => m.HojaAlistamientoDetalleComponent),
        canActivate: [puedeVerAlistamientoGuard],
        canDeactivate: [cambiosSinGuardarGuard]
      },
      // FERREALIADOS (2026-11-13): los mismos componentes, con la empresa en data — mismas reglas y alertas.
      {
        path: 'alistamiento-ferrealiados',
        loadComponent: () =>
          import('./features/alistamiento/alistamiento-dashboard.component').then((m) => m.AlistamientoDashboardComponent),
        canActivate: [puedeVerAlistamientoFerrealiadosGuard],
        data: { empresa: 'Ferrealiados' }
      },
      {
        path: 'alistamiento-ferrealiados/:id',
        loadComponent: () =>
          import('./features/alistamiento/hoja-alistamiento-detalle.component').then((m) => m.HojaAlistamientoDetalleComponent),
        canActivate: [puedeVerAlistamientoFerrealiadosGuard],
        canDeactivate: [cambiosSinGuardarGuard],
        data: { empresa: 'Ferrealiados' }
      },
      {
        path: 'cuentas-por-pagar',
        loadComponent: () =>
          import('./features/cuentas-por-pagar/cuentas-por-pagar.component').then((m) => m.CuentasPorPagarComponent),
        canActivate: [puedeVerCuentasPorPagarGuard]
      },
      {
        // Antes que ':identificacion' — si no, "relacion" se tomaría como un NIT.
        path: 'cuentas-por-pagar/relacion',
        loadComponent: () =>
          import('./features/cuentas-por-pagar/relacion-pagos.component').then((m) => m.RelacionPagosComponent),
        canActivate: [puedeVerCuentasPorPagarGuard]
      },
      {
        path: 'cuentas-por-pagar/seguimiento',
        loadComponent: () =>
          import('./features/cuentas-por-pagar/seguimiento-pagos.component').then((m) => m.SeguimientoPagosComponent),
        canActivate: [puedeVerSeguimientoPagosGuard]
      },
      {
        path: 'pagos',
        loadComponent: () => import('./features/pagos/pagos.component').then((m) => m.PagosComponent),
        canActivate: [puedeVerPagosGuard]
      },
      {
        // Conciliación de facturas de proveedor (XML DIAN) vs OC de World Office (2026-11-24).
        path: 'conciliacion',
        loadComponent: () => import('./features/conciliacion/conciliacion.component').then((m) => m.ConciliacionComponent),
        canActivate: [puedeVerConciliacionGuard]
      },
      {
        // Facturas de proveedor automáticas: XML ↔ RPJ ↔ OC y la FCJ propuesta (2026-12-04, fase 1 sin grabar en WO).
        path: 'facturas-proveedor',
        loadComponent: () => import('./features/facturas-proveedor/facturas-proveedor.component').then((m) => m.FacturasProveedorComponent),
        canActivate: [puedeVerFacturasProveedorGuard]
      },
      {
        // Cotizaciones armadas en el portal y creadas en World Office (2026-11-25).
        path: 'cotizaciones',
        loadComponent: () => import('./features/cotizaciones/cotizaciones-list.component').then((m) => m.CotizacionesListComponent),
        canActivate: [puedeCrearCotizacionesGuard]
      },
      {
        path: 'cotizaciones/nueva',
        loadComponent: () => import('./features/cotizaciones/cotizacion-editor.component').then((m) => m.CotizacionEditorComponent),
        canActivate: [puedeCrearCotizacionesGuard],
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'cotizaciones/:id',
        loadComponent: () => import('./features/cotizaciones/cotizacion-editor.component').then((m) => m.CotizacionEditorComponent),
        canActivate: [puedeCrearCotizacionesGuard],
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        // Órdenes de compra armadas en el portal, creadas en WO y metidas solas al flujo (2026-12-21).
        path: 'ordenes-compra',
        loadComponent: () => import('./features/ordenes-compra/ordenes-compra-list.component').then((m) => m.OrdenesCompraListComponent),
        canActivate: [puedeCrearOrdenesCompraGuard]
      },
      {
        path: 'ordenes-compra/nueva',
        loadComponent: () => import('./features/ordenes-compra/orden-compra-editor.component').then((m) => m.OrdenCompraEditorComponent),
        canActivate: [puedeCrearOrdenesCompraGuard],
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        path: 'ordenes-compra/:id',
        loadComponent: () => import('./features/ordenes-compra/orden-compra-editor.component').then((m) => m.OrdenCompraEditorComponent),
        canActivate: [puedeCrearOrdenesCompraGuard],
        canDeactivate: [cambiosSinGuardarGuard]
      },
      {
        // Cajas menores de efectivo (2026-11-27).
        path: 'cajas',
        loadComponent: () => import('./features/cajas/cajas-list.component').then((m) => m.CajasListComponent),
        canActivate: [puedeVerCajasGuard]
      },
      {
        path: 'cajas/:id',
        loadComponent: () => import('./features/cajas/caja-detalle.component').then((m) => m.CajaDetalleComponent),
        canActivate: [puedeVerCajasGuard]
      },
      {
        path: 'cuentas-por-pagar/:identificacion',
        loadComponent: () =>
          import('./features/cuentas-por-pagar/proveedor-cuentas-por-pagar.component').then((m) => m.ProveedorCuentasPorPagarComponent),
        canActivate: [puedeVerCuentasPorPagarGuard]
      },
      {
        path: 'admin/roles',
        loadComponent: () => import('./features/admin/roles/roles-list.component').then((m) => m.RolesListComponent),
        canActivate: [adminGuard]
      },
      {
        path: 'admin/usuarios',
        loadComponent: () => import('./features/admin/usuarios/usuarios-list.component').then((m) => m.UsuariosListComponent),
        canActivate: [adminGuard]
      },
      {
        path: 'admin/tipos-documento',
        loadComponent: () =>
          import('./features/admin/tipos-documento/tipos-documento-list.component').then((m) => m.TiposDocumentoListComponent),
        canActivate: [adminGuard]
      },
      {
        path: 'admin/cuentas-por-pagar',
        loadComponent: () =>
          import('./features/admin/configuracion-cuentas-por-pagar/configuracion-cuentas-por-pagar.component').then(
            (m) => m.ConfiguracionCuentasPorPagarComponent
          ),
        canActivate: [adminGuard]
      },
      {
        // Prefijo e interruptor de la creación de cotizaciones en WO (2026-11-26).
        path: 'admin/cotizaciones',
        loadComponent: () =>
          import('./features/admin/configuracion-cotizaciones/configuracion-cotizaciones.component').then(
            (m) => m.ConfiguracionCotizacionesComponent
          ),
        canActivate: [adminGuard]
      },
      {
        path: 'admin/flujos',
        loadComponent: () => import('./features/admin/flujos/flujos-list.component').then((m) => m.FlujosListComponent),
        canActivate: [adminGuard]
      }
    ]
  },
  { path: '**', redirectTo: '' }
];
