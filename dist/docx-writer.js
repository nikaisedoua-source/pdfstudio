// PDF Studio — écriture d'un fichier Word (.docx) à partir d'un modèle simple.
// Module pur (navigateur et Node) : aucun accès au DOM ni à Office.
// Unités du modèle : points typographiques (1/72 de pouce).

const enc = new TextEncoder();
const TW = (pt) => Math.round(pt * 20);          // twips
const EMU = (pt) => Math.round(pt * 12700);      // English Metric Units
const HP = (pt) => Math.max(2, Math.round(pt * 2)); // demi-points

/* ------------------------------------------------------------------ */
/* ZIP                                                                 */
/* ------------------------------------------------------------------ */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function deflateRaw(bytes) {
  if (typeof CompressionStream !== "function") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch { return null; }
}

/** Archive ZIP (méthode « deflate » quand le navigateur sait compresser). */
export async function zip(files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const chunks = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const crc = crc32(data);
    let method = 0, body = data;
    if (!f.stored && data.length > 64) {
      const z = await deflateRaw(data);
      if (z && z.length < data.length) { method = 8; body = z; }
    }
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // noms en UTF-8
    local.setUint16(8, method, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), name, body);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, method, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, body.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let at = 0;
  for (const c of all) { out.set(c, at); at += c.length; }
  return out;
}

/* ------------------------------------------------------------------ */
/* XML                                                                 */
/* ------------------------------------------------------------------ */
// Caractères interdits en XML 1.0 retirés.
const xml = (s) => String(s ?? "")
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
  .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
  + 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
  + 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
  + 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
  + 'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" '
  + 'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const hex = (c) => (c && /^[0-9A-F]{6}$/i.test(c) ? c.toUpperCase() : null);

class Writer {
  constructor(model) {
    this.model = model;
    this.defFont = model.defaultFont || "Times New Roman";
    this.defSize = model.defaultSize || 11;
    this.rels = [];          // relations du corps : {id, type, target, external}
    this.partRels = null;    // relations de la partie en cours (en-tête/pied)
    this.media = model.media || [];
    this.mediaRel = new Map();
    this.docPr = 1;
    this.fonts = new Map(Object.entries(model.fonts || {}));
  }

  rel(type, target, external = false) {
    const list = this.partRels || this.rels;
    const key = `${type}|${target}`;
    const found = list.find((r) => r.key === key);
    if (found) return found.id;
    const id = `rId${list.length + 10}`;
    list.push({ id, key, type, target, external });
    return id;
  }
  imageRel(index) {
    return this.rel("http://schemas.openxmlformats.org/officeDocument/2006/relationships/image", `media/${this.media[index].name}`);
  }
  linkRel(url) {
    return this.rel("http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink", url, true);
  }

  // ---------- propriétés de caractère ----------
  rPr(r, inMath = false) {
    let s = "";
    const font = r.font || this.defFont;
    if (!this.fonts.has(font)) this.fonts.set(font, r.generic || "auto");
    if (font !== this.defFont || inMath) s += `<w:rFonts w:ascii="${xml(font)}" w:hAnsi="${xml(font)}" w:cs="${xml(font)}"/>`;
    if (r.bold) s += "<w:b/><w:bCs/>";
    if (r.italic) s += "<w:i/><w:iCs/>";
    if (r.strike) s += "<w:strike/>";
    const color = hex(r.color);
    if (color && color !== "000000") s += `<w:color w:val="${color}"/>`;
    if (r.spacing) s += `<w:spacing w:val="${TW(r.spacing)}"/>`;
    const size = r.size || this.defSize;
    if (Math.abs(size - this.defSize) > 0.01) s += `<w:sz w:val="${HP(size)}"/><w:szCs w:val="${HP(size)}"/>`;
    if (r.u) s += `<w:u w:val="single"${hex(r.uColor) && hex(r.uColor) !== color ? ` w:color="${hex(r.uColor)}"` : ""}/>`;
    if (hex(r.shd)) s += `<w:shd w:val="clear" w:color="auto" w:fill="${hex(r.shd)}"/>`;
    if (r.vert) s += `<w:vertAlign w:val="${r.vert === "sup" ? "superscript" : "subscript"}"/>`;
    return s ? `<w:rPr>${s}</w:rPr>` : "";
  }

  text(t) {
    return `<w:t xml:space="preserve">${xml(t)}</w:t>`;
  }

  run(r) {
    return `<w:r>${this.rPr(r)}${this.text(r.text)}</w:r>`;
  }

