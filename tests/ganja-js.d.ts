// Tipos mínimos de la API estática de ganja.js que usan los tests (ganja.js no publica tipos).
declare module 'ganja.js' {
  /** Multivector de Algebra(3,0,1): 16 coeficientes en el orden de `describe().basis`. */
  export interface Multivector extends ArrayLike<number> {
    readonly [i: number]: number;
  }

  type Operand = Multivector | number;

  export interface PgaAlgebra {
    describe(): { basis: string[] };
    /** Multivector a partir de pares (índice, coeficiente). */
    Coeff(...indexValuePairs: number[]): Multivector;
    Add(a: Operand, b: Operand): Multivector;
    Sub(a: Operand, b: Operand): Multivector;
    /** Producto geométrico. */
    Mul(a: Operand, b: Operand): Multivector;
    /** Contracción izquierda (a ⌋ b). */
    LDot(a: Operand, b: Operand): Multivector;
    /** Producto exterior (meet). */
    Wedge(a: Operand, b: Operand): Multivector;
    /** Producto regresivo (join). */
    Vee(a: Operand, b: Operand): Multivector;
    /** Producto sándwich a·b·ã. */
    sw(a: Multivector, b: Multivector): Multivector;
    Reverse(a: Multivector): Multivector;
    /** Exponencial (en PGA, de un bivector da un motor). */
    exp(a: Multivector): Multivector;
  }

  export default function Algebra(p: number, q?: number, r?: number): PgaAlgebra;
}
