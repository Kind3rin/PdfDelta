const normalize = text => String(text ?? '').toLocaleLowerCase('it').normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\bpower point\b/g, 'powerpoint');

// Keep source and destination in order, even after removing articles and prepositions.
const conversions = {
  'office-to-pdf': 'word pdf|docx pdf|excel pdf|xlsx pdf|powerpoint pdf|pptx pdf|office pdf',
  'pdf-to-word': 'pdf word|pdf docx',
  'pdf-to-excel': 'pdf excel|pdf xlsx',
  'pdf-to-powerpoint': 'pdf powerpoint|pdf pptx',
  'images-to-pdf': 'foto pdf|immagini pdf|immagine pdf|jpg pdf|jpeg pdf|png pdf',
  'pdf-to-jpg': 'pdf foto|pdf immagine|pdf immagini|pdf jpg|pdf jpeg',
  'pdf-to-images': 'pdf png',
  'text-to-pdf': 'testo pdf|txt pdf',
  'extract-text': 'pdf testo|pdf txt',
};
const phrases = {
  merge: 'unisci|unire|unione|accorpa|combina|raggruppa|metti insieme|mettere insieme|unisci due|unire due|unire piu|unico',
  split: 'dividi|dividere|dividi parti|separa|separare|spezza|taglia',
  'compress-scan': 'comprimi|comprimere|compressione|alleggerisci|riduci|ridurre|riduci peso|ridurre peso|riduci dimensioni|pesa troppo|troppo pesante|troppo grande|allegato troppo grande|piu leggero',
  'remove-pages': 'togli pagina|togli pagine|togliere pagina|elimina pagina|elimina pagine|cancella pagina|rimuovi pagina',
  'reorder-pages': 'sposta pagina|sposta pagine|cambia ordine|cambia ordine pagine',
  rotate: 'gira|girare|ruotare|gira pagina|capovolgi',
  'edit-pdf': 'firma|firme|firmare|mettere firma|metti firma|aggiungi firma|aggiungere firma|inserisci firma|scrivere|compila modulo|modulo|moduli|crea modulo|crea moduli|campi|modulo compilabile|crea modulo compilabile|pdf compilabile|campi compilabili|casella di spunta|menu a tendina',
  redact: 'nascondi dati|nascondere dati|copri dati|oscura testo|nascondi testo|dati sensibili|censura|annerisci',
  protect: 'password|metti password|aggiungi password|proteggi password|proteggere|cifra',
  ocr: 'ocr|ricercabile|rendilo ricercabile|rendi ricercabile|rendere ricercabile|testo ricercabile|riconosci testo|testo scansione|testo foto|copia testo scansione',
  'scan-to-pdf': 'scanner|scansiona|scansionare|scansiona telefono|scansionare telefono|scansiona cellulare|scansiona smartphone|fotografa|fotocamera',
};
const index = entries => new Map(Object.entries(entries).flatMap(([id, list]) =>
  list.split('|').map(phrase => [phrase, id])));
const formats = index(conversions);
const aliases = index(phrases);
const filler = new Set([
  'di', 'del', 'della', 'delle', 'dei', 'da', 'dal', 'dalla', 'a', 'al', 'alla', 'in', 'su', 'sul', 'con',
  'il', 'lo', 'i', 'la', 'le', 'l', 'un', 'una', 'uno', 'mio', 'voglio', 'vorrei', 'devo', 'come', 'posso',
  'file', 'documento', 'documenti', 'converti', 'convertire', 'trasforma', 'trasformare',
]);
const commands = 'unisci dividi comprimi comprimere compressione firma firmare scansiona scanner proteggi ruota confronta estrai immagini word excel powerpoint'.split(' ');

// Allow one missing, extra, replaced or transposed letter in a known command only.
function near(word, command) {
  if (Math.abs(word.length - command.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === command[i]) i++;
  if (word.length > command.length) return word.slice(i + 1) === command.slice(i);
  if (word.length < command.length) return word.slice(i) === command.slice(i + 1);
  return word.slice(i + 1) === command.slice(i + 1) ||
    (word[i] === command[i + 1] && word[i + 1] === command[i] && word.slice(i + 2) === command.slice(i + 2));
}

function rankTools(items, text, labels) {
  const words = text.split(' ').filter(word => !filler.has(word));
  const terms = words.length ? words : text.split(' ');
  const conversion = formats.get(terms.join(' '));
  if (conversion) return items.filter(tool => tool.id === conversion);
  const phrase = terms.filter(word => word !== 'pdf').join(' ');
  const size = /\b\d+ ?(?:kb|kib|mb|mib|kilobyte|megabyte)\b/.test(phrase);
  const split = /^(dividi|dividere|separa|separare)\b/.test(phrase);
  const intent = aliases.get(phrase) || (size ? (split ? 'split' : 'compress-scan') : null);

  function score(tool) {
    const [label, description] = labels[tool.id] || [];
    const title = normalize(label || tool.name);
    const name = normalize(tool.name);
    if (text === title || text === name) return 100;
    if (tool.id === intent) return 90;
    if (title.startsWith(text) || name.startsWith(text)) return 80;
    const titles = ' ' + title + ' ' + name;
    if (titles.includes(' ' + text)) return 70;
    if (terms.every(word => titles.includes(' ' + word))) return 60;
    const fields = titles + ' ' + normalize([description, tool.description, tool.category].join(' '));
    if (!terms.every(word => fields.includes(' ' + word))) return 0;
    return terms.some(word => titles.includes(' ' + word)) ? 40 : 20;
  }
  return items.map(tool => ({ tool, rank: score(tool) })).filter(item => item.rank)
    .sort((a, b) => b.rank - a.rank).map(item => item.tool);
}

export function findTools(items, query, labels = {}) {
  const text = normalize(query);
  if (!text) return String(query ?? '').trim() ? [] : [...items];
  const results = rankTools(items, text, labels);
  if (results.length) return results;
  const corrected = text.split(' ').map(word =>
    word.length >= 4 ? commands.find(command => near(word, command)) || word : word).join(' ');
  return corrected === text ? [] : rankTools(items, corrected, labels);
}