  // ---------- équations (OMML) ----------
  mathRuns(list) {
    return (list || []).map((r) => {
      if (r.t === "math") return this.mathNode(r.node);
      // Texte en style « normal » : la police et l'italique du PDF sont gardés.
      return `<m:r><m:rPr><m:sty m:val="${r.bold ? (r.italic ? "bi" : "b") : r.italic ? "i" : "p"}"/></m:rPr>${this.rPr({ ...r, bold: false, italic: false }, true)}<m:t xml:space="preserve">${xml(r.text)}</m:t></m:r>`;
    }).join("") || "<m:r><m:t> </m:t></m:r>";
  }
  mathNode(n) {
    if (n.t === "f") return `<m:f><m:num>${this.mathRuns(n.num)}</m:num><m:den>${this.mathRuns(n.den)}</m:den></m:f>`;
    if (n.t === "acc") return `<m:acc><m:accPr><m:chr m:val="${xml(n.chr)}"/></m:accPr><m:e>${this.mathRuns(n.e)}</m:e></m:acc>`;
    if (n.t === "rad") return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${this.mathRuns(n.e)}</m:e></m:rad>`;
    return this.mathRuns(n.runs);
  }

  // ---------- images ----------
  drawing(im) {
    const rid = this.imageRel(im.media);
    const id = this.docPr++;
    const cx = EMU(im.w), cy = EMU(im.h);
    const graphic = `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="${xml(this.media[im.media].name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    const docPr = `<wp:docPr id="${id}" name="Image ${id}"${im.alt ? ` descr="${xml(im.alt)}"` : ""}/>`;
    if (!im.float) {
      const pos = im.raise ? `<w:rPr><w:position w:val="${Math.round(im.raise * 2)}"/></w:rPr>` : "";
      return `<w:r>${pos}<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${docPr}<wp:cNvGraphicFramePr/>${graphic}</wp:inline></w:drawing></w:r>`;
    }
    const f = im.float;
    const wrap = f.behind || f.noWrap ? "<wp:wrapNone/>" : '<wp:wrapSquare wrapText="bothSides"/>';
    return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="${EMU(f.gap ?? 4)}" distR="${EMU(f.gap ?? 4)}" simplePos="0" relativeHeight="${f.behind ? 1 : 251659264 + id}" behindDoc="${f.behind ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="${f.relH || "page"}"><wp:posOffset>${EMU(f.x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="${f.relV || "paragraph"}"><wp:posOffset>${EMU(f.y)}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${wrap}${docPr}<wp:cNvGraphicFramePr/>${graphic}</wp:anchor></w:drawing></w:r>`;
  }

  // ---------- paragraphes ----------
  inline(list) {
    let s = "";
    let i = 0;
    while (i < list.length) {
      const it = list[i];
      if (it.t === "r" && it.link) {
        // Les morceaux consécutifs d'un même lien deviennent un seul lien Word.
        let j = i, inner = "";
        while (j < list.length && list[j].t === "r" && list[j].link === it.link) inner += this.run(list[j++]);
        s += `<w:hyperlink r:id="${this.linkRel(it.link)}" w:history="1">${inner}</w:hyperlink>`;
        i = j;
        continue;
      }
      s += this.inlineOne(it);
      i++;
    }
    return s;
  }
  inlineOne(it) {
    switch (it.t) {
      case "r": return this.run(it);
      case "tab": return `<w:r>${it.r ? this.rPr(it.r) : ""}<w:tab/></w:r>`;
      case "br": return "<w:r><w:br/></w:r>";
      case "page": return '<w:r><w:br w:type="page"/></w:r>';
      case "col": return '<w:r><w:br w:type="column"/></w:r>';
      case "img": return this.drawing(it);
      case "math": return `<m:oMath>${this.mathNode(it.node)}</m:oMath>`;
      case "field": return `<w:fldSimple w:instr=" ${xml(it.instr)} "><w:r>${this.rPr(it.r || {})}${this.text(it.text || "1")}</w:r></w:fldSimple>`;
      default: return "";
    }
  }

  border(tag, b) {
    if (!b) return "";
    return `<w:${tag} w:val="${b.style || "single"}" w:sz="${Math.max(2, Math.min(96, Math.round((b.w || 0.5) * 8)))}" w:space="${Math.round(b.space ?? 1)}" w:color="${hex(b.color) || "000000"}"/>`;
  }

