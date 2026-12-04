// Mini-Studio — lecture du texte numéroté.
// COPIE EXACTE des règles de pdfstudio/brochure-engine.js (mêmes règles que
// DEC DOCX) : parseSermonText, extractKacouChapterNumber, detectLanguage.
// Ne pas modifier ici : recopier depuis brochure-engine.js si les règles changent.

const OTHER_LANGUAGE = "other";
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

