// Cue sheets (an album kept as one audio file) and Telegram audio details
const cue: Record<string, string> = {
  'Cue sheet': 'Hoja CUE',
  'Album (cue sheet)': 'Álbum (hoja CUE)',
  'Open as album': 'Abrir como álbum',
  'Track {number}': 'Pista {number}',
  'Tracks of {name}': 'Pistas de {name}',
  'Could not read the cue sheet': 'No se pudo leer la hoja CUE',
  'Reading "{name}"...': 'Leyendo "{name}"...',
  'Audio files not found next to the cue sheet: {files}': 'No se encontraron junto a la hoja CUE los ficheros de audio: {files}',
  'Audio file not found: {name}': 'No se encontró el fichero de audio: {name}',
  'Add to queue': 'Añadir a la cola',
  'Added to queue': 'Añadida a la cola',
  'Add {name} to the queue': 'Añadir {name} a la cola',
  '{count} track(s) added to the queue': '{count} pista(s) añadidas a la cola',
  'Cue sheet tracks cannot be added to playlists': 'Las pistas de una hoja CUE no se pueden añadir a playlists'
};

export default cue;
