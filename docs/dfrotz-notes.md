# Notas sobre dfrotz (tarea 2.3)

Build probada: `FROTZ V2.54 - Dumb interface` en el servidor (x86_64, Debian bookworm, enlaza solo con libc).
Historia de prueba: `Advent.z5` (Inform 6, release 9, serial 060321).

## Flags confirmadas con `dfrotz -h`

| Flag | Uso en frotzia |
|------|----------------|
| `-m` | Desactiva los prompts MORE. En uso. |
| `-w <n>` | Anchura de pantalla. En uso (80). |
| `-q` | Sin mensajes de arranque («Using normal formatting», «Loading ...»). **Pendiente de añadir al wrapper.** |
| `-R <path>` | Restringe lectura/escritura de ficheros a `<path>`. **Obligatorio en la configuración.** |
| `-L <file>` | Carga un save al arrancar. Sin uso todavía. |
| `-p` | Salida ASCII plana. No probada con acentos. |

## Comportamiento de save/restore observado

Comando: `printf '...' | dfrotz -m -R /tmp/saves-test Advent.z5`

1. **Save con nombre relativo dentro de `-R`** (`save` → `partida`): el fichero se crea en `/tmp/saves-test/partida`, 852 bytes, cabecera `FORM....IFZSIFhd`.
2. **Restore con nombre relativo** (`restore` → `partida`): responde «Ok.» y el estado queda restaurado.
3. **Save con ruta absoluta fuera de `-R`** (`/tmp/fuera.sav`): el juego responde «Ok.», pero el fichero no se crea en `/tmp`. Aparece `fuera.` dentro de `-R`: frotz quita la ruta, conserva solo el nombre base y trunca la extensión. Esto es una inferencia a partir de la lista de ficheros.
4. **Nombre vacío** en el diálogo de save: no cancela. frotz usa el nombre por defecto `Advent.qzl` y escribe `Adven` dentro de `-R`.

**Conclusión para el diseño:** el juego confirma «Ok.» aunque el fichero no esté donde se esperaba. La aplicación no debe fiarse de esa respuesta: tras cada save debe comprobar que el fichero existe en el directorio de la partida, tiene cabecera Quetzal válida y valida el IFhd contra la historia antes de restaurar. Para evitar nombres inesperados, el diálogo de fichero debe responderse siempre con un nombre base controlado por la aplicación.

## Acentos (historia en español `PuebloFantasma.z5`, serial 140305)

- La salida es UTF-8: `é` aparece como `c3 a9`.
- `-p` no cambia la salida de acentos: el número de líneas con bytes no ASCII es igual con y sin `-p` (2 en ambos casos).
- Caso de error: al elegir restaurar sin el fichero en `-R`, el juego muestra «Fallo al restaurar». Es la ruta de error que deben manejar los tests de restauración.

## Cancelación del diálogo de save (resultado)

- Nombre vacío **no cancela**. Con línea vacía, frotz pregunta `Overwrite existing file?`; la siguiente línea vacía responde esa pregunta y el juego muestra `Save failed.`.
- En la interfaz dumb no hay tecla de cancelación (Esc). **Consecuencia:** la aplicación debe enviar siempre un nombre base válido y tratar `Save failed.` como error de save, sin asumir cancelación.

## `-L` (verificado)

- `-L <ruta>` carga la partida al arrancar. Sin `Ok.` ni mensajes de arranque con `-q`.
- La ruta se resuelve desde el directorio actual, **no** desde `-R`: `-L norte` falla con `Error reading save file`; hay que pasar la ruta completa (`-L /tmp/saves-test/norte`).
- Prueba: guardar tras `north`, arrancar con `-L` y ejecutar `look` → describe el bosque, no la carretera inicial.

## Pendiente de verificar (2.3 sigue abierta)

- **Tests de integración** en `server/test/` para `-R`, `-L`, el diálogo y los acentos: todavía no escritos.
