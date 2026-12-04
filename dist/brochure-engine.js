// PDF Studio — brochure d'impression (moteur).
//
// Mise en page A5 en livret (pliage livre) à partir de trois entrées séparées :
// le texte brut de la prédication, les numéros de contact et la liste des
// titres des prédications. Même moteur que la brochure de DEC DOCX (règles,
// mesures et choix de tailles identiques) :
//   * corps en Times New Roman 12 pt minimum (métriques de Liberation Serif) ;
//   * liste des titres en Garamond 8 pt minimum (EB Garamond) ;
//   * le moins de feuilles possible, puis la meilleure lisibilité.
// Sorties : PDF « livret » A4 paysage déjà imposé, PDF page à page en A5 et
// DOCX A5 réglé en « pliage livre ».
//
// Aucun accès au DOM : ce module fonctionne aussi sous Node (tests).

// ---------------------------------------------------------------------------
// Constantes publiques
// ---------------------------------------------------------------------------

export const BROCHURE_ASSETS = [
  "fonts/LiberationSerif-Regular.ttf",
  "fonts/LiberationSerif-Bold.ttf",
  "fonts/LiberationSerif-Italic.ttf",
  "fonts/LiberationSerif-BoldItalic.ttf",
  "fonts/EBGaramond-Regular.ttf",
  "fonts/EBGaramond-Italic.ttf",
  "brochure/ornement.png",
];

export const TEXT_SIZE = { fixed12: "fixed12", automatic: "automatic" };

export const DEFAULT_CONTACTS =
  "Pour obtenir d’autres brochures gratuitement, appelez les numéros ci-dessous\n" +
  "ou téléchargez l’application pour téléphone mobile.\n" +
  "Donnez cette brochure à un parent, un ami ou toute autre personne.\n" +
  "\n" +
  "Côte d’Ivoire : (+225 0777777577 – 0170005000)\n" +
  "Guinée Conakry : (+224 662932288 – 620987141)\n" +
  "Burkina Faso : (+226 76 58 04 99 – 77751290)\n" +
  "Togo : (+228 91305401)    Bénin : (+229 95238477 – 96908603)\n" +
  "\n" +
  "Éditions Matth25v6 : mat25v6.msg@gmail.com";

export const DEFAULT_LIST_HEADING = "LISTE DES CHAPITRES";
export const DEFAULT_LIST_SUBHEADING = "(Disponibles en format écrit et audio)";
export const DEFAULT_NOTE =
  "NB : Toutes ces brochures sont disponibles en format écrit et audio et en application pour téléphone mobile.";

// ---------------------------------------------------------------------------
// Langues : titre, liste, note et typographie suivent la langue du texte
// ---------------------------------------------------------------------------

export const SPANISH_CONTACTS =
  "Para obtener otros folletos gratuitamente, llamen a los contactos abajo indicados\n" +
  "o descarguen la aplicación para teléfono móvil.\n" +
  "Den este folleto a un pariente, un amigo o toda otra persona.\n" +
  "\n" +
  "México: (+52 1 (844)326 89 15)    Bolivia: (+59167184107)\n" +
  "Venezuela: (+584248028951)\n" +
  "\n" +
  "Ediciones Mateo25v6: mat25v6.msg@gmail.com";

export const LANGUAGES = {
  fr: { label: "Français", word: "fr-FR", heading: DEFAULT_LIST_HEADING, subheading: DEFAULT_LIST_SUBHEADING, note: DEFAULT_NOTE, contacts: DEFAULT_CONTACTS },
  es: { label: "Español", word: "es-ES", heading: "LISTA DE LOS CAPÍTULOS", subheading: "(Disponible en formato escrito y audio)", note: "NB: Todos estos folletos son disponibles en formato escrito y audio en aplicación para teléfono móvil.", contacts: SPANISH_CONTACTS },
  en: { label: "English", word: "en-GB", heading: "LIST OF CHAPTERS", subheading: "(Available in written and audio format)", note: "NB: All these booklets are available in written and audio format and as a mobile phone application.", contacts: "" },
  pt: { label: "Português", word: "pt-PT", heading: "LISTA DOS CAPÍTULOS", subheading: "(Disponíveis em formato escrito e áudio)", note: "NB: Todas estas brochuras estão disponíveis em formato escrito e áudio e em aplicação para telemóvel.", contacts: "" },
};
export const OTHER_LANGUAGE = "other";

const LANGUAGE_WORDS = {
  fr: "les des est dans vous nous une pas qui sur aux du ce il je ne cette mais avec",
  es: "los las del el y por con su se lo una pero como al está muy hay sus para este esta otros otra toda todos ese son",
  en: "the and of to is that you was for with this are be it his have from",
  pt: "os das dos não uma com ao na do da é um você ele foi mas pelo",
};
const LANGUAGE_SETS = Object.fromEntries(Object.entries(LANGUAGE_WORDS).map(([code, words]) => [code, new Set(words.split(" "))]));

