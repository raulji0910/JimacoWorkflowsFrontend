import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { TerceroUsuario, Usuario, UsuarioActualizar, UsuarioCrear } from '../../../core/models/usuario.model';
import { Rol } from '../../../core/models/rol.model';
import { UsuarioService } from '../../../core/services/usuario.service';

export interface UsuarioFormDialogData {
  usuario: Usuario | null;
  roles: Rol[];
}

@Component({
  selector: 'app-usuario-form-dialog',
  standalone: true,
  imports: [
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
    MatIconModule,
    MatAutocompleteModule
  ],
  templateUrl: './usuario-form-dialog.component.html'
})
export class UsuarioFormDialogComponent {
  private readonly dialogRef = inject(MatDialogRef<UsuarioFormDialogComponent>);
  private readonly usuarioService = inject(UsuarioService);
  private readonly snackBar = inject(MatSnackBar);
  readonly data = inject<UsuarioFormDialogData>(MAT_DIALOG_DATA);

  readonly editando = this.data.usuario !== null;

  nombre = this.data.usuario?.nombre ?? '';
  email = this.data.usuario?.email ?? '';
  telefono = this.data.usuario?.telefono ?? '';
  usuarioWO = this.data.usuario?.usuarioWO ?? '';
  usuarioWOFerrealiados = this.data.usuario?.usuarioWOFerrealiados ?? '';
  nombresCompletosWO = this.data.usuario?.nombresCompletosWO ?? '';
  activo = this.data.usuario?.activo ?? true;
  password = '';
  readonly rolesIds = signal<number[]>(this.data.usuario?.roles.map((r) => r.id) ?? []);

  // Persona de WO ("Elaborado por", 2026-11-30): se busca por nombre o cédula en vez de escribir el IdTercero.
  readonly persona = signal<TerceroUsuario | null>(
    this.data.usuario?.idTerceroWO
      ? {
          idTerceroWO: this.data.usuario.idTerceroWO,
          identificacion: this.data.usuario.terceroWOIdentificacion ?? '',
          nombre: this.data.usuario.terceroWONombre ?? `Tercero ${this.data.usuario.idTerceroWO}`
        }
      : null
  );
  textoPersona = this.persona()?.nombre ?? '';
  readonly opcionesPersona = signal<TerceroUsuario[]>([]);
  /** Sugerencia a partir del usuario de WO (ej. "YAZMIN RENDON" → YAZMIN RENDON RODRIGUEZ). */
  readonly sugerencia = signal<TerceroUsuario | null>(null);
  readonly error = signal<string | null>(null);
  private readonly busquedaPersona$ = new Subject<string>();
  private readonly busquedaSugerencia$ = new Subject<string>();

  /** El rol que crea cotizaciones exige los dos datos de WO. */
  readonly rolCotizaciones = computed(() =>
    this.data.roles.find((r) => r.activo && (r.puedeCrearCotizaciones || r.puedeCrearOrdenesCompra) && this.rolesIds().includes(r.id)) ?? null
  );

  constructor() {
    const buscar = (texto: string) =>
      texto.trim().length < 3 ? of([] as TerceroUsuario[]) : this.usuarioService.buscarTercerosWO(texto.trim()).pipe(catchError(() => of([] as TerceroUsuario[])));
    this.busquedaPersona$
      .pipe(debounceTime(250), distinctUntilChanged(), switchMap(buscar), takeUntilDestroyed())
      .subscribe((lista) => this.opcionesPersona.set(lista));
    this.busquedaSugerencia$
      .pipe(debounceTime(400), distinctUntilChanged(), switchMap(buscar), takeUntilDestroyed())
      .subscribe((lista) => this.sugerencia.set(this.persona() ? null : (lista[0] ?? null)));
    if (!this.persona() && this.usuarioWO) this.busquedaSugerencia$.next(this.usuarioWO);
  }

  nombrePersona = (p: TerceroUsuario | string | null): string => (typeof p === 'string' ? p : (p?.nombre ?? ''));

  buscarPersona(texto: unknown): void {
    // Al elegir una opción llega el objeto, no el texto.
    if (typeof texto !== 'string') return;
    this.textoPersona = texto;
    this.persona.set(null);
    this.busquedaPersona$.next(texto);
  }

  elegirPersona(p: TerceroUsuario): void {
    this.persona.set(p);
    this.textoPersona = p.nombre;
    this.sugerencia.set(null);
    this.error.set(null);
  }

  quitarPersona(): void {
    this.persona.set(null);
    this.textoPersona = '';
    this.opcionesPersona.set([]);
  }

  cambioUsuarioWO(texto: string): void {
    this.usuarioWO = texto;
    if (!this.persona()) this.busquedaSugerencia$.next(texto);
  }

  /** Lo que falta para el rol de cotizaciones (vacío = completo). */
  private faltantesWO(): string[] {
    if (!this.rolCotizaciones()) return [];
    const faltan: string[] = [];
    if (!this.usuarioWO.trim()) faltan.push('el usuario de World Office');
    if (!this.persona()) faltan.push('la persona de World Office ("Elaborado por")');
    return faltan;
  }

  // Restablecer contraseña: acción aparte del resto del formulario — se manda apenas se confirma,
  // no espera al "Guardar" general (que no toca la contraseña de un usuario existente).
  readonly mostrarRestablecer = signal(false);
  readonly restableciendo = signal(false);
  passwordNueva = '';

  restablecerPassword(): void {
    if (!this.data.usuario || this.passwordNueva.length < 6) return;

    this.restableciendo.set(true);
    this.usuarioService.restablecerPassword(this.data.usuario.id, { passwordNueva: this.passwordNueva }).subscribe({
      next: () => {
        this.restableciendo.set(false);
        this.mostrarRestablecer.set(false);
        this.passwordNueva = '';
        this.snackBar.open('Contraseña restablecida', 'Cerrar', { duration: 3000 });
      },
      error: (error) => {
        this.restableciendo.set(false);
        const mensaje = error?.error?.mensaje ?? 'No se pudo restablecer la contraseña.';
        this.snackBar.open(mensaje, 'Cerrar', { duration: 4000 });
      }
    });
  }

  guardar(): void {
    if (!this.nombre.trim() || !this.email.trim() || (!this.editando && !this.password)) return;
    const faltan = this.faltantesWO();
    if (faltan.length) {
      this.error.set(`El rol "${this.rolCotizaciones()!.nombre}" crea documentos en World Office: falta ${faltan.join(' y ')}.`);
      return;
    }
    const idTerceroWO = this.persona()?.idTerceroWO ?? null;

    if (this.editando) {
      const dto: UsuarioActualizar = {
        nombre: this.nombre,
        email: this.email,
        telefono: this.telefono || null,
        usuarioWO: this.usuarioWO || null,
        usuarioWOFerrealiados: this.usuarioWOFerrealiados.trim() || null,
        nombresCompletosWO: this.nombresCompletosWO || null,
        idTerceroWO,
        activo: this.activo,
        rolesIds: this.rolesIds()
      };
      this.dialogRef.close(dto);
    } else {
      const dto: UsuarioCrear = {
        nombre: this.nombre,
        email: this.email,
        password: this.password,
        telefono: this.telefono || null,
        usuarioWO: this.usuarioWO || null,
        usuarioWOFerrealiados: this.usuarioWOFerrealiados.trim() || null,
        nombresCompletosWO: this.nombresCompletosWO || null,
        idTerceroWO,
        rolesIds: this.rolesIds()
      };
      this.dialogRef.close(dto);
    }
  }

  cancelar(): void {
    this.dialogRef.close(null);
  }
}
