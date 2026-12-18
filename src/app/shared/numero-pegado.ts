// Números escritos o pegados desde Excel (2026-12-17). Un campo numérico del navegador leía "54.555"
// (cincuenta y cuatro mil, con punto de miles) como 54,555. Acá se interpreta como lo escribiría una
// persona en Colombia, venga el Excel en español o en inglés:
//  - Se quitan "$", "COP" y los espacios.
//  - Con punto y coma a la vez, el ÚLTIMO de los dos es el decimal: "54.555,50" y "54,555.50" → 54555.5.
//  - Con un solo tipo de separador: si aparece varias veces es de miles ("1.234.567"); si aparece una vez
//    seguido de exactamente 3 dígitos también es de miles ("54.555", "1,500"), salvo que adelante haya
//    solo un cero ("0.500" → 0,5); en cualquier otro caso es el decimal ("5005,5", "12.75").

/** El número que quiso escribir la persona, o null si el texto no es un número. */
export function leerNumero(texto: string | null | undefined): number | null {
  if (texto == null) return null;
  let limpio = String(texto).replace(/COP/gi, '').replace(/[$\s  ']/g, '');
  if (limpio === '') return null;

  let signo = 1;
  if (limpio.startsWith('(') && limpio.endsWith(')')) {
    signo = -1;
    limpio = limpio.slice(1, -1);
  }
  if (limpio.startsWith('-')) {
    signo = -signo;
    limpio = limpio.slice(1);
  }
  if (!/^[\d.,]+$/.test(limpio) || !/\d/.test(limpio)) return null;

  const ultimoPunto = limpio.lastIndexOf('.');
  const ultimaComa = limpio.lastIndexOf(',');
  let normal: string;
  if (ultimoPunto >= 0 && ultimaComa >= 0) {
    const decimal = ultimoPunto > ultimaComa ? '.' : ',';
    const miles = decimal === '.' ? ',' : '.';
    normal = limpio.split(miles).join('').replace(decimal, '.');
    if ((normal.match(/\./g) ?? []).length > 1) return null;
  } else if (ultimoPunto >= 0 || ultimaComa >= 0) {
    const separador = ultimoPunto >= 0 ? '.' : ',';
    const partes = limpio.split(separador);
    const esDeMiles =
      partes.length > 2
        ? partes.slice(1).every((p) => p.length === 3)
        : partes[1].length === 3 && partes[0] !== '' && !/^0+$/.test(partes[0]);
    if (partes.length > 2 && !esDeMiles) return null;
    normal = esDeMiles ? partes.join('') : `${partes[0] || '0'}.${partes[1]}`;
  } else {
    normal = limpio;
  }

  const valor = Number(normal);
  return Number.isFinite(valor) ? signo * valor : null;
}

const formato = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 4 });

/** Para mostrar en un campo: separador de miles y coma decimal ("54.555", "1.234,5"). */
export function formatearNumero(valor: number | null | undefined): string {
  return valor == null || !Number.isFinite(valor) ? '' : formato.format(valor);
}
