/**
 * Extractor incremental del campo `text` de la salida estructurada de estilización
 * (fix-styling-stream-and-validator, D2).
 *
 * Los proveedores streamean deltas del documento JSON (`{"text": "...", "mappings": [...]}`);
 * esta clase emite al consumidor solo la prosa decodificada del campo `text`, nunca el JSON
 * crudo: decodifica los escapes (`\n`, `\"`, `\\`, `\uXXXX`), retiene las secuencias de escape
 * partidas entre deltas hasta poder resolverlas y deja de emitir al cerrarse la cadena.
 * Determinista y sin E/S: todo el estado vive en la instancia y el comportamiento depende solo
 * de la secuencia de deltas recibida. Si el documento nunca muestra la clave `text`, no emite
 * nada y el llamador conserva su fallback (p. ej. el replay en trozos del intro-stream).
 */

type Phase = "key" | "value" | "done";
/** Resultado de un paso de análisis: avance, hay que esperar más datos o la cadena se cerró. */
type Scan = "advance" | "need-more" | "closed";

/** Caracteres de escape de las cadenas JSON (RFC 8259), salvo `\u`, que se trata aparte. */
const ESCAPES: Readonly<Record<string, string>> = {
  n: "\n",
  t: "\t",
  r: "\r",
  b: "\b",
  f: "\f",
  "/": "/",
  '"': '"',
  "\\": "\\",
};

const KEY = '"text"';

export class StyledTextExtractor {
  private buf = "";
  private pos = 0;
  private phase: Phase = "key";
  private out = "";

  constructor(private readonly emit: (text: string) => void) {}

  /** Procesa un delta del proveedor y emite la prosa recién decodificada (una vez, si la hay). */
  push(delta: string): void {
    if (delta.length === 0) return;
    this.buf += delta;
    this.out = "";
    if (this.phase !== "done") {
      while (this.pos < this.buf.length) {
        const result = this.phase === "key" ? this.scanKey() : this.scanValue();
        if (result !== "advance") break;
      }
    }
    if (this.out.length > 0) this.emit(this.out);
  }

  /**
   * Busca la clave `text` seguida de `:` y de la comilla de apertura de su valor. Devuelve
   * `need-more` si el buffer aún no tiene datos suficientes para decidir: `pos` queda en el
   * candidato y el siguiente delta continúa el análisis.
   */
  private scanKey(): Scan {
    for (;;) {
      const i = this.buf.indexOf(KEY, this.pos);
      if (i === -1) {
        // Conserva la cola que podría ser el inicio del patrón (a lo más KEY.length - 1).
        this.pos = Math.max(this.pos, this.buf.length - (KEY.length - 1));
        return "need-more";
      }
      let j = i + KEY.length;
      while (j < this.buf.length && isSpace(this.buf[j]!)) j++;
      if (j >= this.buf.length) {
        this.pos = i;
        return "need-more";
      }
      if (this.buf[j] !== ":") {
        this.pos = i + KEY.length; // No es la clave: sigue buscando tras esta aparición.
        continue;
      }
      j++;
      while (j < this.buf.length && isSpace(this.buf[j]!)) j++;
      if (j >= this.buf.length) {
        this.pos = i;
        return "need-more";
      }
      if (this.buf[j] !== '"') {
        this.pos = i + KEY.length;
        continue;
      }
      this.pos = j + 1; // El valor empieza tras la comilla de apertura.
      this.phase = "value";
      return "advance";
    }
  }

  /**
   * Consume la cadena del valor de `text` acumulando la prosa decodificada en `out`. Devuelve
   * `need-more` cuando el buffer se agota a mitad de una secuencia (escape o `\uXXXX`
   * incompletos): `pos` se queda donde está y el siguiente delta continúa. `closed` indica que
   * la cadena se cerró y ya no se emite prosa.
   */
  private scanValue(): Scan {
    while (this.pos < this.buf.length) {
      const ch = this.buf[this.pos]!;
      if (ch === "\\") {
        if (this.pos + 1 >= this.buf.length) return "need-more"; // Escape incompleto.
        const esc = this.buf[this.pos + 1]!;
        if (esc === "u") {
          if (this.pos + 6 > this.buf.length) return "need-more"; // `\uXXXX` incompleto.
          const hex = this.buf.slice(this.pos + 2, this.pos + 6);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
            this.pos += 6; // `\u` malformado: se salta la secuencia sin emitir.
            continue;
          }
          this.out += String.fromCodePoint(Number.parseInt(hex, 16));
          this.pos += 6;
          continue;
        }
        const mapped = ESCAPES[esc];
        if (mapped === undefined) {
          this.pos += 2; // Escape inválido de JSON malformado: se salta sin emitir.
          continue;
        }
        this.out += mapped;
        this.pos += 2;
        continue;
      }
      if (ch === '"') {
        this.pos++;
        this.phase = "done"; // La cadena se cerró: ya no se emite prosa.
        return "closed";
      }
      this.out += ch;
      this.pos++;
    }
    return "need-more"; // Buffer agotado: se espera el siguiente delta.
  }
}

function isSpace(ch: string): boolean {
  return ch === " " || ch === "\t" || ch === "\r" || ch === "\n";
}
