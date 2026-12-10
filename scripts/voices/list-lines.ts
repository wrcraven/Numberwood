/* Print every line the game can say, as JSON [{ key, speaker, text }]. Used by record.py. */
import { lineKey, spokenLines } from '../../src/audio/lines.ts';

console.log(JSON.stringify(spokenLines().map((l) => ({ key: lineKey(l.speaker, l.text), ...l })), null, 1));