  pPr(p) {
    let s = "";
    if (p.style) s += `<w:pStyle w:val="${p.style}"/>`;
    if (p.keepNext) s += "<w:keepNext/>";
    if (p.keepLines) s += "<w:keepLines/>";
    if (p.pageBreakBefore) s += "<w:pageBreakBefore/>";
    s += '<w:widowControl w:val="0"/>';
    if (p.borderTop || p.borderBottom) s += `<w:pBdr>${this.border("top", p.borderTop)}${this.border("bottom", p.borderBottom)}</w:pBdr>`;
    if (hex(p.shd)) s += `<w:shd w:val="clear" w:color="auto" w:fill="${hex(p.shd)}"/>`;
    if (p.tabs?.length) s += `<w:tabs>${p.tabs.map((t) => `<w:tab w:val="${t.val || "left"}"${t.leader ? ` w:leader="${t.leader}"` : ""} w:pos="${TW(t.pos)}"/>`).join("")}</w:tabs>`;
    s += "<w:suppressAutoHyphens/>";
    const line = p.lineRule && p.lineRule !== "auto" ? ` w:line="${Math.max(20, TW(p.line))}" w:lineRule="${p.lineRule}"` : ` w:line="${Math.round((p.line || 1) * 240)}" w:lineRule="auto"`;
    s += `<w:spacing w:before="${Math.max(0, TW(p.before || 0))}" w:after="${Math.max(0, TW(p.after || 0))}"${line}/>`;
    const ind = [];
    if (p.indLeft) ind.push(`w:left="${TW(p.indLeft)}"`);
    if (p.indRight) ind.push(`w:right="${TW(p.indRight)}"`);
    if (p.firstLine > 0) ind.push(`w:firstLine="${TW(p.firstLine)}"`);
    if (p.firstLine < 0) ind.push(`w:hanging="${TW(-p.firstLine)}"`);
    if (ind.length) s += `<w:ind ${ind.join(" ")}/>`;
    if (p.align && p.align !== "left") s += `<w:jc w:val="${p.align === "justify" ? "both" : p.align}"/>`;
    if (p.outline != null) s += `<w:outlineLvl w:val="${p.outline}"/>`;
    if (p.markSize) s += `<w:rPr><w:sz w:val="${HP(p.markSize)}"/><w:szCs w:val="${HP(p.markSize)}"/></w:rPr>`;
    if (p.sectPr) s += p.sectPr;
    return `<w:pPr>${s}</w:pPr>`;
  }

  paragraph(p) {
    return `<w:p>${this.pPr(p)}${this.inline(p.inl || [])}</w:p>`;
  }

  // ---------- tableaux ----------
  table(t) {
    const total = t.grid.reduce((a, b) => a + b, 0);
    const m = t.cellMar || { l: 3, r: 3, t: 0, b: 0 };
    let s = `<w:tbl><w:tblPr><w:tblW w:w="${TW(total)}" w:type="dxa"/>`;
    if (t.align === "center") s += '<w:jc w:val="center"/>';
    else if (t.indent) s += `<w:tblInd w:w="${TW(t.indent)}" w:type="dxa"/>`;
    s += '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
    s += '<w:tblLayout w:type="fixed"/>';
    s += `<w:tblCellMar><w:top w:w="${TW(m.t)}" w:type="dxa"/><w:left w:w="${TW(m.l)}" w:type="dxa"/><w:bottom w:w="${TW(m.b)}" w:type="dxa"/><w:right w:w="${TW(m.r)}" w:type="dxa"/></w:tblCellMar>`;
    s += '<w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/></w:tblPr>';
    s += `<w:tblGrid>${t.grid.map((w) => `<w:gridCol w:w="${TW(w)}"/>`).join("")}</w:tblGrid>`;
    for (const row of t.rows) {
      s += "<w:tr><w:trPr>";
      if (row.header) s += "<w:tblHeader/>";
      if (row.h) s += `<w:trHeight w:val="${TW(row.h)}" w:hRule="${row.hRule || "atLeast"}"/>`;
      s += "</w:trPr>";
      for (const c of row.cells) {
        s += "<w:tc><w:tcPr>";
        s += `<w:tcW w:w="${TW(c.w)}" w:type="dxa"/>`;
        if (c.span > 1) s += `<w:gridSpan w:val="${c.span}"/>`;
        if (c.vmerge) s += c.vmerge === "restart" ? '<w:vMerge w:val="restart"/>' : "<w:vMerge/>";
        const b = c.borders || {};
        const side = (tag, v) => (v ? this.border(tag, { ...v, space: 0 }) : `<w:${tag} w:val="nil"/>`);
        s += `<w:tcBorders>${side("top", b.top)}${side("left", b.left)}${side("bottom", b.bottom)}${side("right", b.right)}</w:tcBorders>`;
        if (hex(c.shd)) s += `<w:shd w:val="clear" w:color="auto" w:fill="${hex(c.shd)}"/>`;
        if (c.vAlign && c.vAlign !== "top") s += `<w:vAlign w:val="${c.vAlign}"/>`;
        s += "</w:tcPr>";
        const blocks = c.vmerge === "continue" ? [] : c.blocks || [];
        s += this.blocks(blocks, true) + "</w:tc>";
      }
      s += "</w:tr>";
    }
    return s + "</w:tbl>";
  }

