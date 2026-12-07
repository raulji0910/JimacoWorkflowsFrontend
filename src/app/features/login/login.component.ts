import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/services/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, MatCardModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatIconModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss'
})
export class LoginComponent {
  readonly version = environment.version;

  email = '';
  password = '';
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly mostrarPassword = signal(false);
  private readonly campoCorreo = viewChild<ElementRef<HTMLInputElement>>('campoCorreo');

  /**
   * Correos largos (2026-12-07): la letra del correo se achica lo justo para que se vea completo (mínimo 11 px).
   * Si ni así cabe, al salir del campo se muestra el comienzo del correo en vez del final.
   */
  ajustarCorreo(): void {
    const campo = this.campoCorreo()?.nativeElement;
    if (!campo) return;
    campo.style.fontSize = '';
    let tamano = parseFloat(getComputedStyle(campo).fontSize) || 16;
    while (campo.scrollWidth > campo.clientWidth + 1 && tamano > 11) {
      tamano -= 0.5;
      campo.style.fontSize = `${tamano}px`;
    }
  }

  mostrarInicioCorreo(): void {
    const campo = this.campoCorreo()?.nativeElement;
    if (campo) campo.scrollLeft = 0;
  }

  constructor(private readonly authService: AuthService, private readonly router: Router) {}

  ingresar(): void {
    if (!this.email || !this.password) return;

    this.cargando.set(true);
    this.error.set(null);

    this.authService.login({ email: this.email, password: this.password }).subscribe({
      next: () => {
        this.cargando.set(false);
        this.router.navigate(['/pendientes']);
      },
      error: () => {
        this.cargando.set(false);
        this.error.set('Credenciales inválidas. Verificá tu correo y contraseña.');
      }
    });
  }
}
