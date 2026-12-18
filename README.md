# Grimorio de Adivinanzas

Juego web de 2 jugadores tipo "Quién es Quién" con los personajes de la carpeta `PERSONAJES`.

## Cómo se juega
1. Uno crea una sala y le pasa el link al otro. Los dos eligen apodo y aprietan **Listo**.
2. El juego sortea al azar un personaje distinto para cada uno. Solo vos ves el tuyo.
3. Por turnos, el jugador activo escribe una pregunta de Sí/No y el rival responde.
4. **Clic izquierdo** en la galería: tacha/destacha un personaje (es privado).
5. **Clic derecho mantenido**: agarra una imagen y la arrastra (el rival la ve moverse en vivo).
6. Para adivinar: soltá la imagen en el cuadrado **?** (solo en tu turno) y confirmá con **"Mmm, para mí sí"**. Con **"Permitime dudar..."** cancelás y la imagen sale despedida al centro.
6b. Las respuestas posibles son Sí, No, Parcialmente y No sé. En Grupo social también se puede calificar un personaje o una frase como "Parcialmente".
7. Vidas infinitas: si fallás, solo pasa el turno. Si acertás, ganás la ronda. Al final se pregunta si juegan otra ronda.
8. Las notas de cada jugador las ve y las puede editar el rival.

Se juega en computadora con mouse.

## Probarlo en tu PC
Necesitás [Node.js](https://nodejs.org) 18 o superior.

```bash
npm install
npm start
```

Abrí http://localhost:3000 en dos pestañas (o en dos navegadores) para jugar los dos lados.

Para correr los tests: `npm test`

## Publicarlo para jugar con un link (gratis en Render)
1. Subí esta carpeta a un repositorio de GitHub (sin `node_modules`, ya está en `.gitignore`).
2. Entrá a https://render.com, creá una cuenta y elegí **New → Web Service**, conectando ese repositorio.
3. Configurá: **Runtime:** Node · **Build Command:** `npm install` · **Start Command:** `npm start` · **Instance type:** Free.
4. Cuando termine el deploy, Render te da un link tipo `https://tu-juego.onrender.com`. Ese es el link del juego.

Nota: en el plan gratis el servidor se duerme tras un rato sin uso; la primera visita puede tardar hasta ~30 segundos en despertar (el juego muestra un aviso).

## Estructura
- `server.js`: servidor HTTP + WebSocket (librería `ws`), salas en memoria.
- `game-logic.js`: reglas puras (sorteo, turnos, adivinanzas, revancha).
- `public/`: interfaz (`index.html`, `style.css`, `net.js`, `sfx.js`, `ragdoll.js`, `game.js`, `whoami.js`), imágenes optimizadas en `personajes/`, `characters.json` e `img/` (silueta y dorso de las cartas de ¿Quién soy?).
- `tests/`: tests automáticos.

## Agregar o cambiar personajes
Las imágenes originales están en `PERSONAJES/`. Las que usa el juego son versiones livianas (.webp) en `public/personajes/`, listadas en `public/characters.json` (`id`, `name`, `file`). Para agregar una, sumá la imagen a `public/personajes/` y una entrada en `characters.json`. El nombre que se muestra es el campo `name`.

## Novedades
- Jugador 1 (izquierda) y Jugador 2 (derecha): cada uno ve su personaje en su lado; el recuadro "?" para adivinar está del lado del rival.
- Se quitaron las notas.
- Pizarrón compartido: asoma arriba de la pantalla; con clic en la solapa se abre para los dos jugadores, que dibujan a la vez (colores, grosor, borrador, borrar todo, agrandar).
- "Ceder turno" para saltear.
- Las cartas que no vuelven a su lugar caen al borde inferior con física de cuerpo rígido (depende de dónde las agarres).
- Pools tildables: tras "Listo" se tildan los grupos de personajes (Black Clover, Torre D&D, Jujutsu Kaisen) en cualquier combinación. Los dos pueden tocar la configuración y arranca cuando ambos aceptan.
- Modos de juego: **Adivinar personaje** (el clásico) o **Grupo social**: cada uno escribe una frase secreta ("pelo negro", "murieron"…). En tu turno podés preguntar, arrastrar un personaje al "?" del rival para proponerlo (el rival decide si es válido; los válidos quedan en la tabla debajo de su "?") o arriesgar la frase. Gana quien adivine la frase del otro. Sin vidas.
- Botón "⚙ Cambiar modo": en cualquier momento uno propone otro modo/pools; si el rival acepta arranca una ronda nueva y el marcador se mantiene.
- Cada jugador sortea por separado: pueden tocar el mismo personaje.
- Los personajes tachados de cada jugador se muestran debajo de su personaje.
- Modo **¿Quién soy?**: ves la carta en la cabeza de la silueta de tu rival, pero la tuya no (aparece el dorso: el huevo). Discuten por el chat libre y, en tu turno, con **¿Soy...?** mostrás una carta de la biblioteca: el rival responde SÍ o NO. Con NO seguís intentando; con SÍ se revela tu carta y le toca al otro. Gana quien adivine con menos intentos (empate si igualan). En la **Biblioteca** tachás cartas (solo para vos) y arrastrás a tu mano la que creés ser. La silueta reacciona: asiente con el pulgar, niega con el dedito, achina los ojos o duda mientras le mostrás una carta, y hay 6 gestos para mandarle al rival. En este modo los dos personajes nunca coinciden.