/** Langue probable d'un texte : fr, es, en, pt, ou "other" (autre ou trop court). */
export function detectLanguage(text) {
  const scores = Object.fromEntries(Object.keys(LANGUAGE_SETS).map((code) => [code, 0]));
  const words = String(text).toLowerCase().match(/\p{L}+/gu) || [];
  for (const word of words.slice(0, 4000)) {
    for (const [code, set] of Object.entries(LANGUAGE_SETS)) if (set.has(word)) scores[code]++;
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (best[1] < 4 || best[1] < second[1] * 2) return OTHER_LANGUAGE;
  // Au moins quatre mots outils différents : un seul mot très fréquent
  // (« na » en chichewa) ne suffit pas à reconnaître une langue.
  const distinct = new Set(words.filter((word) => LANGUAGE_SETS[best[0]].has(word)));
  if (distinct.size < 4) return OTHER_LANGUAGE;
  return best[0];
}

export const languageLabel = (code) => LANGUAGES[code]?.label ?? "autre langue";

// Géométrie (points) : A5 comme les brochures Word (8410 × 11900 twips).
export const PAGE_WIDTH = 420.5;
export const PAGE_HEIGHT = 595.0;
const INSIDE = 25.5; // 7 mm + 2 mm de reliure
const OUTSIDE = 19.85; // 7 mm
const TOP = 28.35; // 10 mm
const BOTTOM = 36.85; // 13 mm
const HEADER_TOP = 14.2; // 5 mm : zone imprimable
const FOOTER_BOTTOM = 14.2;
const COLUMN_GAP = 12.75;
const BODY_WIDTH = PAGE_WIDTH - INSIDE - OUTSIDE;
const BODY_HEIGHT = PAGE_HEIGHT - TOP - BOTTOM;
const NUMBER_GAP = 3; // espaces insécables après le numéro
const ORNAMENT_WIDTH = 72;
const SHEET_WIDTH = 841.89;
const SHEET_HEIGHT = 595.28;

export const MINIMUM_BODY_SIZE = 12;
export const MINIMUM_LIST_SIZE = 8;
/**
 * Word (mode de compatibilité 15) resserre les espaces des lignes justifiées
 * avant de renvoyer un mot à la ligne suivante. Valeur calée sur un rendu Word
 * réel de KACOU 183 pour que le PDF et le .docx paginent pareil.
 */
export const JUSTIFIED_SPACE_SHRINK = 0.78;

const NBSP = " ";

// ---------------------------------------------------------------------------
// Lecture du texte de la prédication (mêmes règles que DEC DOCX)
// ---------------------------------------------------------------------------

const MONTHS = (() => {
  const map = new Map();
  const table = {
    1: "janvier january enero janeiro gennaio januar ocak leden ledna",
    2: "fevrier february febrero fevereiro febbraio februar subat unor unora",
    3: "mars march marzo marco marz mart brezen brezna",
    4: "avril april abril aprile nisan duben dubna",
    5: "mai may mayo maio maggio mayis kveten kvetna",
    6: "juin june junio junho giugno juni haziran cerven cervna",
    7: "juillet july julio julho luglio juli temmuz cervenec cervence",
    8: "aout august agosto agustos srpen srpna",
    9: "septembre september septiembre setembro settembre eylul zari",
    10: "octobre october octubre outubro ottobre oktober ekim rijen rijna",
    11: "novembre november noviembre novembro kasim listopad listopadu",
    12: "decembre december diciembre dezembro dicembre dezember aralik prosinec prosince",
  };
  for (const [month, words] of Object.entries(table)) for (const word of words.split(" ")) map.set(word, Number(month));
  return map;
})();

const SermonRules = {
  normalize(text) {
    return String(text)
      .toLowerCase()
      .replace(/[éèêëě]/g, "e")
      .replace(/[áàâäã]/g, "a")
      .replace(/[íìîï]/g, "i")
      .replace(/[óòôöõ]/g, "o")
      .replace(/[úùûüů]/g, "u")
      .replaceAll("ç", "c").replaceAll("č", "c").replaceAll("ď", "d").replaceAll("ň", "n")
      .replaceAll("ř", "r").replaceAll("š", "s").replaceAll("ť", "t").replaceAll("ž", "z")
      .replaceAll("ı", "i").replaceAll("ş", "s").replaceAll("ğ", "g")
      .replace(/[*_#]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  },
  titleKey(text) {
    return SermonRules.normalize(text).replace(/[^\p{L}\p{N}]/gu, "");
  },
  isSermonTitle(text) {
    return /^\s*KACOU\s*(?:N[°ºO.]?\s*)?\d{1,3}\s*(?:\(\s*Kc\.?\s*\d+\s*\))?\s*[:：-]/i.test(text);
  },
  hasDate(value) {
    const valid = (y, m, d) => {
      const date = new Date(Date.UTC(y, m - 1, d));
      return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
    };
    const months = [...MONTHS.keys()].join("|");
    for (const m of value.matchAll(new RegExp(`(?<![0-9])([0-9]{1,2})(?:er|st|nd|rd|th)?\\.?\\s+(?:de\\s+)?(${months})[,]?\\s+(?:de\\s+)?([0-9]{4})(?![0-9])`, "g"))) {
      if (valid(+m[3], MONTHS.get(m[2]), +m[1])) return true;
    }
    for (const m of value.matchAll(new RegExp(`\\b(${months})\\s+([0-9]{1,2})(?:st|nd|rd|th)?[, ]+([0-9]{4})(?![0-9])`, "g"))) {
      if (valid(+m[3], MONTHS.get(m[1]), +m[2])) return true;
    }
    for (const m of value.matchAll(/(?<!\d)(\d{4})\s*(?:[-/.]|年|nian)\s*(\d{1,2})\s*(?:[-/.]|月|yue)\s*(\d{1,2})(?:\s*(?:日|ri))?(?!\d)/g)) {
      if (valid(+m[1], +m[2], +m[3])) return true;
    }
    for (const m of value.matchAll(/(?<!\d)(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})(?!\d)/g)) {
      const first = +m[1];
      const second = +m[2];
      const monthFirst = first <= 12 && second > 12;
      if (valid(+m[3], monthFirst ? first : second, monthFirst ? second : first)) return true;
    }
    return false;
  },
  isDateHeading(text) {
    const value = SermonRules.normalize(text).replace(/[()[\],]/g, "").trim();
    if (!SermonRules.hasDate(value)) return false;
    return /^(?:\d{1,2}(?:er)?\.?\s+(?:de\s+)?\p{L}+\s+(?:de\s+)?\d{4}|\p{L}+\s+\d{1,2}\s+\d{4}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}|\d{4}[-/.年]\s*\d{1,2}[-/.月]\s*\d{1,2}日?)$/u.test(value);
  },
};

const NUMBERED_PARAGRAPH = /^[^\p{L}\p{N}\r\n]{0,8}\s*(\d{1,3})[\s.)-]+(.+)$/su;
const STANDALONE_NUMBER = /^[^\p{L}\p{N}\r\n]{0,8}\s*(\d{1,3})[^\p{L}\p{N}\r\n]{0,8}$/u;

const startsWithNumber = (value) => NUMBERED_PARAGRAPH.test(value);

function parseNumberedParagraph(value) {
  const match = NUMBERED_PARAGRAPH.exec(value);
  return match ? { number: parseInt(match[1], 10), text: match[2].trim() } : null;
}

function isKacouTitle(value) {
  return /^KACOU(?:\s*(?:N[°O.]?\s*)?\d{1,3})?\s*:/i.test(value.trim()) || SermonRules.isSermonTitle(value);
}

function looksLikeSectionSubtitle(value) {
  const trimmed = value.trim();
  if (!trimmed || startsWithNumber(trimmed)) return false;
  if (/^(PARTIE|PART|CHAPITRE|SECTION)\b/i.test(trimmed)) return true;
  if (/^(?:第\s*[一二三四五六七八九十百0-9]+\s*[章节部分]|[一二三四五六七八九十百0-9]+\s*[章节部分])/u.test(trimmed)) return true;
  if (/^(?:حصہ|حصّہ|قسم|الجزء|بخش|فصل)(?:\s+|[:：])/u.test(trimmed)) return true;
  const letters = (trimmed.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  const uppercase = (trimmed.match(/[A-ZÀ-Þ]/g) || []).length;
  return letters > 0 && uppercase / letters >= 0.7;
}

const looksLikeParenthesizedDate = (value) => /^\(\s*\d{1,2}\s+\p{L}/iu.test(value.trim());

function looksLikeSimilarChaptersLine(value) {
  const v = value.trim();
  if (/^\p{L}[\p{L}\p{M}\s’\x27()\-]{0,100}[:：]\s*Kc\.?\s*\d{1,3}(?:\s*[,;،、]\s*(?:Kc\.?\s*)?\d{1,3})*\s*\.?$/iu.test(v)) return true;
  return /^(?:chapitres?(?:\s+similaires)?|cap[ií]tulos?(?:\s+(?:similares|semejantes))?|similar\s+chapters|similar\s+chapter|ähnliche\s+kapitel|capitoli\s+simili|cap[ií]tulos?\s+semelhantes|ikapitulu\s+solikanana|mharidzo\s+dzakaezana|cutubyada\s+la\s+midka\s+ah|chương\s+tương\s+tự|benzer\s+bölüm(?:ler)?)[\s ]*:/iu.test(v);
}

const isConcordanceLine = (value) =>
  /^(?:\[\s*Kc\.\s*\d{1,3}\s*v\s*\d{1,3}(?:\s*[-–—]\s*\d{1,3})?\s*\])+$/i.test(value.trim().replace(/\s+/g, ""));

function looksLikeSenderName(value) {
  if (startsWithNumber(value) || value.length > 60) return false;
  const words = value.split(/\s+/).filter(Boolean);
  if (words.length > 5) return false;
  const nameShape = words.every((word) => word.startsWith("@") || /^[A-Z][A-Za-z0-9._-]*$/.test(word));
  // Un intertitre en capitales (« INTRODUCTION », « PARTE DOS ») n'est pas un nom d'expéditeur.
  const capitals = /\p{Lu}/u.test(value) && !/\p{Ll}/u.test(value);
  return nameShape && !capitals && !/[.!?;]$/.test(value);
}

function isConversationNoise(line, nextLine) {
  const value = line.trim();
  if (!value || isKacouTitle(value)) return true;
  if (SermonRules.isDateHeading(value)) return false;
  const noise = [
    /^\d{1,2}:\d{2}(\s?[AP]M)?$/i,
    /^\d{1,2}\/\d{1,2}\/\d{2,4}$/,
    /^\d{4}-\d{1,2}-\d{1,2}$/,
    /^(aujourd.?hui|hier|today|yesterday)$/i,
    /^(edited|modifie|transfere|forwarded)/i,
    /^[-_]{3,}$/,
  ];
  if (noise.some((pattern) => pattern.test(value))) return true;
  return nextLine != null && startsWithNumber(nextLine) && looksLikeSenderName(value);
}

function attachStandaloneNumbers(lines, sourceName) {
  const normalized = [];
  const errors = [];
  for (let index = 0; index < lines.length; index++) {
    const current = lines[index];
    const numberMatch = STANDALONE_NUMBER.exec(current.text);
    if (!numberMatch) { normalized.push(current); continue; }
    if (index + 1 >= lines.length) {
      errors.push(`${sourceName}, ligne ${current.number} : le numero ${numberMatch[1]} existe mais aucun texte ne le suit.`);
      normalized.push(current);
      continue;
    }
    const next = lines[index + 1];
    if (parseNumberedParagraph(next.text) || STANDALONE_NUMBER.test(next.text)) {
      errors.push(`${sourceName}, ligne ${current.number} : le numero ${numberMatch[1]} est seul et ne peut pas etre rattache a un texte.`);
      normalized.push(current);
      continue;
    }
    normalized.push({ text: `${current.text} ${next.text}`, number: current.number });
    index++;
  }
  return { lines: normalized, errors };
}

function splitEmbeddedNumberedParagraphLine(line) {
  const text = line.text;
  const matches = [...text.matchAll(/(^|\s)[^\p{L}\p{N}\r\n]{0,8}\s*(\d{1,3})[\s.)-]+(?=\S)(?!\p{Ll})/gu)].filter((match) => {
    const start = match.index;
    const end = start + match[0].length;
    const candidate = text.substring(start);
    const before = text.substring(0, start);
    const followsBibleColon = /^\s*[:：]\s*\d{1,3}\b/.test(text.substring(end));
    const biblicalRange = /\d{1,3}\s*:\s*\d{1,3}\s*(?:[-–—]|\p{L}{1,12}(?:\s+\p{L}{1,8})?)\s*$/iu.test(before);
    const biblicalVerseList = /\d{1,3}\s*[vV:]\s*\d{1,3}(?:\s*[-–—]\s*\d{1,3})?\s*,\s*$/.test(before);
    return !followsBibleColon && !biblicalRange && !biblicalVerseList &&
      !/^\s*[^\p{L}\p{N}\r\n]{0,8}\s*\d{1,2}\.?\s+\p{L}+\s+\d{4}\b/u.test(candidate);
  });
  if (matches.length <= 1 || matches[0].index !== 0) return [line];
  const numbers = matches.map((match) => parseInt(match[2], 10));
  for (let i = 1; i < numbers.length; i++) if (numbers[i] !== numbers[i - 1] + 1) return [line];
  const parts = [];
  for (let i = 0; i < matches.length; i++) {
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const part = text.substring(matches[i].index, end).trim();
    if (part) parts.push({ text: part, number: line.number });
  }
  return parts.length <= 1 ? [line] : parts;
}

function parseContent(sourceName, text, chapterTitle) {
  const lines = text.replaceAll("\r\n", "\n").split("\n").map((line) => line.trim());
  const descriptiveTitle = chapterTitle.includes(":") ? chapterTitle.substring(chapterTitle.indexOf(":") + 1) : chapterTitle;
  const titleKeys = chapterTitle ? [SermonRules.titleKey(chapterTitle), SermonRules.titleKey(descriptiveTitle)] : [];
  const merged = [];
  lines.forEach((line, index) => {
    if (titleKeys.length && titleKeys.includes(SermonRules.titleKey(line))) return;
    if (!line) return;
    merged.push({ text: line, number: index + 1 });
  });

  const contentLines = merged.filter((line, index) => !isConversationNoise(line.text, merged[index + 1]?.text ?? null));
  const attached = attachStandaloneNumbers(contentLines, sourceName);
  const normalized = attached.lines.flatMap(splitEmbeddedNumberedParagraphLine);

  // Ligne(s) finale(s) « Chapitres similaires : Kc.… ».
  const bodyLines = normalized.slice();
  const similarLines = [];
  while (bodyLines.length && looksLikeSimilarChaptersLine(bodyLines.at(-1).text.trim())) {
    similarLines.unshift(bodyLines.pop().text.trim());
  }
  const similarChapters = similarLines.join("\n").trim() || null;

  const blocks = [];
  const errors = [];
  const continuations = [];
  let expectedNumber = null;
  let sawNumbered = false;
  for (const contentLine of bodyLines) {
    const line = contentLine.text;
    if (isConcordanceLine(line)) { blocks.push({ concordance: line }); continue; }
    const paragraph = looksLikeParenthesizedDate(line) || SermonRules.isDateHeading(line) ? null : parseNumberedParagraph(line);
    if (!paragraph) {
      if (!sawNumbered || looksLikeSectionSubtitle(line) || SermonRules.isDateHeading(line)) {
        blocks.push(looksLikeSectionSubtitle(line) ? { sectionTitle: line } : { subtitle: line });
      } else {
        // Ligne sans numéro après un paragraphe : retour à la ligne au milieu
        // d'une phrase (on recolle) ou suite du paragraphe (réplique,
        // citation) imprimée sans numéro, comme dans les brochures Word.
        // Un numéro réellement oublié reste détecté par la suite 1, 2, 3…
        const previous = blocks.at(-1);
        const host = previous?.paragraph ?? previous?.continuation;
        if (host && isSoftWrap(host.text, line)) {
          host.text = `${host.text} ${line}`;
        } else {
          blocks.push({ continuation: { text: line } });
        }
        continuations.push(contentLine.number);
      }
      continue;
    }
    if (expectedNumber != null && paragraph.number !== expectedNumber) {
      errors.push(`${sourceName}, ligne ${contentLine.number} : numero manquant ou incorrect. Attendu ${expectedNumber} mais trouve ${paragraph.number}. Ajoute le paragraphe ${expectedNumber} manquant ou corrige le numero ${paragraph.number}.`);
    }
    expectedNumber = paragraph.number + 1;
    sawNumbered = true;
    blocks.push({ paragraph });
  }
  errors.push(...attached.errors);
  if (blocks.every((block) => !block.paragraph) && contentLines.length) {
    errors.push(`${sourceName} : aucun paragraphe numerote trouve. Ajoute des paragraphes commencant par 1, 2, 3...`);
  }
  return { blocks, errors, similarChapters, continuations };
}

/** Vrai si `line` prolonge la phrase de `previous` (retour à la ligne). */
function isSoftWrap(previous, line) {
  if (/^[\p{Ll}]/u.test(line)) return true;
  return !/[.!?…:;»”"’)\]]\s*$/u.test(previous.trim());
}

/** Texte collé → titre, blocs et erreurs (règles de DEC DOCX). */
export function parseSermonText(text, sourceName = "Texte") {
  // Numéros des lignes non vides dans le texte collé : les messages citent
  // la ligne telle que l'utilisateur la voit.
  const origin = [];
  const lines = [];
  text.replaceAll("\r\n", "\n").split("\n").forEach((raw, index) => {
    const line = raw.trim();
    if (line) { lines.push(line); origin.push(index + 1); }
  });
  if (!lines.length) return { document: null, errors: [] };
  const titleIndex = lines.findIndex(isKacouTitle);
  const title = titleIndex >= 0 ? lines[titleIndex] : lines[0];
  const start = titleIndex >= 0 ? titleIndex + 1 : 1;
  const result = parseContent(sourceName, lines.slice(start).join("\n"), title);
  const lineOf = (n) => origin[start + n - 1] ?? n;
  const hasParagraphs = result.blocks.some((block) => block.paragraph);
  return {
    document: title.trim() || hasParagraphs ? { title, similarChapters: result.similarChapters, blocks: result.blocks } : null,
    errors: result.errors.map((error) => error.replace(/ligne (\d+)/, (_, n) => `ligne ${lineOf(Number(n))}`)),
    continuations: result.continuations.map(lineOf),
  };
}

export function extractKacouChapterNumber(value) {
  const patterns = [
    /\bKACOU\s*(?:N[°O.]?\s*)?[-_ ]*(\d{1,3})\b/i,
    /\bKACOU\s*:\s*(\d{1,3})\b/i,
    /\bKC\.?\s*[-_ ]*(\d{1,3})\b/i,
    /^\s*(\d{1,3})\b/,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(value);
    if (match) return parseInt(match[1], 10);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Les trois entrées de la brochure
// ---------------------------------------------------------------------------

// Voyelles grecques accentuées glissées dans un mot latin (« ocurriό ») :
// même dessin, mais absentes de la police → remplacées par la lettre latine.
const GREEK_LOOKALIKES = { "ά": "á", "έ": "é", "ί": "í", "ό": "ó", "ύ": "ú", "Ά": "Á", "Έ": "É", "Ί": "Í", "Ό": "Ó", "Ύ": "Ú", "ο": "o", "α": "a" };
const fixLookalikes = (text) => text.replace(/(?<=[A-Za-zÀ-ÿ])[άέίόύΆΈΊΌΎοα]|[άέίόύΆΈΊΌΎοα](?=[A-Za-zÀ-ÿ])/g, (char) => GREEK_LOOKALIKES[char]);

const clean = (value) => fixLookalikes(String(value).normalize("NFC"))
  .replaceAll("\t", " ")
  .replace(/[​-‍﻿]/g, "")
  .replace(/[   ]{2,}/g, " ")
  .trim();

const TITLE_PATTERN = /^\s*KACOU\s*(?:N[°O.]?\s*)?(\d{1,4})\s*(?:\(\s*Kc\.?\s*\d{1,4}\s*\))?\s*[:：]\s*(.*)$/i;

function displayTitle(raw, number, language = "fr") {
  const match = TITLE_PATTERN.exec(raw);
  if (!match || number == null) return raw.toUpperCase();
  // Brochures françaises : « KACOU 183 (Kc.183) : TITRE » ; autres langues,
  // comme les originaux espagnols : « KACOU 1: TITRE ».
  return language === "fr"
    ? `KACOU ${number} (Kc.${number}) : ${match[2].trim().toUpperCase()}`
    : `KACOU ${number}: ${match[2].trim().toUpperCase()}`;
}

function chapterTitleFrom(raw) {
  const match = TITLE_PATTERN.exec(raw);
  const rest = (match?.[2] ?? raw).trim();
  if (!rest) return "";
  if (/[a-zà-ÿœ]/.test(rest)) return rest;
  const lower = rest.toLowerCase();
  return lower[0].toUpperCase() + lower.substring(1);
}

function parseChapters(text) {
  const byNumber = new Map();
  const duplicates = [];
  let heading = null;
  let subheading = null;
  let note = null;
  let last = null;
  const entry = /^(?:(?:KACOU|Kc\.?)\s*(?:N[°O.]?\s*)?)?(\d{1,4})\s*(?:\(\s*Kc\.?\s*\d{1,4}\s*\))?\s*[:：.\-–—)]?\s+(.*\S)\s*$/i;
  for (const rawLine of String(text).replaceAll("\r\n", "\n").split("\n")) {
    const line = clean(rawLine);
    if (!line) continue;
    if (/^liste des (chapitres|titres)/i.test(line)) { heading = line.toUpperCase(); continue; }
    if (/^\(?\s*disponibles?\b/i.test(line)) { subheading = line; continue; }
    // Avant la première entrée : titre de la liste (toute langue) puis
    // sous-titre entre parenthèses.
    if (last == null && note == null && !entry.test(line)) {
      if (/^\(.*\)$/.test(line) || heading != null) subheading ??= line;
      else heading = line.toUpperCase();
      continue;
    }
    if (/^N\.?\s?B\.?\s*[:：]/i.test(line)) { note = line; last = null; continue; }
    const match = entry.exec(line);
    if (match) {
      const number = parseInt(match[1], 10);
      if (byNumber.has(number)) duplicates.push(number);
      byNumber.set(number, match[2].trim());
      last = number;
    } else if (last != null) {
      byNumber.set(last, `${byNumber.get(last)} ${line}`);
    } else if (note != null) {
      note = `${note} ${line}`;
    }
  }
  const chapters = [...byNumber.keys()].sort((a, b) => a - b).map((number) => ({ number, title: byNumber.get(number) }));
  return { chapters, heading, subheading, note, duplicates };
}

/**
 * Lit les trois entrées. Renvoie `{ content, errors, warnings }` ; `content`
 * est nul s'il y a une erreur.
 */
export function parseBrochure({ sermonText = "", contactsText = "", chaptersText = "", language: requestedLanguage = "auto" }) {
  const errors = [];
  const warnings = [];
  const sermon = String(sermonText).trim();
  if (!sermon) return { content: null, errors: ["Collez le texte brut de la prédication."], warnings };

  const parsed = parseSermonText(sermon);
  errors.push(...parsed.errors);
  const document = parsed.document;
  if (!document || !document.blocks.some((block) => block.paragraph)) {
    if (!errors.length) errors.push("Aucun paragraphe numéroté trouvé dans le texte.");
    return { content: null, errors, warnings };
  }

  const rawTitle = clean(document.title);
  const chapterNumber = extractKacouChapterNumber(rawTitle);
  const detected = detectLanguage(sermon);
  const language = LANGUAGES[requestedLanguage] ? requestedLanguage : detected;
  const title = displayTitle(rawTitle, chapterNumber, language);
  const locale = LANGUAGES[language] ?? LANGUAGES.fr;
  if (parsed.continuations?.length) {
    const lines = parsed.continuations;
    warnings.push(`${lines.length} ligne${lines.length > 1 ? "s" : ""} sans numéro rattachée${lines.length > 1 ? "s" : ""} au paragraphe précédent (ligne${lines.length > 1 ? "s" : ""} ${lines.slice(0, 6).join(", ")}${lines.length > 6 ? "…" : ""}) : vérifiez qu’aucun numéro ne manque.`);
  }
  if (language === OTHER_LANGUAGE && /\d/.test(String(chaptersText))) {
    warnings.push("Langue du texte non reconnue : sans titre de liste ni note dans votre langue, ceux en français sont utilisés. Collez-les en tête de la liste des titres pour les remplacer.");
  }

  const blocks = [];
  for (const block of document.blocks) {
    if (block.paragraph) blocks.push({ kind: "numbered", text: clean(block.paragraph.text), number: block.paragraph.number });
    else if (block.sectionTitle != null || block.subtitle != null) blocks.push({ kind: "heading", text: clean(block.sectionTitle ?? block.subtitle) });
    else if (block.concordance != null) blocks.push({ kind: "note", text: clean(block.concordance) });
    else if (block.continuation != null) blocks.push({ kind: "plain", text: clean(block.continuation.text) });
  }
  if (document.similarChapters && document.similarChapters.trim()) blocks.push({ kind: "note", text: clean(document.similarChapters) });

  const contactLines = String(contactsText).replaceAll("\r\n", "\n").split("\n").map(clean);
  while (contactLines.length && !contactLines[0]) contactLines.shift();
  while (contactLines.length && !contactLines.at(-1)) contactLines.pop();

  const list = parseChapters(chaptersText);
  const chapters = list.chapters;
  // Contacts ou liste copiés d'une autre langue que le texte.
  if (language !== OTHER_LANGUAGE) {
    const mismatch = (label, text) => {
      const other = detectLanguage(text);
      if (other !== OTHER_LANGUAGE && other !== language) {
        warnings.push(`${label} semble${label.endsWith("s") ? "nt" : ""} en ${languageLabel(other).toLowerCase()} alors que le texte est en ${languageLabel(language).toLowerCase()}.`);
      }
    };
    mismatch("Les contacts", contactsText);
    mismatch("La liste des titres", list.chapters.map((chapter) => chapter.title).join(" "));
  }
  if (!chapters.length) {
    warnings.push("La liste des titres est vide : la brochure sera imprimée sans liste des chapitres.");
  } else {
    if (chapterNumber != null && !chapters.some((chapter) => chapter.number === chapterNumber)) {
      const ownTitle = chapterTitleFrom(rawTitle);
      if (ownTitle) {
        chapters.push({ number: chapterNumber, title: ownTitle });
        chapters.sort((a, b) => a.number - b.number);
        warnings.push(`Kacou ${chapterNumber} ajouté à la liste avec le titre de la prédication.`);
      }
    }
    const missing = [];
    for (let i = 1; i < chapters.length; i++) {
      for (let n = chapters[i - 1].number + 1; n < chapters[i].number && missing.length < 30; n++) missing.push(n);
    }
    if (missing.length) warnings.push(`Numéros absents de la liste des titres : ${missing.join(", ")}.`);
    if (list.duplicates.length) warnings.push(`Numéros en double dans la liste (dernier titre conservé) : ${list.duplicates.join(", ")}.`);
  }

  if (errors.length) return { content: null, errors, warnings };
  return {
    content: {
      title,
      chapterNumber,
      blocks,
      contactLines,
      chapters,
      language,
      listHeading: list.heading ?? locale.heading,
      listSubheading: list.subheading ?? locale.subheading,
      note: list.note ?? locale.note,
    },
    errors,
    warnings,
  };
}

export const shortReference = (content) => (content.chapterNumber == null ? "" : `Kc.${content.chapterNumber}`);

export function baseFileName(content) {
  const name = content.chapterNumber == null ? content.title.split(":")[0].trim() : `KACOU ${content.chapterNumber}`;
  const safe = name.replace(/[\\/:*?"<>|]/g, " ").trim();
  return safe || "Brochure";
}

// ---------------------------------------------------------------------------
// Typographie française
// ---------------------------------------------------------------------------

/** Espaces insécables avant « ; : ! ? » et à l'intérieur des guillemets. */
export function frenchSpacing(text) {
  let value = String(text);
  value = value.replace(/[  ]+([;:!?»])/g, (_, mark) => `${NBSP}${mark}`);
  value = value.replace(/«[  ]*/g, `«${NBSP}`);
  value = value.replace(/(\S)»/g, (whole, char) => (char === NBSP ? whole : `${char}${NBSP}»`));
  value = value.replaceAll(`${NBSP}${NBSP}`, NBSP);
  return value;
}

// Faces : police, gras, italique ; Garamond n'existe qu'en romain et
// italique : son gras est simulé.
const FACES = {
  serif: { font: 0, bold: false, italic: false, garamond: false },
  serifBold: { font: 1, bold: true, italic: false, garamond: false },
  serifItalic: { font: 2, bold: false, italic: true, garamond: false },
  serifBoldItalic: { font: 3, bold: true, italic: true, garamond: false },
  garamond: { font: 4, bold: false, italic: false, garamond: true },
  garamondBold: { font: 4, bold: true, italic: false, garamond: true },
  garamondItalic: { font: 5, bold: false, italic: true, garamond: true },
  garamondBoldItalic: { font: 5, bold: true, italic: true, garamond: true },
};
const fakeBold = (face) => FACES[face].garamond && FACES[face].bold;

const piece = (text, face) => ({ text, face });

/** Découpe le texte en segments romains / italiques (citations « … »). */
function quoteRuns(text, roman, italic) {
  const pieces = [];
  let buffer = "";
  let depth = 0;
  const flush = (face) => { if (buffer) { pieces.push(piece(buffer, face)); buffer = ""; } };
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    // Références « [Kc.10v1] » en italique, comme dans les brochures Word.
    if (char === "[" && depth === 0 && /^\[\s*Kc\./i.test(chars.slice(i, i + 6).join(""))) {
      const end = chars.indexOf("]", i);
      if (end > i) {
        flush(roman);
        buffer = chars.slice(i, end + 1).join("");
        flush(italic);
        i = end;
        continue;
      }
    }
    if (char === "«") {
      if (depth === 0) flush(roman);
      depth++;
      buffer += char;
    } else if (char === "»" && depth > 0) {
      buffer += char;
      depth--;
      if (depth === 0) flush(italic);
    } else {
      buffer += char;
    }
  }
  flush(depth > 0 ? italic : roman);
  return pieces;
}

// ---------------------------------------------------------------------------
// Polices TrueType : lecture, mesure et sous-ensemble
// ---------------------------------------------------------------------------

export class TrueTypeFont {
  constructor(bytes) {
    this.bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.view = view;
    const count = view.getUint16(4);
    this.tables = new Map();
    for (let i = 0; i < count; i++) {
      const at = 12 + 16 * i;
      const tag = String.fromCharCode(...this.bytes.subarray(at, at + 4));
      this.tables.set(tag, { offset: view.getUint32(at + 8), length: view.getUint32(at + 12) });
    }
    const head = this.table("head");
    this.unitsPerEm = view.getUint16(head + 18);
    this.bbox = [view.getInt16(head + 36), view.getInt16(head + 38), view.getInt16(head + 40), view.getInt16(head + 42)];
    this.indexToLocFormat = view.getInt16(head + 50);
    const hhea = this.table("hhea");
    this.ascender = view.getInt16(hhea + 4);
    this.descender = view.getInt16(hhea + 6);
    this.lineGap = view.getInt16(hhea + 8);
    this.numberOfHMetrics = view.getUint16(hhea + 34);
    this.numGlyphs = view.getUint16(this.table("maxp") + 4);
    const os2 = this.tables.get("OS/2");
    this.capHeight = os2 && os2.length >= 90 ? view.getInt16(os2.offset + 88) : Math.round(0.7 * this.unitsPerEm);
    const post = this.tables.get("post");
    this.italicAngle = post ? view.getInt32(post.offset + 4) / 65536 : 0;
    this.postScriptName = this.readName(6) || "Font";
    this.cmap = this.readCmap();
    this.widthCache = new Map();
  }

  table(tag) {
    const entry = this.tables.get(tag);
    if (!entry) throw new Error(`Police incomplète : table ${tag} absente.`);
    return entry.offset;
  }

  readName(id) {
    const entry = this.tables.get("name");
    if (!entry) return "";
    const v = this.view;
    const base = entry.offset;
    const count = v.getUint16(base + 2);
    const strings = base + v.getUint16(base + 4);
    for (let i = 0; i < count; i++) {
      const rec = base + 6 + 12 * i;
      const platform = v.getUint16(rec);
      const nameId = v.getUint16(rec + 6);
      if (nameId !== id) continue;
      const length = v.getUint16(rec + 8);
      const offset = strings + v.getUint16(rec + 10);
      let out = "";
      if (platform === 3 || platform === 0) for (let k = 0; k < length; k += 2) out += String.fromCharCode(v.getUint16(offset + k));
      else for (let k = 0; k < length; k++) out += String.fromCharCode(this.bytes[offset + k]);
      const safe = out.replace(/[^A-Za-z0-9_-]/g, "");
      if (safe) return safe;
    }
    return "";
  }

  readCmap() {
    const v = this.view;
    const base = this.table("cmap");
    const count = v.getUint16(base + 2);
    let format4 = -1;
    let format12 = -1;
    for (let i = 0; i < count; i++) {
      const platform = v.getUint16(base + 4 + 8 * i);
      const encoding = v.getUint16(base + 6 + 8 * i);
      const offset = base + v.getUint32(base + 8 + 8 * i);
      const format = v.getUint16(offset);
      if (format === 12 && (platform === 3 && encoding === 10 || platform === 0)) format12 = offset;
      if (format === 4 && (platform === 3 && encoding === 1 || platform === 0)) format4 = offset;
    }
    const map = new Map();
    if (format12 >= 0) {
      const groups = v.getUint32(format12 + 12);
      for (let i = 0; i < groups; i++) {
        const at = format12 + 16 + 12 * i;
        const start = v.getUint32(at);
        const end = v.getUint32(at + 4);
        const glyph = v.getUint32(at + 8);
        for (let c = start; c <= end && c <= 0x10ffff; c++) map.set(c, glyph + (c - start));
      }
    } else if (format4 >= 0) {
      const segX2 = v.getUint16(format4 + 6);
      const ends = format4 + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const ranges = deltas + segX2;
      for (let s = 0; s < segX2; s += 2) {
        const end = v.getUint16(ends + s);
        const start = v.getUint16(starts + s);
        const delta = v.getInt16(deltas + s);
        const rangeOffset = v.getUint16(ranges + s);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let glyph;
          if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
          else {
            const at = ranges + s + rangeOffset + 2 * (c - start);
            glyph = v.getUint16(at);
            if (glyph) glyph = (glyph + delta) & 0xffff;
          }
          if (glyph) map.set(c, glyph);
        }
      }
    }
    return map;
  }

  glyphId(codePoint) {
    return this.cmap.get(codePoint) ?? 0;
  }

  advance(glyph) {
    const hmtx = this.table("hmtx");
    const index = Math.min(glyph, this.numberOfHMetrics - 1);
    return this.view.getUint16(hmtx + 4 * index);
  }

  /** Largeur en millièmes d'em, arrondie vers le bas (comme DEC DOCX). */
  width1000(glyph) {
    let width = this.widthCache.get(glyph);
    if (width === undefined) {
      width = Math.floor((this.advance(glyph) * 1000) / this.unitsPerEm);
      this.widthCache.set(glyph, width);
    }
    return width;
  }

  get ascent1000() { return (this.ascender * 1000) / this.unitsPerEm; }
  get descent1000() { return (this.descender * 1000) / this.unitsPerEm; }
  get lineGap1000() { return Math.ceil((this.lineGap * 1000) / this.unitsPerEm); }

  glyphRange(glyph) {
    const loca = this.table("loca");
    if (this.indexToLocFormat === 0) {
      return [this.view.getUint16(loca + 2 * glyph) * 2, this.view.getUint16(loca + 2 * glyph + 2) * 2];
    }
    return [this.view.getUint32(loca + 4 * glyph), this.view.getUint32(loca + 4 * glyph + 4)];
  }

  /**
   * Sous-ensemble : mêmes numéros de glyphes, mais seuls les glyphes
   * utilisés gardent leur dessin. Les tables d'agencement et de variation,
   * inutiles dans un PDF, sont retirées.
   */
  subset(usedGlyphs) {
    const glyf = this.table("glyf");
    const keep = new Set([0, ...usedGlyphs]);
    const queue = [...keep];
    while (queue.length) {
      const glyph = queue.pop();
      if (glyph >= this.numGlyphs) continue;
      const [start, end] = this.glyphRange(glyph);
      if (end <= start) continue;
      const at = glyf + start;
      if (this.view.getInt16(at) >= 0) continue; // glyphe simple
      let p = at + 10;
      for (;;) {
        const flags = this.view.getUint16(p);
        const component = this.view.getUint16(p + 2);
        if (!keep.has(component)) { keep.add(component); queue.push(component); }
        p += 4 + (flags & 1 ? 4 : 2);
        if (flags & 8) p += 2; else if (flags & 0x40) p += 4; else if (flags & 0x80) p += 8;
        if (!(flags & 0x20)) break;
      }
    }
    const parts = [];
    const offsets = new Uint32Array(this.numGlyphs + 1);
    let size = 0;
    for (let glyph = 0; glyph < this.numGlyphs; glyph++) {
      offsets[glyph] = size;
      if (!keep.has(glyph)) continue;
      const [start, end] = this.glyphRange(glyph);
      if (end <= start) continue;
      const data = this.bytes.subarray(glyf + start, glyf + end);
      parts.push(data);
      size += data.length;
      if (size % 4) { const pad = 4 - (size % 4); parts.push(new Uint8Array(pad)); size += pad; }
    }
    offsets[this.numGlyphs] = size;
    const newGlyf = concat(parts);
    const newLoca = new Uint8Array(4 * (this.numGlyphs + 1));
    const locaView = new DataView(newLoca.buffer);
    offsets.forEach((offset, i) => locaView.setUint32(4 * i, offset));

    const tables = new Map();
    for (const tag of ["OS/2", "cmap", "cvt ", "fpgm", "hhea", "hmtx", "maxp", "name", "post", "prep"]) {
      const entry = this.tables.get(tag);
      if (entry) tables.set(tag, this.bytes.slice(entry.offset, entry.offset + entry.length));
    }
    const headEntry = this.tables.get("head");
    const head = this.bytes.slice(headEntry.offset, headEntry.offset + headEntry.length);
    const headView = new DataView(head.buffer);
    headView.setUint32(8, 0); // checkSumAdjustment, recalculé plus bas
    headView.setInt16(50, 1); // loca au format long
    tables.set("head", head);
    tables.set("glyf", newGlyf);
    tables.set("loca", newLoca);
    return buildSfnt(tables);
  }
}

function tableChecksum(bytes) {
  const padded = bytes.length % 4 ? concat([bytes, new Uint8Array(4 - (bytes.length % 4))]) : bytes;
  const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
  return sum;
}

function buildSfnt(tables) {
  const tags = [...tables.keys()].sort();
  const count = tags.length;
  let entrySelector = 0;
  while (1 << (entrySelector + 1) <= count) entrySelector++;
  const searchRange = (1 << entrySelector) * 16;
  const headerSize = 12 + 16 * count;
  let offset = headerSize;
  const layout = tags.map((tag) => {
    const data = tables.get(tag);
    const entry = { tag, data, offset, checksum: tableChecksum(data) };
    offset += data.length + ((4 - (data.length % 4)) % 4);
    return entry;
  });
  const out = new Uint8Array(offset);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  view.setUint16(6, searchRange);
  view.setUint16(8, entrySelector);
  view.setUint16(10, count * 16 - searchRange);
  layout.forEach((entry, i) => {
    const at = 12 + 16 * i;
    for (let k = 0; k < 4; k++) out[at + k] = entry.tag.charCodeAt(k);
    view.setUint32(at + 4, entry.checksum);
    view.setUint32(at + 8, entry.offset);
    view.setUint32(at + 12, entry.data.length);
    out.set(entry.data, entry.offset);
  });
  const head = layout.find((entry) => entry.tag === "head");
  view.setUint32(head.offset + 8, (0xb1b0afba - tableChecksum(out)) >>> 0);
  return out;
}

// ---------------------------------------------------------------------------
// Mesure du texte
// ---------------------------------------------------------------------------

/** Polices prêtes à mesurer : `bytes` dans l'ordre de BROCHURE_ASSETS. */
export function loadBrochureFonts(bytes) {
  const list = bytes.map((data) => (data instanceof Uint8Array ? data : new Uint8Array(data)));
  return {
    fonts: list.slice(0, 6).map((data) => new TrueTypeFont(data)),
    ornament: list[6] && list[6].length ? list[6] : null,
  };
}

class Metrics {
  constructor(fonts) {
    this.fonts = fonts.fonts;
    this.ornament = fonts.ornament;
    this.cache = new Map();
  }

  charWidth(face, codePoint) {
    const key = `${face}:${codePoint}`;
    let width = this.cache.get(key);
    if (width === undefined) {
      const font = this.fonts[FACES[face].font];
      const glyph = font.glyphId(codePoint === 0x202f ? 0xa0 : codePoint);
      // Le gras simulé épaissit le trait d'environ 3 % de la taille.
      width = font.width1000(glyph) / 1000 + (fakeBold(face) ? 0.012 : 0);
      this.cache.set(key, width);
    }
    return width;
  }

  width(text, face, size) {
    let total = 0;
    for (const char of text) total += this.charWidth(face, char.codePointAt(0));
    return total * size;
  }

  ornamentHeight(width) {
    const bytes = this.ornament;
    if (!bytes || bytes.length < 24) return width / 4;
    const w = ((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0;
    const h = ((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0;
    if (w <= 0 || h <= 0) return width / 4;
    return (width * h) / w;
  }

  /** Coupe un paragraphe en lignes (algorithme glouton, comme Word). */
  breakLines(para, maxWidth) {
    const words = [];
    let current = [];
    let currentWidth = 0;
    const finishWord = (spaceWidth) => {
      if (!current.length) return;
      words.push({ pieces: current, width: currentWidth, spaceWidth });
      current = [];
      currentWidth = 0;
    };
    for (const p of para.pieces) {
      const parts = p.text.split(" ");
      for (let i = 0; i < parts.length; i++) {
        if (i > 0) {
          const space = this.width(" ", p.face, para.size);
          if (current.length) finishWord(space);
          else if (words.length) words.at(-1).spaceWidth += space; // espaces multiples conservées
        }
        const part = parts[i];
        if (!part) continue;
        current.push(piece(part, p.face));
        currentWidth += this.width(part, p.face, para.size);
      }
    }
    finishWord(0);

    const lines = [];
    let line = [];
    let lineWidth = 0;
    let lineSpaces = 0;
    const shrink = para.align === "justify" ? 1 - JUSTIFIED_SPACE_SHRINK : 0;
    for (const word of words) {
      if (word.width > maxWidth) {
        // Mot plus long qu'une ligne (adresse, lien) : coupure forcée.
        if (line.length) {
          lines.push({ words: line, width: lineWidth, last: false });
          line = [];
          lineWidth = 0;
          lineSpaces = 0;
        }
        for (const chunk of this.splitLongWord(word, para.size, maxWidth)) lines.push({ words: [chunk], width: chunk.width, last: false });
        const tail = lines.pop();
        line = [...tail.words];
        lineWidth = tail.width;
        lineSpaces = 0;
        continue;
      }
      const space = line.length ? line.at(-1).spaceWidth : 0;
      const fits = lineWidth + space + word.width - (lineSpaces + space) * shrink <= maxWidth + 0.01;
      if (line.length && !fits) {
        lines.push({ words: line, width: lineWidth, last: false });
        line = [word];
        lineWidth = word.width;
        lineSpaces = 0;
      } else {
        line.push(word);
        lineWidth += space + word.width;
        lineSpaces += space;
      }
    }
    if (line.length || !lines.length) lines.push({ words: line, width: lineWidth, last: true });
    else lines[lines.length - 1] = { ...lines.at(-1), last: true };
    return lines;
  }

  splitLongWord(word, size, maxWidth) {
    const chunks = [];
    let pieces = [];
    let buffer = "";
    let chunkWidth = 0;
    for (const p of word.pieces) {
      for (const char of p.text) {
        const w = this.width(char, p.face, size);
        if (chunkWidth + w > maxWidth && chunkWidth > 0) {
          if (buffer) pieces.push(piece(buffer, p.face));
          chunks.push({ pieces, width: chunkWidth, spaceWidth: 0 });
          pieces = [];
          buffer = "";
          chunkWidth = 0;
        }
        buffer += char;
        chunkWidth += w;
      }
      if (buffer) { pieces.push(piece(buffer, p.face)); buffer = ""; }
    }
    chunks.push({ pieces, width: chunkWidth, spaceWidth: word.spaceWidth });
    return chunks;
  }
}

// ---------------------------------------------------------------------------
// Paragraphes et placement sur les pages
// ---------------------------------------------------------------------------

function para(pieces, options) {
  return {
    pieces,
    size: options.size,
    leading: options.leading,
    align: options.align,
    spaceBefore: options.spaceBefore ?? 0,
    spaceAfter: options.spaceAfter ?? 0,
    keepWithNext: options.keepWithNext ?? false,
    keepTogether: options.keepTogether ?? false,
    underline: options.underline ?? false,
    isImage: false,
    isSpacer: false,
    imageHeight: 0,
    // Mis en haut d'une nouvelle page par les règles d'enchaînement : le
    // fichier Word porte alors un saut de section juste avant.
    breakBefore: false,
  };
}

const imagePara = ({ height, spaceBefore, spaceAfter }) => ({
  pieces: [], size: 0, leading: 0, align: "center", spaceBefore, spaceAfter,
  keepWithNext: true, keepTogether: true, underline: false, isImage: true, isSpacer: false, imageHeight: height,
});

const spacerPara = (height) => ({
  pieces: [], size: 0, leading: 0, align: "left", spaceBefore: 0, spaceAfter: height,
  keepWithNext: true, keepTogether: true, underline: false, isImage: false, isSpacer: true, imageHeight: 0,
});

const placedHeight = (item) => (item.para.isImage
  ? item.para.imageHeight + item.para.spaceBefore + item.para.spaceAfter
  : item.para.isSpacer
    ? item.para.spaceAfter
    : item.para.spaceBefore + item.lines.length * item.para.leading + item.para.spaceAfter);

const newPage = (blank = false) => ({ blank, noHeader: false, ops: [] });

class Flow {
  constructor(metrics, columns) {
    this.metrics = metrics;
    this.columns = columns;
    this.columnWidth = columns === 1 ? BODY_WIDTH : (BODY_WIDTH - COLUMN_GAP) / columns;
    this.items = [];
    this.top = TOP;
    this.bottom = TOP + BODY_HEIGHT;
  }

  placeAll(paras) {
    for (const p of paras) {
      const lines = p.isImage || p.isSpacer ? [] : this.metrics.breakLines(p, this.columnWidth);
      const item = { para: p, lines };
      item.height = placedHeight(item);
      this.items.push(item);
    }
  }

  /** Une colonne de texte suivi : veuves/orphelines, paragraphes insécables. */
  finish() {
    const pages = [newPage()];
    const bottom = this.bottom;
    let y = this.top;
    let atTop = true;
    const nextPage = () => { pages.push(newPage()); y = this.top; atTop = true; };
    const chainHeight = (index) => {
      let total = 0;
      for (let i = index; i < this.items.length; i++) {
        const item = this.items[i];
        const p = item.para;
        if (!p.keepWithNext) {
          // Seules les deux premières lignes du dernier paragraphe comptent.
          total += p.keepTogether || item.lines.length <= 3 ? item.height : p.spaceBefore + 2 * p.leading;
          break;
        }
        total += item.height;
      }
      return total;
    };

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const p = item.para;
      if (p.keepWithNext && !atTop && y + chainHeight(i) > bottom + 0.01) { nextPage(); p.breakBefore = true; }
      const before = atTop ? 0 : p.spaceBefore;

      if (p.isImage) {
        if (!atTop && y + before + p.imageHeight > bottom + 0.01) nextPage();
        const top = y + (atTop ? 0 : p.spaceBefore);
        pages.at(-1).ops.push({ type: "image", x: (BODY_WIDTH - ORNAMENT_WIDTH) / 2, y: top, width: ORNAMENT_WIDTH, height: p.imageHeight });
        y = top + p.imageHeight + p.spaceAfter;
        atTop = false;
        continue;
      }
      if (p.isSpacer) {
        if (!atTop) y += p.spaceAfter;
        continue;
      }

      const lines = item.lines;
      if (p.keepTogether && !atTop && y + before + lines.length * p.leading > bottom + 0.01) { nextPage(); p.breakBefore = true; }
      y += atTop ? 0 : p.spaceBefore;
      let index = 0;
      while (index < lines.length) {
        const available = Math.floor((bottom - y + 0.01) / p.leading);
        const remaining = lines.length - index;
        let take = Math.min(Math.max(available, 0), remaining);
        if (take < remaining) {
          // Contrôle des veuves et orphelines (2 lignes minimum).
          if (take < 2 && !atTop) take = 0;
          if (remaining - take < 2 && take > 0) take = remaining - 2;
          if (take < 2 && !atTop) take = 0;
          if (take <= 0 && atTop) take = Math.min(Math.max(available, 1), remaining);
        }
        for (let k = 0; k < take; k++) {
          this.emitLine(pages.at(-1), lines[index + k], p, 0, this.columnWidth, y);
          y += p.leading;
        }
        index += take;
        atTop = false;
        if (index < lines.length) nextPage();
      }
      y += p.spaceAfter;
    }
    if (!pages.at(-1).ops.length && pages.length > 1) pages.pop();
    return pages;
  }

  /** Deux colonnes (liste des chapitres), dernière page équilibrée, note dessous. */
  finishColumnsWithNote(note) {
    const noteLines = this.metrics.breakLines(note, BODY_WIDTH);
    const noteHeight = note.spaceBefore + noteLines.length * note.leading;
    const fullHeight = BODY_HEIGHT;

    const pageItems = [];
    let start = 0;
    while (start < this.items.length) {
      const count = this.fitCount(start, fullHeight);
      pageItems.push(this.items.slice(start, start + count));
      start += count;
    }
    if (!pageItems.length) pageItems.push([]);

    // La dernière page doit aussi accueillir la note.
    let last = pageItems.pop();
    const carry = [];
    while (last.length && this.columnsFor(last, fullHeight - noteHeight) == null) carry.unshift(last.pop());
    if (carry.length) { pageItems.push(last); last = carry; }
    pageItems.push(last);

    const pages = [];
    pageItems.forEach((items, p) => {
      const page = newPage();
      const isLast = p === pageItems.length - 1;
      let height = fullHeight;
      if (isLast) {
        // Plus petite hauteur de colonne qui contient tout (équilibrage).
        let low = 0;
        let high = fullHeight - noteHeight;
        for (let step = 0; step < 30; step++) {
          const mid = (low + high) / 2;
          if (this.columnsFor(items, mid) != null) high = mid; else low = mid;
        }
        height = high;
      }
      const columns = this.columnsFor(items, height) ?? [items];
      let bottom = this.top;
      columns.forEach((column, c) => {
        let y = this.top;
        const x = c * (this.columnWidth + COLUMN_GAP);
        column.forEach((item, i) => {
          y += i === 0 ? 0 : item.para.spaceBefore;
          for (const line of item.lines) {
            this.emitLine(page, line, item.para, x, this.columnWidth, y);
            if (item.para.underline) page.ops.push({ type: "rule", x, y: y + item.para.size * 1.08, width: line.width });
            y += item.para.leading;
          }
          y += item.para.spaceAfter;
        });
        if (y > bottom) bottom = y;
      });
      if (isLast) {
        let y = bottom + note.spaceBefore;
        for (const line of noteLines) {
          this.emitLine(page, line, note, 0, BODY_WIDTH, y);
          y += note.leading;
        }
      }
      pages.push(page);
    });
    return pages;
  }

  fitCount(start, height) {
    let column = 0;
    let y = 0;
    let count = 0;
    for (let i = start; i < this.items.length; i++) {
      const item = this.items[i];
      const h = item.height - (y === 0 ? item.para.spaceBefore : 0);
      if (y + h > height + 0.01 && y > 0) {
        column++;
        y = 0;
        if (column >= this.columns) break;
        y = item.height - item.para.spaceBefore;
      } else {
        y += h;
      }
      count++;
    }
    return count === 0 ? 1 : count;
  }

  columnsFor(items, height) {
    const result = [[]];
    let y = 0;
    for (const item of items) {
      const h = item.height - (y === 0 ? item.para.spaceBefore : 0);
      if (y + h > height + 0.01 && y > 0) {
        if (result.length >= this.columns) return null;
        result.push([]);
        y = item.height - item.para.spaceBefore;
        if (y > height + 0.01) return null;
      } else {
        if (h > height + 0.01) return null;
        y += h;
      }
      result.at(-1).push(item);
    }
    return result;
  }

  emitLine(page, line, p, x0, width, y) {
    if (!line.words.length) return;
    let x = x0;
    let gapExtra = 0;
    if (p.align === "center") x += (width - line.width) / 2;
    else if (p.align === "justify" && !line.last && line.words.length > 1) gapExtra = (width - line.width) / (line.words.length - 1);
    line.words.forEach((word, w) => {
      let wx = x;
      for (const pc of word.pieces) {
        page.ops.push({ type: "text", x: wx, y, text: pc.text, face: pc.face, size: p.size, leading: p.leading });
        wx += this.metrics.width(pc.text, pc.face, p.size);
      }
      x += word.width;
      if (w < line.words.length - 1) x += word.spaceWidth + gapExtra;
    });
  }
}

const CONTACT_GROUP = /([^\s():;][^():;]{0,40}?)\s*[:：]\s*(\((?:[^()]|\([^()]*\))*\)|\+[\d\s–\-]+\d)/g;

function contactRuns(line, language = "fr") {
  const sp = (text) => (language === "fr" ? frenchSpacing(text) : text);
  const pieces = [];
  let index = 0;
  for (const match of line.matchAll(CONTACT_GROUP)) {
    if (match.index > index) {
      const before = line.substring(index, match.index);
      if (before.trim()) pieces.push(piece(before, "serifItalic"));
      else if (pieces.length) pieces.push(piece("   ", "serifItalic"));
    }
    const country = match[1].trim().replaceAll(" ", NBSP);
    const numbers = match[2].replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replaceAll(" ", NBSP);
    pieces.push(piece(language === "fr" ? `${country}${NBSP}:` : `${country}:`, "serifBoldItalic"));
    pieces.push(piece(`${NBSP}${numbers}`, "serifItalic"));
    index = match.index + match[0].length;
  }
  if (index < line.length) {
    const rest = line.substring(index);
    if (rest.trim()) pieces.push(piece(sp(rest.trim()), "serifItalic"));
  }
  if (!pieces.length) pieces.push(piece(line, "serifItalic"));
  return pieces;
}

const roundLeading = (value) => Math.round(value * 20) / 20;

// Typographie française (espaces insécables) seulement pour le français.
const typography = (content) => (content.language === "fr" || content.language == null ? frenchSpacing : (text) => String(text));

function layoutSermon(content, metrics, size, factor) {
  const frenchSpacing = typography(content);
  const leading = roundLeading(size * factor);
  const paras = [para([piece(frenchSpacing(content.title), "serifBold")], { size, leading, align: "center", spaceAfter: leading, keepWithNext: true, keepTogether: true })];
  for (const block of content.blocks) {
    if (block.kind === "numbered") {
      paras.push(para([
        piece(`${block.number}${NBSP.repeat(NUMBER_GAP)}`, "serifBold"),
        ...quoteRuns(frenchSpacing(block.text), "serif", "serifItalic"),
      ], { size, leading, align: "justify" }));
    } else if (block.kind === "heading") {
      paras.push(para([piece(frenchSpacing(block.text), "serifBold")], { size, leading, align: "center", spaceBefore: leading / 2, keepWithNext: true, keepTogether: true }));
    } else if (block.kind === "plain") {
      // Suite d'un paragraphe (réplique, citation) : sans numéro.
      paras.push(para(quoteRuns(frenchSpacing(block.text), "serif", "serifItalic"), { size, leading, align: "justify" }));
    } else {
      paras.push(para([piece(frenchSpacing(block.text), "serifItalic")], { size, leading, align: "left" }));
    }
  }

  // Bloc final (fleuron, appel, numéros) : toujours sur une même page.
  const endMatter = [];
  if (content.contactLines.some(Boolean)) {
    endMatter.push(metrics.ornament
      ? imagePara({ height: metrics.ornamentHeight(ORNAMENT_WIDTH), spaceBefore: leading * 1.2, spaceAfter: leading * 0.8 })
      : spacerPara(leading * 2));
    let pendingSpace = 0;
    for (const line of content.contactLines) {
      if (!line) { pendingSpace += 12 * 1.15 * 0.8; continue; }
      CONTACT_GROUP.lastIndex = 0;
      const isContact = new RegExp(CONTACT_GROUP.source).test(line) || line.includes("@") || line.includes("+");
      const lineSize = isContact ? 12 : 11;
      endMatter.push(para(contactRuns(line, content.language), { size: lineSize, leading: roundLeading(lineSize * 1.15), align: "center", spaceBefore: pendingSpace, keepTogether: true }));
      pendingSpace = 0;
    }
    endMatter.forEach((p, i) => { p.keepTogether = true; p.keepWithNext = i < endMatter.length - 1; });
  }

  const flow = new Flow(metrics, 1);
  flow.placeAll([...paras, ...endMatter]);
  return { size, leading, pages: flow.finish(), paras, endMatter };
}

function layoutList(content, metrics, size) {
  const frenchSpacing = typography(content);
  const label = (number) => (content.language === "fr" || content.language == null ? `Kacou${NBSP}${number}${NBSP}:` : `Kacou${NBSP}${number}:`);
  const leading = roundLeading(size * 1.13);
  const items = [
    para([piece(content.listHeading, "garamondBold")], { size, leading, align: "left", underline: true, keepWithNext: true, keepTogether: true }),
    para([piece(content.listSubheading, "garamondItalic")], { size, leading, align: "left", spaceAfter: leading * 0.6, keepWithNext: true, keepTogether: true }),
    ...content.chapters.map((chapter) => para([
      piece(label(chapter.number), "garamondBold"),
      piece(` ${frenchSpacing(chapter.title)}`, "garamond"),
    ], { size, leading, align: "left", keepTogether: true })),
  ];
  const note = para([piece(frenchSpacing(content.note), "garamondItalic")], { size, leading, align: "center", spaceBefore: leading });
  const flow = new Flow(metrics, 2);
  flow.placeAll(items);
  return { size, leading, pages: flow.finishColumnsWithNote(note), items, note };
}

function choicePenalty(choice) {
  const listSize = choice.list?.size ?? 10;
  const listPenalty = listSize < 10 ? (10 - listSize) * 2 : 0;
  return choice.bodyPenalty + listPenalty + choice.blanks * 2;
}

function isBetter(a, b) {
  // 1. le moins de feuilles possible ; 2. la meilleure lisibilité.
  if (a.totalPages !== b.totalPages) return a.totalPages < b.totalPages;
  const pa = choicePenalty(a);
  const pb = choicePenalty(b);
  if (Math.abs(pa - pb) > 1e-9) return pa < pb;
  return (a.list?.size ?? 0) > (b.list?.size ?? 0);
}

/** Calcule la mise en page qui utilise le moins de feuilles. */
export function layoutBrochure(content, fonts, { textSize = TEXT_SIZE.fixed12 } = {}) {
  const metrics = new Metrics(fonts);
  // (taille, interligne, pénalité de lisibilité)
  const bodyOptions = textSize === TEXT_SIZE.automatic
    ? [[13, 1.15, -2], [12.5, 1.15, -1], [12, 1.15, 0], [12, 1.12, 1], [12, 1.09, 2.5]]
    : [[12, 1.15, 0], [12, 1.12, 1], [12, 1.09, 2.5]];
  const listSizes = [11, 10.5, 10, 9.5, 9, 8.5, 8];

  const sermonLayouts = bodyOptions.map(([size, factor]) => layoutSermon(content, metrics, size, factor));
  const listLayouts = content.chapters.length ? listSizes.map((size) => layoutList(content, metrics, size)) : [];

  let best = null;
  sermonLayouts.forEach((sermon, b) => {
    for (const list of listLayouts.length ? listLayouts : [null]) {
      const used = sermon.pages.length + (list?.pages.length ?? 0);
      const totalPages = Math.floor((used + 3) / 4) * 4;
      const choice = { bodyPenalty: bodyOptions[b][2], sermon, list, totalPages, blanks: totalPages - used };
      if (!best || isBetter(choice, best)) best = choice;
    }
  });

  const blanks = Array.from({ length: best.blanks }, () => newPage(true));
  // Sans liste, les pages blanches complètent le livret à la fin.
  const pages = best.list ? [...best.sermon.pages, ...blanks, ...best.list.pages] : [...best.sermon.pages, ...blanks];
  pages[0].noHeader = true;

  return {
    content,
    fonts,
    metrics,
    pages,
    sermon: best.sermon,
    list: best.list,
    summary: {
      pages: best.totalPages,
      sheets: best.totalPages / 4,
      sermonPages: best.sermon.pages.length,
      listPages: best.list?.pages.length ?? 0,
      blankPages: best.blanks,
      bodySize: best.sermon.size,
      bodyLeading: best.sermon.leading,
      listSize: best.list?.size ?? 0,
    },
  };
}

/** Ordre des pages sur les feuilles : [gauche, droite] du recto puis du verso. */
export function imposition(pageCount) {
  const sides = [];
  for (let sheet = 0; sheet < pageCount / 4; sheet++) {
    sides.push([pageCount - 2 * sheet, 2 * sheet + 1]);
    sides.push([2 * sheet + 2, pageCount - 2 * sheet - 1]);
  }
  return sides;
}

// ---------------------------------------------------------------------------
// Outils binaires : concaténation, compression, PNG, ZIP
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();

function concat(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

async function pipe(bytes, transform) {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const deflate = (bytes) => pipe(bytes, new CompressionStream("deflate"));
const inflate = (bytes) => pipe(bytes, new DecompressionStream("deflate"));

/** PNG 8 bits (gris, RVB, avec ou sans alpha) → couleurs et alpha séparés. */
async function decodePng(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  let bitDepth = 0;
  let interlace = 0;
  const idat = [];
  while (at < bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    at += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[colorType];
  if (bitDepth !== 8 || !channels || interlace) throw new Error("Fleuron PNG non pris en charge.");
  const raw = await inflate(concat(idat));
  const stride = width * channels;
  const pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const out = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? pixels[out + x - channels] : 0;
      const b = y > 0 ? pixels[out - stride + x] : 0;
      const c = x >= channels && y > 0 ? pixels[out - stride + x - channels] : 0;
      let value = raw[src + x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixels[out + x] = value & 0xff;
    }
  }
  const colorChannels = colorType === 0 || colorType === 4 ? 1 : 3;
  const hasAlpha = colorType === 4 || colorType === 6;
  const color = new Uint8Array(width * height * colorChannels);
  const alpha = hasAlpha ? new Uint8Array(width * height) : null;
  for (let i = 0; i < width * height; i++) {
    for (let k = 0; k < colorChannels; k++) color[i * colorChannels + k] = pixels[i * channels + k];
    if (alpha) alpha[i] = pixels[i * channels + channels - 1];
  }
  return { width, height, color, alpha, gray: colorChannels === 1 };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Archive ZIP (DOCX) : entrées compressées « deflate » brutes. */
async function makeZip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = typeof file.data === "string" ? encoder.encode(file.data) : file.data;
    const zlib = await deflate(data);
    const compressed = zlib.subarray(2, zlib.length - 4); // sans en-tête zlib ni Adler-32
    const crc = crc32(data);
    const header = new Uint8Array(30 + name.length);
    const h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 0x0800, true);
    h.setUint16(8, 8, true);
    h.setUint32(14, crc, true);
    h.setUint32(18, compressed.length, true);
    h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    header.set(name, 30);
    const entry = new Uint8Array(46 + name.length);
    const e = new DataView(entry.buffer);
    e.setUint32(0, 0x02014b50, true);
    e.setUint16(4, 20, true);
    e.setUint16(6, 20, true);
    e.setUint16(8, 0x0800, true);
    e.setUint16(10, 8, true);
    e.setUint32(16, crc, true);
    e.setUint32(20, compressed.length, true);
    e.setUint32(24, data.length, true);
    e.setUint16(28, name.length, true);
    e.setUint32(42, offset, true);
    entry.set(name, 46);
    local.push(header, compressed);
    central.push(entry);
    offset += header.length + compressed.length;
  }
  const directory = concat(central);
  const end = new Uint8Array(22);
  const d = new DataView(end.buffer);
  d.setUint32(0, 0x06054b50, true);
  d.setUint16(8, files.length, true);
  d.setUint16(10, files.length, true);
  d.setUint32(12, directory.length, true);
  d.setUint32(16, offset, true);
  return concat([...local, directory, end]);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

const num = (value) => {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

const pdfText = (value) => {
  let hex = "FEFF";
  for (let i = 0; i < value.length; i++) hex += value.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
};

class PdfWriter {
  constructor() { this.objects = []; }
  reserve() { this.objects.push(null); return this.objects.length; }
  set(id, body, stream = null) { this.objects[id - 1] = { body, stream }; }
  add(body, stream = null) { const id = this.reserve(); this.set(id, body, stream); return id; }

  async addStream(dict, data, { compress = true } = {}) {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    const payload = compress ? await deflate(bytes) : bytes;
    const filter = compress ? "/Filter /FlateDecode " : "";
    return this.add(`<< ${dict} ${filter}/Length ${payload.length} >>`, payload);
  }

  build(rootId, infoId) {
    const chunks = [encoder.encode("%PDF-1.7\n%âãÏÓ\n")];
    let length = chunks[0].length;
    const offsets = [];
    this.objects.forEach((object, i) => {
      offsets.push(length);
      const head = encoder.encode(`${i + 1} 0 obj\n${object.body}\n`);
      const parts = object.stream ? [head, encoder.encode("stream\n"), object.stream, encoder.encode("\nendstream\nendobj\n")] : [head, encoder.encode("endobj\n")];
      for (const part of parts) { chunks.push(part); length += part.length; }
    });
    let xref = `xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
    xref += `trailer\n<< /Size ${this.objects.length + 1} /Root ${rootId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${length}\n%%EOF\n`;
    chunks.push(encoder.encode(xref));
    return concat(chunks);
  }
}

/** Glyphes utilisés par police, pour les sous-ensembles et /ToUnicode. */
function collectGlyphs(layout) {
  const used = layout.fonts.fonts.map(() => new Map());
  const note = (face, text) => {
    const font = layout.fonts.fonts[FACES[face].font];
    const map = used[FACES[face].font];
    for (const char of text) {
      const cp = char.codePointAt(0);
      const glyph = font.glyphId(cp === 0x202f ? 0xa0 : cp);
      if (!map.has(glyph)) map.set(glyph, cp);
    }
  };
  for (const page of layout.pages) for (const op of page.ops) if (op.type === "text") note(op.face, op.text);
  const reference = shortReference(layout.content);
  note("serifBoldItalic", "--- ");
  note("serifItalic", reference);
  note("serif", "- 0123456789");
  return used;
}

function toUnicodeCMap(map) {
  const entries = [...map.entries()].sort((a, b) => a[0] - b[0]);
  const hex4 = (n) => n.toString(16).padStart(4, "0").toUpperCase();
  const utf16 = (cp) => {
    if (cp < 0x10000) return hex4(cp);
    const v = cp - 0x10000;
    return hex4(0xd800 + (v >> 10)) + hex4(0xdc00 + (v & 0x3ff));
  };
  let body = "";
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    body += `${chunk.length} beginbfchar\n${chunk.map(([glyph, cp]) => `<${hex4(glyph)}> <${utf16(cp)}>`).join("\n")}\nendbfchar\n`;
  }
  return "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n" +
    body + "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n";
}

const SUBSET_TAGS = ["BRAAAA", "BRAAAB", "BRAAAC", "BRAAAD", "BRAAAE", "BRAAAF"];

async function addFonts(writer, layout, used) {
  const ids = [];
  for (let index = 0; index < layout.fonts.fonts.length; index++) {
    const font = layout.fonts.fonts[index];
    const map = used[index];
    if (!map.size) { ids.push(null); continue; }
    const glyphs = [...map.keys()].sort((a, b) => a - b);
    const file = await writer.addStream(`/Length1 ${0}`, new Uint8Array(0)); // réservé ci-dessous
    const subset = font.subset(glyphs);
    const compressed = await deflate(subset);
    writer.set(file, `<< /Filter /FlateDecode /Length ${compressed.length} /Length1 ${subset.length} >>`, compressed);
    const name = `${SUBSET_TAGS[index]}+${font.postScriptName}`;
    const scale = 1000 / font.unitsPerEm;
    const flags = 32 | (index === 2 || index === 3 || index === 5 ? 64 : 0) | 2;
    const descriptor = writer.add(`<< /Type /FontDescriptor /FontName /${name} /Flags ${flags} /FontBBox [${font.bbox.map((v) => Math.round(v * scale)).join(" ")}] /ItalicAngle ${num(font.italicAngle)} /Ascent ${Math.round(font.ascender * scale)} /Descent ${Math.round(font.descender * scale)} /CapHeight ${Math.round(font.capHeight * scale)} /StemV 80 /FontFile2 ${file} 0 R >>`);
    const widths = glyphs.map((glyph) => `${glyph} [${font.width1000(glyph)}]`).join(" ");
    const cid = writer.add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptor} 0 R /DW 1000 /W [${widths}] /CIDToGIDMap /Identity >>`);
    const unicode = await writer.addStream("", toUnicodeCMap(map));
    ids.push(writer.add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${unicode} 0 R >>`));
  }
  return ids;
}

async function addOrnament(writer, bytes) {
  if (!bytes) return null;
  const png = await decodePng(bytes);
  let smask = "";
  if (png.alpha) {
    const id = await writer.addStream(`/Type /XObject /Subtype /Image /Width ${png.width} /Height ${png.height} /ColorSpace /DeviceGray /BitsPerComponent 8`, png.alpha);
    smask = ` /SMask ${id} 0 R`;
  }
  return writer.addStream(`/Type /XObject /Subtype /Image /Width ${png.width} /Height ${png.height} /ColorSpace /${png.gray ? "DeviceGray" : "DeviceRGB"} /BitsPerComponent 8${smask}`, png.color);
}

/** Contenu d'une page A5 (coordonnées PDF, origine en bas à gauche). */
function pageContent(layout, page, number) {
  if (page.blank) return "";
  const { metrics, content } = layout;
  const fonts = layout.fonts.fonts;
  const left = number % 2 === 1 ? INSIDE : OUTSIDE; // page impaire = page de droite
  const graphics = [];
  const text = ["BT", "0 g 0 G"];
  let state = { font: -1, size: -1, mode: 0, width: -1 };

  const hexFor = (face, value) => {
    const font = fonts[FACES[face].font];
    let hex = "";
    for (const char of value) {
      const cp = char.codePointAt(0);
      hex += font.glyphId(cp === 0x202f ? 0xa0 : cp).toString(16).padStart(4, "0");
    }
    return hex;
  };

  const draw = (value, face, size, x, top, leading) => {
    if (!value) return;
    const fontIndex = FACES[face].font;
    const font = fonts[fontIndex];
    const height = ((font.ascent1000 - font.descent1000 + font.lineGap1000) * size) / 1000;
    const baseline = top + (leading - height) / 2 + ((font.ascent1000 + font.lineGap1000) * size) / 1000;
    if (state.font !== fontIndex || state.size !== size) {
      text.push(`/F${fontIndex} ${num(size)} Tf`);
      state.font = fontIndex;
      state.size = size;
    }
    const bold = fakeBold(face);
    if (bold) {
      const lineWidth = size * 0.03;
      if (state.mode !== 2) { text.push("2 Tr"); state.mode = 2; }
      if (state.width !== lineWidth) { text.push(`${num(lineWidth)} w`); state.width = lineWidth; }
    } else if (state.mode !== 0) {
      text.push("0 Tr");
      state.mode = 0;
    }
    text.push(`1 0 0 1 ${num(left + x)} ${num(PAGE_HEIGHT - baseline)} Tm <${hexFor(face, value)}> Tj`);
  };

  for (const op of page.ops) {
    if (op.type === "text") draw(op.text, op.face, op.size, op.x, op.y, op.leading);
    else if (op.type === "rule") {
      const y = num(PAGE_HEIGHT - op.y);
      graphics.push(`q 0 G 0.5 w ${num(left + op.x)} ${y} m ${num(left + op.x + op.width)} ${y} l S Q`);
    } else if (op.type === "image" && layout.fonts.ornament) {
      graphics.push(`q ${num(op.width)} 0 0 ${num(op.height)} ${num(left + op.x)} ${num(PAGE_HEIGHT - op.y - op.height)} cm /Im0 Do Q`);
    }
  }

  const center = left + BODY_WIDTH / 2;
  const reference = shortReference(content);
  if (!page.noHeader && reference) {
    const parts = [["--- ", "serifBoldItalic"], [reference, "serifItalic"], [" ---", "serifBoldItalic"]];
    const total = parts.reduce((sum, [value, face]) => sum + metrics.width(value, face, 8), 0);
    let x = center - total / 2;
    for (const [value, face] of parts) {
      draw(value, face, 8, x - left, HEADER_TOP, 9.6);
      x += metrics.width(value, face, 8);
    }
  }
  const folio = `- ${number} -`;
  const folioWidth = metrics.width(folio, "serif", 11);
  draw(folio, "serif", 11, center - folioWidth / 2 - left, PAGE_HEIGHT - FOOTER_BOTTOM - 12.65, 12.65);
  text.push("ET");
  return `${graphics.join("\n")}\n${text.join("\n")}\n`;
}

async function buildPdf(layout, { booklet }) {
  const writer = new PdfWriter();
  const catalog = writer.reserve();
  const pagesId = writer.reserve();
  const info = writer.add(`<< /Title ${pdfText(layout.content.title)} /Creator ${pdfText("PDF Studio — brochure d’impression")} /Producer (PDF Studio) >>`);
  const used = collectGlyphs(layout);
  const fontIds = await addFonts(writer, layout, used);
  const image = await addOrnament(writer, layout.fonts.ornament);
  const fontRes = fontIds.map((id, i) => (id ? `/F${i} ${id} 0 R` : "")).join(" ");
  const resources = `<< /Font << ${fontRes} >>${image ? ` /XObject << /Im0 ${image} 0 R >>` : ""} >>`;

  // Chaque page A5 est un formulaire (XObject) réutilisable.
  const forms = [];
  for (let i = 0; i < layout.pages.length; i++) {
    forms.push(await writer.addStream(`/Type /XObject /Subtype /Form /BBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources ${resources}`, pageContent(layout, layout.pages[i], i + 1)));
  }

  const kids = [];
  const addPage = async (width, height, placements) => {
    const xobjects = placements.map(({ form }, i) => `/P${i} ${form} 0 R`).join(" ");
    const draw = placements.map(({ x, y }, i) => `q 1 0 0 1 ${num(x)} ${num(y)} cm /P${i} Do Q`).join("\n");
    const contents = await writer.addStream("", draw);
    kids.push(writer.add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << ${xobjects} >> >> /Contents ${contents} 0 R >>`));
  };

  if (booklet) {
    const offsetX = (SHEET_WIDTH - 2 * PAGE_WIDTH) / 2;
    const offsetY = (SHEET_HEIGHT - PAGE_HEIGHT) / 2;
    for (const side of imposition(layout.pages.length)) {
      await addPage(SHEET_WIDTH, SHEET_HEIGHT, side.map((number, half) => ({ form: forms[number - 1], x: offsetX + half * PAGE_WIDTH, y: offsetY })));
    }
  } else {
    for (const form of forms) await addPage(PAGE_WIDTH, PAGE_HEIGHT, [{ form, x: 0, y: 0 }]);
  }

  writer.set(pagesId, `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(" ")}] /Count ${kids.length} >>`);
  const prefs = booklet ? " /ViewerPreferences << /Duplex /DuplexFlipShortEdge /PrintScaling /None >>" : " /ViewerPreferences << /PrintScaling /None >>";
  writer.set(catalog, `<< /Type /Catalog /Pages ${pagesId} 0 R /Lang (fr-FR)${prefs} >>`);
  return writer.build(catalog, info);
}

// ---------------------------------------------------------------------------
// DOCX (pliage livre)
// ---------------------------------------------------------------------------

const xmlEscape = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const twips = (points) => String(Math.round(points * 20));
const halfPoints = (points) => String(Math.round(points * 2));
const WORD_ALIGN = { left: "left", center: "center", justify: "both" };

function inlineImage(widthPt, heightPt) {
  const cx = Math.round(widthPt * 12700);
  const cy = Math.round(heightPt * 12700);
  return '<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
    `<wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Fleuron"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="ornement.png"/><pic:cNvPicPr/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="rIdOrnament"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
    "</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>";
}

const headerFooter = (tag, paragraphs) =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  `<w:${tag} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
  `${paragraphs || "<w:p/>"}</w:${tag}>`;

const CONTENT_TYPES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Default Extension="png" ContentType="image/png"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
  '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
  '<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
  '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
  '<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
  "</Types>";

const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
  "</Relationships>";

const documentRels = (ornament) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
  '<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
  '<Relationship Id="rIdHeaderEmpty" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/>' +
  '<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
  '<Relationship Id="rIdFooterEmpty" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>' +
  (ornament ? '<Relationship Id="rIdOrnament" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/ornement.png"/>' : "") +
  "</Relationships>";

function stylesXml(bodySize, language = "fr") {
  const size = Math.round(bodySize * 2);
  const lang = LANGUAGES[language]?.word;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    "<w:docDefaults><w:rPrDefault><w:rPr>" +
    '<w:rFonts w:ascii="Times New Roman" w:eastAsia="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>' +
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${lang ? `<w:lang w:val="${lang}" w:eastAsia="${lang}"/>` : ""}` +
    '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:widowControl/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Header"><w:name w:val="header"/><w:basedOn w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9072"/></w:tabs></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="center" w:pos="4536"/><w:tab w:val="right" w:pos="9072"/></w:tabs></w:pPr></w:style>' +
    "</w:styles>";
}

const SETTINGS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
  '<w:zoom w:percent="100"/><w:bookFoldPrinting/>' +
  '<w:defaultTabStop w:val="708"/><w:hyphenationZone w:val="425"/>' +
  '<w:characterSpacingControl w:val="doNotCompress"/>' +
  '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
  '<w:themeFontLang w:val="fr-FR"/>' +
  "</w:settings>";

function coreXml(title) {
  const now = new Date().toISOString().split(".")[0];
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${xmlEscape(title)}</dc:title><dc:creator>PDF Studio</dc:creator>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${now}Z</dcterms:created>` +
    `<dcterms:modified xsi:type="dcterms:W3CDTF">${now}Z</dcterms:modified>` +
    "</cp:coreProperties>";
}

const APP_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">' +
  "<Application>PDF Studio</Application></Properties>";

async function buildDocx(layout) {
  const { content, summary, sermon, list } = layout;
  const ornament = layout.fonts.ornament;
  let body = "";

  const run = (pc, size, underline = false) => {
    const face = FACES[pc.face];
    let props = "";
    if (face.garamond) props += '<w:rFonts w:ascii="Garamond" w:hAnsi="Garamond" w:cs="Garamond"/>';
    if (face.bold) props += "<w:b/><w:bCs/>";
    if (face.italic) props += "<w:i/><w:iCs/>";
    if (underline) props += '<w:u w:val="single"/>';
    if (size !== summary.bodySize) props += `<w:sz w:val="${halfPoints(size)}"/><w:szCs w:val="${halfPoints(size)}"/>`;
    return `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${xmlEscape(pc.text)}</w:t></w:r>`;
  };

  const paragraph = (p, extraProps = "") => {
    if (p.isImage) {
      return "<w:p><w:pPr>" +
        `<w:spacing w:before="${twips(p.spaceBefore)}" w:after="${twips(p.spaceAfter)}" w:line="240" w:lineRule="auto"/>` +
        '<w:jc w:val="center"/></w:pPr>' +
        `${ornament ? inlineImage(ORNAMENT_WIDTH, p.imageHeight) : ""}</w:p>`;
    }
    if (p.isSpacer) {
      return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${twips(p.spaceAfter)}" w:lineRule="exact"/></w:pPr></w:p>`;
    }
    let props = `<w:pPr>${extraProps}`;
    // Pas de « paragraphes solidaires » : Word afficherait un carré noir
    // dans la marge. Les sauts voulus sont des sauts de section.
    props += "<w:widowControl/>";
    props += `<w:spacing w:before="${twips(p.spaceBefore)}" w:after="${twips(p.spaceAfter)}" w:line="${twips(p.leading)}" w:lineRule="exact"/>`;
    props += `<w:jc w:val="${WORD_ALIGN[p.align]}"/></w:pPr>`;
    return `<w:p>${props}${p.pieces.map((pc) => run(pc, p.size, p.underline)).join("")}</w:p>`;
  };

  const pageMargins = () =>
    '<w:pgSz w:w="8410" w:h="11900" w:orient="landscape" w:code="9"/>' +
    `<w:pgMar w:top="${twips(TOP)}" w:right="${twips(OUTSIDE)}" w:bottom="${twips(BOTTOM)}" w:left="${twips(OUTSIDE)}" ` +
    `w:header="${twips(HEADER_TOP)}" w:footer="${twips(FOOTER_BOTTOM)}" w:gutter="${twips(INSIDE - OUTSIDE)}"/>`;

  const section = ({ type, blank, columns = 1, titlePage = false }) =>
    "<w:sectPr>" +
    `<w:headerReference w:type="default" r:id="${blank ? "rIdHeaderEmpty" : "rIdHeader"}"/>` +
    (titlePage ? '<w:headerReference w:type="first" r:id="rIdHeaderEmpty"/>' : "") +
    `<w:footerReference w:type="default" r:id="${blank ? "rIdFooterEmpty" : "rIdFooter"}"/>` +
    (titlePage ? '<w:footerReference w:type="first" r:id="rIdFooter"/>' : "") +
    `<w:type w:val="${type}"/>` +
    pageMargins() +
    `<w:cols ${columns > 1 ? `w:num="${columns}" ` : ""}w:space="${twips(COLUMN_GAP)}"/>` +
    (titlePage ? "<w:titlePg/>" : "") +
    "</w:sectPr>";

  // Sections : le texte (coupé là où la mise en page change de page pour
  // garder un titre avec la suite ou le bloc final entier), une section par
  // page blanche, la liste à deux colonnes, puis une section continue pour la
  // note (Word équilibre alors les colonnes de la dernière page).
  const sections = [];
  let current = [];
  let firstSection = true;
  const textSection = () => {
    const props = section({ type: "nextPage", blank: false, titlePage: firstSection });
    firstSection = false;
    return props;
  };
  for (const p of [...sermon.paras, ...sermon.endMatter]) {
    if (p.breakBefore && current.length) { sections.push({ paras: current, props: textSection() }); current = []; }
    current.push(paragraph(p));
  }
  sections.push({ paras: current, props: textSection() });
  for (let i = 0; i < summary.blankPages; i++) sections.push({ paras: ["<w:p><w:pPr></w:pPr></w:p>"], props: section({ type: "nextPage", blank: true }) });
  if (list) {
    sections.push({ paras: list.items.map((item) => paragraph(item)), props: section({ type: "nextPage", blank: false, columns: 2 }) });
    sections.push({ paras: [paragraph(list.note)], props: section({ type: "continuous", blank: false }) });
  }
  sections.forEach((sec, s) => {
    const isLast = s === sections.length - 1;
    sec.paras.forEach((xml, i) => {
      // Le dernier paragraphe d'une section porte son saut ; la dernière
      // section est décrite à la fin du corps.
      body += !isLast && i === sec.paras.length - 1 ? xml.replace("</w:pPr>", `${sec.props}</w:pPr>`) : xml;
    });
  });
  const finalSection = sections.at(-1).props;
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<w:body>${body}${finalSection}</w:body></w:document>`;

  const reference = shortReference(content);
  const headerXml = headerFooter("hdr", reference
    ? '<w:p><w:pPr><w:pStyle w:val="Header"/><w:jc w:val="center"/></w:pPr>' +
      '<w:r><w:rPr><w:b/><w:i/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">--- </w:t></w:r>' +
      `<w:r><w:rPr><w:i/><w:sz w:val="16"/></w:rPr><w:t>${xmlEscape(reference)}</w:t></w:r>` +
      '<w:r><w:rPr><w:b/><w:i/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> ---</w:t></w:r></w:p>'
    : "");
  const footerXml = headerFooter("ftr",
    '<w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="center"/></w:pPr>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">- </w:t></w:r>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t>1</w:t></w:r>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>' +
    '<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve"> -</w:t></w:r></w:p>');

  const files = [
    { name: "[Content_Types].xml", data: CONTENT_TYPES },
    { name: "_rels/.rels", data: ROOT_RELS },
    { name: "docProps/core.xml", data: coreXml(content.title) },
    { name: "docProps/app.xml", data: APP_XML },
    { name: "word/document.xml", data: documentXml },
    { name: "word/_rels/document.xml.rels", data: documentRels(!!ornament) },
    { name: "word/styles.xml", data: stylesXml(summary.bodySize, content.language) },
    { name: "word/settings.xml", data: SETTINGS },
    { name: "word/header1.xml", data: headerXml },
    { name: "word/header2.xml", data: headerFooter("hdr", "") },
    { name: "word/footer1.xml", data: footerXml },
    { name: "word/footer2.xml", data: headerFooter("ftr", "") },
  ];
  if (ornament) files.push({ name: "word/media/ornement.png", data: ornament });
  return makeZip(files);
}

// ---------------------------------------------------------------------------
// Point d'entrée
// ---------------------------------------------------------------------------

/** Les trois fichiers : livret à imprimer, pages A5 et Word (pliage livre). */
export async function exportBrochure(layout) {
  const [bookletPdf, pagesPdf, docx] = await Promise.all([
    buildPdf(layout, { booklet: true }),
    buildPdf(layout, { booklet: false }),
    buildDocx(layout),
  ]);
  return { bookletPdf, pagesPdf, docx };
}

/**
 * Tout en une fois : `input` = { sermonText, contactsText, chaptersText,
 * textSize }, `fonts` = loadBrochureFonts(...). Renvoie les erreurs, les
 * avertissements, le bilan et les fichiers.
 */
/** Caractères du texte que les polices de la brochure ne savent pas dessiner. */
export function missingCharacters(content, fonts) {
  const missing = new Set();
  const check = (text, font) => {
    for (const char of String(text)) {
      const code = char.codePointAt(0);
      if (code < 0x21 || code === 0xa0 || code === 0x202f || (code >= 0x2000 && code <= 0x200f)) continue;
      if (!font.glyphId(code)) missing.add(char);
    }
  };
  const serif = fonts.fonts[0];
  const garamond = fonts.fonts[4];
  check(content.title, serif);
  content.blocks.forEach((block) => check(block.text, serif));
  content.contactLines.forEach((line) => check(line, serif));
  if (content.chapters.length) {
    content.chapters.forEach((chapter) => check(chapter.title, garamond));
    [content.listHeading, content.listSubheading, content.note].forEach((text) => check(text, garamond));
  }
  return [...missing];
}

export async function buildBrochure(input, fonts) {
  const parsed = parseBrochure(input);
  if (!parsed.content) return { errors: parsed.errors, warnings: parsed.warnings, summary: null, files: null, baseName: null };
  const layout = layoutBrochure(parsed.content, fonts, { textSize: input.textSize });
  const files = await exportBrochure(layout);
  const warnings = [...parsed.warnings];
  const missing = missingCharacters(parsed.content, fonts);
  if (missing.length) {
    warnings.push(`Caractère${missing.length > 1 ? "s" : ""} absent${missing.length > 1 ? "s" : ""} de la police, ${missing.length > 1 ? "imprimés" : "imprimé"} comme un carré vide : ${missing.slice(0, 12).map((c) => `« ${c} » (U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")})`).join(", ")}. Remplacez-${missing.length > 1 ? "les" : "le"} dans le texte.`);
  }
  if (layout.summary.listSize && layout.summary.listSize < 10) {
    warnings.push(`Liste des titres réduite à ${String(layout.summary.listSize).replace(".", ",")} pt pour garder ${layout.summary.sheets} feuille${layout.summary.sheets > 1 ? "s" : ""}.`);
  }
  return { errors: [], warnings, summary: layout.summary, files, baseName: baseFileName(parsed.content), title: parsed.content.title, language: parsed.content.language };
}
