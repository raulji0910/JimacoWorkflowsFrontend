import { Directive, ElementRef, HostListener, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

const FORMATO = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });

/**
 * Campo de pesos con separador de miles mientras se escribe ("1.500.000"); el modelo recibe el número
 * (o null si está vacío). Solo enteros: en Colombia no se manejan centavos en caja ni en topes.
 * Uso: <input matInput appMiles [(ngModel)]="valor" />  (sin type="number").
 */
@Directive({
  selector: 'input[appMiles]',
  standalone: true,
  host: { inputmode: 'numeric', autocomplete: 'off' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => InputMilesDirective), multi: true }]
})
export class InputMilesDirective implements ControlValueAccessor {
  private readonly campo = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private alCambiar: (valor: number | null) => void = () => {};
  private alTocar: () => void = () => {};

  static formatear(valor: number | null | undefined): string {
    return valor === null || valor === undefined || isNaN(valor) ? '' : FORMATO.format(Math.trunc(valor));
  }

  writeValue(valor: number | null): void {
    this.campo.value = InputMilesDirective.formatear(valor);
  }

  registerOnChange(fn: (valor: number | null) => void): void {
    this.alCambiar = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.alTocar = fn;
  }

  setDisabledState(deshabilitado: boolean): void {
    this.campo.disabled = deshabilitado;
  }

  @HostListener('input')
  alEscribir(): void {
    const texto = this.campo.value;
    // Cuántos dígitos hay antes del cursor, para dejarlo en el mismo lugar después de poner los puntos.
    const cursor = this.campo.selectionStart ?? texto.length;
    const digitosAntes = texto.slice(0, cursor).replace(/\D/g, '').length;

    const digitos = texto.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 15);
    const valor = digitos ? Number(digitos) : null;
    const formateado = InputMilesDirective.formatear(valor);
    if (formateado !== texto) {
      this.campo.value = formateado;
      let posicion = 0;
      for (let vistos = 0; posicion < formateado.length && vistos < digitosAntes; posicion++) {
        if (/\d/.test(formateado[posicion])) vistos++;
      }
      this.campo.setSelectionRange(posicion, posicion);
    }
    this.alCambiar(valor);
  }

  @HostListener('blur')
  alSalir(): void {
    this.alTocar();
  }
}