  /** Une suite de blocs ; dans une cellule, toujours terminée par un paragraphe. */
  blocks(list, inCell = false) {
    let s = "";
    let last = null;
    for (const b of list) {
      if (b.t === "tbl") {
        if (last === "tbl") s += this.paragraph({ before: 0, line: 1, lineRule: "exact", markSize: 1 });
        s += this.table(b);
        last = "tbl";
      } else {
        s += this.paragraph(b);
        last = "p";
      }
    }
    if (inCell && last !== "p") s += this.paragraph({ before: 0, line: 1, lineRule: "exact", markSize: 1 });
    return s;
  }

  sectPr(sec, isLast, refs) {
    const W = TW(sec.pageW), H = TW(sec.pageH), m = sec.margins;
    let s = "<w:sectPr>";
    if (refs.header) s += `<w:headerReference w:type="default" r:id="${refs.header}"/>`;
    if (refs.headerFirst) s += `<w:headerReference w:type="first" r:id="${refs.headerFirst}"/>`;
    if (refs.footer) s += `<w:footerReference w:type="default" r:id="${refs.footer}"/>`;
    if (refs.footerFirst) s += `<w:footerReference w:type="first" r:id="${refs.footerFirst}"/>`;
    s += `<w:type w:val="${sec.breakType || "nextPage"}"/>`;
    s += `<w:pgSz w:w="${W}" w:h="${H}"${sec.pageW > sec.pageH ? ' w:orient="landscape"' : ""}/>`;
    s += `<w:pgMar w:top="${TW(m.top)}" w:right="${TW(m.right)}" w:bottom="${TW(m.bottom)}" w:left="${TW(m.left)}" w:header="${TW(m.header ?? 18)}" w:footer="${TW(m.footer ?? 18)}" w:gutter="0"/>`;
    if (sec.cols && sec.cols.num > 1) {
      s += `<w:cols w:num="${sec.cols.num}" w:space="${TW(sec.cols.space || 18)}"${sec.cols.widths ? ' w:equalWidth="0"' : ""}>`;
      if (sec.cols.widths) s += sec.cols.widths.map((w, i) => `<w:col w:w="${TW(w)}"${i < sec.cols.widths.length - 1 ? ` w:space="${TW(sec.cols.space || 18)}"` : ""}/>`).join("");
      s += "</w:cols>";
    } else s += '<w:cols w:space="720"/>';
    if (refs.titlePg) s += "<w:titlePg/>";
    s += "</w:sectPr>";
    return s;
  }

  part(blocks, root) {
    this.partRels = [];
    const body = this.blocks(blocks && blocks.length ? blocks : [{ inl: [] }]);
    const rels = this.partRels;
    this.partRels = null;
    return { xml: `${HEAD}<w:${root} ${NS}>${body}</w:${root}>`, rels };
  }

  build() {
    const model = this.model;
    const parts = [];
    const refs = {};
    const hf = [
      ["header", model.header, "hdr", "header"],
      ["footer", model.footer, "ftr", "footer"],
    ];
    let n = 1;
    for (const [key, blocks, root, type] of hf) {
      if (!blocks) continue;
      const { xml: x, rels } = this.part(blocks, root);
      const name = `${type}${n++}.xml`;
      parts.push({ name, xml: x, rels, type });
      refs[key] = this.rel(`http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}`, name);
      if (model.titlePg) {
        // Première page : son propre contenu, ou un paragraphe minuscule qui ne pousse pas le texte.
        const first = model[`${key}First`] || [{ before: 0, line: 1, lineRule: "exact", markSize: 1 }];
        const empty = this.part(first, root);
        const name2 = `${type}${n++}.xml`;
        parts.push({ name: name2, xml: empty.xml, rels: empty.rels, type });
        refs[`${key}First`] = this.rel(`http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}`, name2);
      }
    }
    refs.titlePg = !!model.titlePg && (refs.header || refs.footer);

    let body = "";
    model.sections.forEach((sec, i) => {
      const isLast = i === model.sections.length - 1;
      let blocks = sec.blocks.length ? sec.blocks : [{ inl: [] }];
      if (!isLast) {
        // La fin de section se place dans le dernier paragraphe de la section.
        const tail = blocks[blocks.length - 1];
        if (tail.t === "tbl") blocks = [...blocks, { before: 0, line: 1, lineRule: "exact", markSize: 1 }];
        const lastP = blocks[blocks.length - 1];
        blocks = [...blocks.slice(0, -1), { ...lastP, sectPr: this.sectPr(model.sections[i], false, refs) }];
        // sectPr d'une section : celle-ci (la section suivante commence après).
      }
      body += this.blocks(blocks);
    });
    const lastSec = model.sections[model.sections.length - 1];
    body += this.sectPr(lastSec, true, refs);
    const document = `${HEAD}<w:document ${NS}><w:body>${body}</w:body></w:document>`;
    return { document, parts };
  }
}

