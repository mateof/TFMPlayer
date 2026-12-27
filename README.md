# TFMPlayer

Reproductor de música (PWA) para **[TelegramFileManager](https://github.com/mateof/TelegramFileManager)**:
escucha el audio de tus canales de Telegram y de la carpeta local del servidor desde el
móvil o el escritorio, con descargas offline, playlists y ecualizador.

Publicado en GitHub Pages: `https://mateof.github.io/TFMPlayer/` (se instala como app
desde el navegador).

## Funciones

- **Canales y ficheros locales** con carpetas, búsqueda, filtros por formato y listas
  virtualizadas (miles de ficheros sin tirones). Selección múltiple (pulsación larga,
  Ctrl+clic o Espacio) para añadir carpetas enteras a una playlist, descargarlas o
  ponerlas a continuación.
- **Modo Gestionar** en canales y ficheros locales (servidores nuevos): todos los tipos de
  fichero con iconos, vista de lista o cuadrícula con miniaturas, panel de detalles (tamaño,
  fechas, ruta, hashes), crear carpetas, renombrar, cortar/copiar/pegar con selector de
  carpeta, eliminar, subir desde el dispositivo (con progreso y cancelar, o arrastrando
  ficheros en escritorio), descargar al dispositivo o al servidor, precargar en la caché del
  servidor, compartir enlace y exportar carpetas como compartido.
- **Visor** de imágenes (galería con zoom, pellizco y deslizar), vídeo, PDF y texto.
- **Colecciones compartidas** importadas en el servidor (solo lectura).
- **Hojas CUE**: un álbum guardado como un único FLAC/MP3 con su `.cue` aparece como álbum;
  cada pista se reproduce, se pone en cola, se marca como favorita o se reanuda por separado
  (el fichero se descarga y cachea una sola vez para todas). Sus favoritos, historial y puntos
  de reanudación se quedan en el dispositivo y no se pueden añadir a playlists: el servidor
  guarda ficheros enteros, no fragmentos.
- **Datos de audio de Telegram**: título, intérprete, duración y carátula de los audios del
  canal sin descargar el fichero, en las listas y en el reproductor.
- **Audiolibros** (servidores con audiolibros): «Seguir escuchando», biblioteca con portadas y
  progreso, autores, series, terminados y búsqueda; ficha del libro con narrador, serie,
  descripción, capítulos y marcadores. Se escuchan con el mismo reproductor en modo audiolibro:
  continúa donde se dejó (también desde otro dispositivo), capítulo actual en la pantalla de
  bloqueo, capítulo anterior/siguiente, −15 s / +30 s, velocidad 0,5–3× sin cambiar el tono,
  temporizador «al final del capítulo» y marcadores con nota. El progreso se envía cada 15 s, al
  pausar y al salir, y sin conexión se guarda en el dispositivo y se envía al volver. «Descargar»
  guarda el libro entero para escucharlo sin red.
- **Transferencias del servidor**: descargas, subidas y tareas en curso, con pausar,
  reanudar, cancelar, reintentar y quitar de la lista.
- **Refrescar un canal** desde la app: el servidor indexa los ficheros nuevos de
  Telegram (el audio siempre; vídeo, documentos y fotos a elegir).
- **Búsqueda global** en todos los canales y en los ficheros locales. Dentro de un canal, la
  búsqueda incluye las subcarpetas de la carpeta abierta.
- **Playlists** del servidor, guardables offline, y **playlists inteligentes** por
  reglas (canales, formatos, texto, fecha de alta, orden y límite).
- **Historial**: escuchadas recientemente y más escuchadas.
- **Reproducción continua con la pantalla apagada**: dos elementos de audio alternos,
  la siguiente pista se precarga y arranca antes de soltar la actual (sin silencios
  entre canciones). Fundido (crossfade) opcional y temporizador de apagado.
- **La cola sobrevive** a cerrar la app (pista y posición incluidas).
- **Offline**: descargas en el dispositivo (con conversión a MP3/AAC opcional en el
  servidor), datos de pantallas cacheados y **gestión de almacenamiento** con limpieza
  de lo que no se escucha.
- **Escritorio**: paneles (navegación, contenido, "sonando ahora"), reproductor
  maximizado a pantalla completa, arrastrar pistas o carpetas a una playlist, atajos de
  teclado y teclas multimedia.
- **Skins del reproductor**: tocadiscos con brazo que avanza con la canción, vinilo con funda,
  vinilo ilustrado, CD, discman, casete, radiocasete, magnetófono de bobinas, MiniDisc, equipo
  hi-fi con agujas que siguen la música, reproductor de bolsillo, foto instantánea, halo y dos
  mesas de DJ (estilo Pioneer y Denon) con scratch en el plato, CUE, hot cues, tempo y luces
  al ritmo. Cada
  una es un aparato a pantalla completa con los controles integrados: la rueda del reproductor
  de bolsillo cambia el volumen al girarla, el dial del radiocasete busca en la canción, el aro
  del CD marca el progreso... La cola se abre dentro del propio aparato. Se eligen con el botón
  del disco en el reproductor o en Ajustes → Apariencia.
- Ecualizador de 10 bandas, refuerzo de graves, amplitud estéreo y nivelación de volumen.
- Interfaz en **español** (por defecto) e inglés.

### Atajos de teclado

| Tecla | Acción |
| --- | --- |
| Espacio | Reproducir / pausa |
| ← / → | Retroceder / avanzar 10 s |
| Shift + ← / → | Pista anterior / siguiente |
| Esc | Cerrar el reproductor maximizado o un diálogo |
| ↑ / ↓, Inicio / Fin | Moverse por las listas |
| Enter | Reproducir / abrir |
| Alt + ↑ / ↓ | Reordenar pistas (playlist y cola) |

## Puesta en marcha

1. Ten **TelegramFileManager** en marcha y una clave de API móvil configurada
   (`mobile_api_key`). Para convertir descargas a MP3/AAC usa la imagen con FFmpeg
   (`dev_latest`, no `-lite`).
2. Abre la PWA, indica host, puerto, HTTPS y clave de API.

Algunas funciones dependen de la versión del servidor; la app pregunta qué soporta
(`GET /api/mobile/capabilities`) y, si no lo sabe, usa el camino antiguo:

| Función | Sin soporte en el servidor |
| --- | --- |
| Añadir muchas pistas a una playlist de golpe | Se añaden de una en una |
| Búsqueda global | Se buscan solo los canales favoritos |
| Refrescar canal / estadísticas | El botón avisa de que hay que actualizar el servidor |
| Modo Gestionar, visor (`files.content`) | Solo la vista de música (audio y carpetas) |
| Miniaturas (`files.thumbnails`) | Iconos por tipo |
| Precargar (`files.preload`) | No se ofrece |
| Copiar/mover en ficheros locales (`local.copyMove`) | No se ofrece (en canales sí) |
| Colecciones compartidas, exportar compartido (`shares.browse`) | La sección no aparece |
| Quitar transferencias de la lista (`transfers.remove`) | Solo "quitar las terminadas" |
| Hojas CUE como álbumes (`files.cue`) | El `.cue` es un fichero más |
| Título, intérprete, duración y carátula de Telegram (`files.audioInfo`) | Nombre del fichero hasta leer las etiquetas |
| Audiolibros (`audiobooks`) | La sección no aparece |

## Desarrollo

Requisitos: Node 22+.

```bash
npm install
npm run dev      # servidor de desarrollo (http://localhost:5173/TFMPlayer/)
npm test         # tests (Vitest + Testing Library + fake-indexeddb)
npm run lint
npm run build    # comprueba tipos y genera dist/
```

Cada push a `main` ejecuta tests y build y despliega en GitHub Pages
(`.github/workflows/deploy.yml`). La versión que se ve en Ajustes sale de `package.json`.

### Estructura

- `src/services/audio/AudioPlayerService.ts`: motor de reproducción (dos elementos de
  audio, precarga, crossfade, Media Session, temporizador, recuperación de errores).
- `src/components/files/FileBrowser.tsx`: navegador de ficheros compartido por canales
  y ficheros locales.
- `src/services/api/v1/`: cliente tipado de la API v1. Refleja el paquete
  `ClientApp/packages/api-client` de TelegramFileManager (mismos nombres de tipos y
  funciones), autenticado con la clave de API.
- `src/services/files/fileManager.ts`: modo Gestionar (destinos canal/local/compartido y qué
  operaciones ofrece cada uno según el servidor).
- `src/services/query/queryClient.ts`: react-query persistido en IndexedDB (las
  pantallas se ven al instante y sin conexión).
- `src/db/database.ts`: IndexedDB (Dexie): descargas, cola de descargas, historial,
  playlists offline e inteligentes.
- `src/i18n/`: traducciones. El texto en inglés es la clave (`t('Play all')`); el
  español está en `src/i18n/es/*.ts`. Un test falla si algún texto no tiene traducción.

### Depuración

En Ajustes → Avanzado se activan los **logs de depuración**. Para la reproducción con
la pantalla apagada en Android: `chrome://inspect` por USB con la PWA instalada.

## Licencia

Ver [LICENSE](LICENSE).
