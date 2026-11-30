import { Rol } from './rol.model';

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  telefono: string | null;
  usuarioWO: string | null;
  nombresCompletosWO: string | null;
  /** Su usuario en el World Office de FERREALIADOS (vacío = el mismo de Jimaco). */
  usuarioWOFerrealiados?: string | null;
  /** Tercero "elaborado por" de WO para los documentos que crea desde el portal (ej. Laura = 9602). */
  idTerceroWO?: number | null;
  /** Nombre y cédula de esa persona en WO (2026-11-30), para mostrarla en el modal. */
  terceroWONombre?: string | null;
  terceroWOIdentificacion?: string | null;
  activo: boolean;
  roles: Rol[];
}

/** Persona (tercero) de World Office — "Elaborado por" de las cotizaciones. */
export interface TerceroUsuario {
  idTerceroWO: number;
  identificacion: string;
  nombre: string;
}

export interface UsuarioCrear {
  nombre: string;
  email: string;
  password: string;
  telefono: string | null;
  usuarioWO: string | null;
  nombresCompletosWO: string | null;
  /** Su usuario en el World Office de FERREALIADOS (vacío = el mismo de Jimaco). */
  usuarioWOFerrealiados?: string | null;
  /** Tercero "elaborado por" de WO para los documentos que crea desde el portal (ej. Laura = 9602). */
  idTerceroWO?: number | null;
  rolesIds: number[];
}

export interface UsuarioActualizar {
  nombre: string;
  email: string;
  telefono: string | null;
  usuarioWO: string | null;
  nombresCompletosWO: string | null;
  /** Su usuario en el World Office de FERREALIADOS (vacío = el mismo de Jimaco). */
  usuarioWOFerrealiados?: string | null;
  /** Tercero "elaborado por" de WO para los documentos que crea desde el portal (ej. Laura = 9602). */
  idTerceroWO?: number | null;
  activo: boolean;
  rolesIds: number[];
}

export interface CambiarPassword {
  passwordActual: string;
  passwordNueva: string;
}

export interface RestablecerPassword {
  passwordNueva: string;
}