function relsXml(list) {
  return `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((r) => `<Relationship Id="${r.id}" Type="${r.type}" Target="${xml(r.target)}"${r.external ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
}

function stylesXml(font, size) {
  const f = xml(font);
  const heading = (n, lvl) => `<w:style w:type="paragraph" w:styleId="Titre${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:outlineLvl w:val="${lvl}"/></w:pPr></w:style>`;
  return `${HEAD}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`
    + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/><w:sz w:val="${HP(size)}"/><w:szCs w:val="${HP(size)}"/><w:lang w:val="fr-FR" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>`
    + '<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>'
    + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>'
    + '<w:style w:type="character" w:default="1" w:styleId="Policepardfaut"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableauNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + heading(1, 0) + heading(2, 1) + heading(3, 2)
    + "</w:styles>";
}

const SETTINGS = `${HEAD}<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:zoom w:percent="100"/><w:defaultTabStop w:val="720"/><w:autoHyphenation w:val="0"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><m:mathPr><m:mathFont m:val="Cambria Math"/><m:dispDef/><m:lMargin m:val="0"/><m:rMargin m:val="0"/><m:defJc m:val="left"/><m:wrapIndent m:val="1440"/><m:intLim m:val="subSup"/><m:naryLim m:val="undOvr"/></m:mathPr></w:settings>`;

function fontTableXml(fonts) {
  const fam = { roman: "roman", swiss: "swiss", modern: "modern", auto: "auto" };
  return `${HEAD}<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${[...fonts].map(([name, g]) => `<w:font w:name="${xml(name)}"><w:family w:val="${fam[g] || "auto"}"/><w:pitch w:val="${g === "modern" ? "fixed" : "variable"}"/></w:font>`).join("")}</w:fonts>`;
}

const isoDate = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");

/** Construit le fichier .docx (Uint8Array) à partir du modèle. */
export async function writeDocx(model) {
  const w = new Writer(model);
  const { document, parts } = w.build();
  const files = [];
  const ct = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Default Extension="png" ContentType="image/png"/>',
    '<Default Extension="jpeg" ContentType="image/jpeg"/>',
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>',
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>',
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>',
    '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
    ...parts.map((p) => `<Override PartName="/word/${p.name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${p.type}+xml"/>`),
  ];
  files.push({ name: "[Content_Types].xml", data: `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${ct.join("")}</Types>` });
  files.push({ name: "_rels/.rels", data: relsXml([
    { id: "rId1", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument", target: "word/document.xml" },
    { id: "rId2", type: "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", target: "docProps/core.xml" },
    { id: "rId3", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties", target: "docProps/app.xml" },
  ]) });
  files.push({ name: "word/document.xml", data: document });
  const docRels = [
    { id: "rId1", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles", target: "styles.xml" },
    { id: "rId2", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings", target: "settings.xml" },
    { id: "rId3", type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable", target: "fontTable.xml" },
    ...w.rels,
  ];
  files.push({ name: "word/_rels/document.xml.rels", data: relsXml(docRels) });
  for (const p of parts) {
    files.push({ name: `word/${p.name}`, data: p.xml });
    if (p.rels.length) files.push({ name: `word/_rels/${p.name}.rels`, data: relsXml(p.rels) });
  }
  files.push({ name: "word/styles.xml", data: stylesXml(w.defFont, w.defSize) });
  files.push({ name: "word/settings.xml", data: SETTINGS });
  files.push({ name: "word/fontTable.xml", data: fontTableXml(w.fonts) });
  for (const m of w.media) files.push({ name: `word/media/${m.name}`, data: m.data, stored: true });
  const now = isoDate();
  files.push({ name: "docProps/core.xml", data: `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(model.title || "")}</dc:title><dc:creator>${xml(model.author || "")}</dc:creator><cp:lastModifiedBy>PDF Studio</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>` });
  files.push({ name: "docProps/app.xml", data: `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>PDF Studio (Decassan Nikaise)</Application></Properties>` });
  return zip(files);
}
