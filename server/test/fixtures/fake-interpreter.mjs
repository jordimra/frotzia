// Intérprete falso para tests del wrapper. Imita el protocolo de dfrotz dumb:
// texto y prompt ">" al principio de línea tras cada turno.
process.stdout.write("Bienvenido\n\n>");
let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    switch (line) {
      case "quit":
        process.exit(0);
        break;
      case "crash":
        process.exit(3);
        break;
      case "silent":
        process.stdout.write("pausa\n");
        break;
      case "hang":
        break;
      case "big":
        process.stdout.write("x".repeat(5000) + "\n\n>");
        break;
      case "gt":
        process.stdout.write("valor > 3\n\n>");
        break;
      case "late":
        // Salida tardía: más allá de la quiescencia del turno, con el prompt al final.
        process.stdout.write("parte1\n");
        setTimeout(() => process.stdout.write("tarde\n\n>"), 700);
        break;
      case "accent":
        process.stdout.write("Aquí está ñandú\n\n>");
        break;
      default:
        process.stdout.write(`Has dicho: ${line}\n\n>`);
    }
  }
});
