/**
 * Plantillas "Biblia subrayada": página impresa con luz lateral, marcatextos y marca de agua tenue.
 * Todo se dibuja en Canvas (sin fotos ni IA): el texto siempre sale exacto y no tiene costo por imagen.
 */
type Light = "diagonal" | "window" | "blinds" | "spot";
export const HIGHLIGHT_TEMPLATES = {
  highlightGreen: { name: "Subrayado verde", description: "Biblia, luz diagonal y marcatextos", paper: "#f4d9c4", ink: "#17110d", shade: "38,22,15", marker: "#d3ea2f", tip: "#4f8a10", body: "#cbe58a", light: "diagonal" },
  highlightYellow: { name: "Subrayado amarillo", description: "Biblia con luz de ventana", paper: "#fbecd0", ink: "#1b140c", shade: "46,30,14", marker: "#ffe13a", tip: "#d99a00", body: "#ffd84d", light: "window" },
  highlightPink: { name: "Subrayado rosa", description: "Biblia con luz de persiana", paper: "#fbe3da", ink: "#21120f", shade: "52,24,26", marker: "#ffa3c4", tip: "#c92f6c", body: "#f7a6c3", light: "blinds" },
  highlightBlue: { name: "Subrayado azul", description: "Biblia de noche, luz de lámpara", paper: "#f6e8d2", ink: "#12151b", shade: "12,17,30", marker: "#8fdcf5", tip: "#1779a8", body: "#8ccfe8", light: "spot" },
} as const satisfies Record<string, { name: string; description: string; paper: string; ink: string; shade: string; marker: string; tip: string; body: string; light: Light }>;
export type HighlightKind = keyof typeof HIGHLIGHT_TEMPLATES;
export function isHighlightKind(kind: unknown): kind is HighlightKind {
  return typeof kind === "string" && Object.prototype.hasOwnProperty.call(HIGHLIGHT_TEMPLATES, kind);
}

/** El primer párrafo va subrayado; lo que sigue a una línea en blanco va como texto normal. */
export function splitHighlight(body: string): { marked: string; plain: string[] } {
  const [marked = "", ...plain] = body.replace(/\r\n?/g, "\n").trim().split(/\n[^\S\n]*\n\s*/);
  return { marked, plain };
}

const serif = '"Source Serif 4", Georgia, "Times New Roman", serif';
const TILT = -5 * Math.PI / 180;
const SLANT = .18; // Cuánto se recorre el margen hacia la derecha al bajar por la página.
const FILLER = "y en aquel tiempo la voz se oyó sobre las aguas del monte y todos los que estaban allí guardaron silencio porque la luz venía de lo alto y el camino era largo entre los olivos de la tierra".split(" ");

function layer(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo iniciar Canvas.");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}
// Desenfoque por reducción y ampliación sucesivas: Safari no siempre admite ctx.filter.
function blur(source: HTMLCanvasElement, levels: number) {
  const scale = (from: HTMLCanvasElement, w: number, h: number) => {
    const next = layer(w, h);
    next.ctx.drawImage(from, 0, 0, next.canvas.width, next.canvas.height);
    return next.canvas;
  };
  let current = source;
  for (let i = 1; i <= levels; i++) current = scale(current, source.width / 2 ** i, source.height / 2 ** i);
  for (let i = levels - 1; i >= 0; i--) current = scale(current, source.width / 2 ** i, source.height / 2 ** i);
  return current;
}
function polygon(ctx: CanvasRenderingContext2D, points: number[][]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    let line = "";
    for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) { out.push(line); line = word; } else line = next;
    }
    if (line) out.push(line);
  }
  return out;
}
async function ensureSerif() {
  if (typeof document === "undefined" || !document.fonts) return;
  try { await Promise.all([...["400", "700"].map(weight => document.fonts.load(`${weight} 48px "Source Serif 4"`)), document.fonts.load("400 48px Inter")]); } catch { /* Usa la fuente de respaldo. */ }
}

const PEN_ANGLE = -42 * Math.PI / 180;
const smooth = (from: number, to: number, x: number) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
const channels = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
// Ruido suave y repetible: da textura de fieltro y pequeñas irregularidades al plástico.
function noise(x: number, y: number) {
  const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
// Radio del marcador a lo largo de su eje (en proporción al ancho de la imagen).
function penRadius(x: number) {
  return .047 + .012 * smooth(.09, .19, x)            // boquilla cónica
    + .015 * smooth(.186, .196, x)                    // anillo
    - .005 * smooth(.219, .224, x) + .005 * smooth(.228, .234, x) // ranura
    + .028 * smooth(.236, .315, x)                    // hombro
    + .004 * smooth(.32, .9, x);                      // cuerpo
}

/** Marcatextos calculado píxel por píxel: volumen, luz, reflejos y profundidad de campo. */
function drawPen(ctx: CanvasRenderingContext2D, w: number, x: number, y: number, tip: string, body: string, paper: string) {
  const length = 1.12, half = .14;
  const pen = layer(length * w, half * 2 * w);
  const W = pen.canvas.width, H = pen.canvas.height, image = pen.ctx.createImageData(W, H), px = image.data;
  const felt = channels(tip), plastic = channels(body), bounce = channels(paper);
  const cos = Math.cos(PEN_ANGLE), sin = Math.sin(PEN_ANGLE);
  const light = [-.42, -.62, .66], halfway = [-.23, -.34, .91];
  // Mezcla sobre lo ya pintado para que los bordes salgan suavizados.
  const put = (i: number, rgb: number[], alpha: number) => {
    const under = px[i + 3] / 255 * (1 - alpha), total = alpha + under;
    for (let k = 0; k < 3; k++) px[i + k] = (rgb[k] * alpha + px[i + k] * under) / total;
    px[i + 3] = 255 * total;
  };
  for (let row = 0; row < H; row++) for (let col = 0; col < W; col++) {
    const u = col / w - .01, v = row / w - half, i = (row * W + col) * 4;
    // Los anillos se ven como arcos porque el cuerpo se inclina hacia la cámara.
    let axis = u;
    for (let k = 0; k < 3; k++) { const r = penRadius(axis); axis = u + .3 * Math.sqrt(Math.max(0, r * r - v * v)); }
    const r = penRadius(axis), edge = (r - Math.abs(v)) * w;
    if (u > 0 && u < .15 && (axis < .1 + 2 / w || edge < 1)) {
      // Punta biselada de fieltro.
      const top = u < .03 ? .012 - .044 * Math.sqrt(u / .03) : -.032 - .011 * smooth(.03, .12, u);
      const bottom = u < .018 ? .012 + .02 * Math.sqrt(u / .018) : .032 + .011 * smooth(.018, .12, u);
      const inside = Math.min(v - top, bottom - v) * w;
      if (inside > 0) {
        const t = (v - top) / (bottom - top);
        const cut = 1 - smooth(-.004, .004, u - (.03 + .02 * t)); // cara del corte
        const fibre = noise(u * 70, v * 620) * .6 + noise(u * 420, v * 420) * .4;
        const wet = Math.exp(-((u / .016) ** 2)) * .2;
        const shade = ((.98 - .6 * smooth(.25, 1, t)) * (1 - cut) + (.92 - .2 * t) * cut) * (.72 + fibre * .5) * (1 - .55 * smooth(.055, .11, u)) - wet;
        put(i, felt.map(c => Math.min(255, Math.max(0, (c * .88 + 12) * shade + 10 * cut))), Math.min(1, inside));
      }
    }
    const mouth = (axis - .1) * w;
    if (mouth > 0 && edge > 0) {
      const slope = (penRadius(axis + .002) - penRadius(axis - .002)) / .004;
      const across = v / r, up = Math.sqrt(Math.max(0, 1 - across * across)), norm = Math.hypot(1, slope * .8);
      const nx = -slope * .8 / norm, ny = across / norm, nz = up / norm;
      const sx = nx * cos - ny * sin, sy = nx * sin + ny * cos;
      const diffuse = Math.max(0, (sx * light[0] + sy * light[1] + nz * light[2] + .28) / 1.28);
      const shine = Math.max(0, sx * halfway[0] + sy * halfway[1] + nz * halfway[2]);
      const wear = noise(axis * 90, v * 60) * .6 + noise(axis * 300, v * 240) * .4;
      const gloss = (shine ** 28 * .2 + shine ** 150 * .42) * (.75 + wear * .4);
      const rim = (1 - nz) ** 3;
      // Oscurecimiento en las uniones y caída de luz hacia el fondo.
      const seam = 1 - .5 * Math.exp(-(((axis - .188) / .005) ** 2)) - .42 * Math.exp(-(((axis - .226) / .004) ** 2)) - .2 * Math.exp(-(((axis - .24) / .012) ** 2));
      const falloff = 1 - .3 * smooth(.3, .95, axis);
      const below = Math.max(0, sy) * .16;
      const shade = (.2 + .82 * diffuse) * seam * falloff * (.97 + wear * .05);
      put(i, plastic.map((c, k) => {
        const tone = c * .9 + 18; // plástico mate, un poco menos saturado que la tinta
        const value = tone * shade + bounce[k] * below * falloff + c * rim * .1;
        return Math.min(255, value + (255 - value) * gloss * falloff);
      }), Math.min(1, edge, mouth));
    }
  }
  pen.ctx.putImageData(image, 0, 0);

  // Profundidad de campo: nítido en la punta, desenfocado hacia el extremo cercano a la cámara.
  const masked = (source: HTMLCanvasElement, from: string, to: string, start: number, end: number) => {
    const part = layer(W, H);
    part.ctx.drawImage(source, 0, 0);
    const fade = part.ctx.createLinearGradient(start * w, 0, end * w, 0);
    fade.addColorStop(0, from); fade.addColorStop(1, to);
    part.ctx.globalCompositeOperation = "destination-in";
    part.ctx.fillStyle = fade;
    part.ctx.fillRect(0, 0, W, H);
    return part.canvas;
  };
  const focus = (sharp: HTMLCanvasElement, soft: HTMLCanvasElement, start: number, end: number) => {
    const out = layer(W, H);
    out.ctx.globalCompositeOperation = "lighter";
    out.ctx.drawImage(masked(sharp, "#000", "transparent", start, end), 0, 0);
    out.ctx.drawImage(masked(soft, "transparent", "#000", start, end), 0, 0);
    return out.canvas;
  };
  const result = focus(focus(pen.canvas, blur(pen.canvas, 2), .12, .3), blur(pen.canvas, 3), .3, .6);

  // Sombra: definida junto a la punta y más difusa conforme el cuerpo se separa del papel.
  const silhouette = layer(W, H);
  silhouette.ctx.drawImage(pen.canvas, 0, 0);
  silhouette.ctx.globalCompositeOperation = "source-in";
  silhouette.ctx.fillStyle = "rgb(24,13,8)";
  silhouette.ctx.fillRect(0, 0, W, H);
  for (const [dx, dy, turn, levels, alpha] of [[.004, .008, .05, 3, .42], [.016, .03, .13, 5, .5]]) {
    const shadow = layer(ctx.canvas.width, ctx.canvas.height);
    shadow.ctx.translate(x + dx * w, y + dy * w);
    shadow.ctx.rotate(PEN_ANGLE + turn);
    shadow.ctx.drawImage(silhouette.canvas, -.01 * w, -half * w);
    ctx.globalAlpha = alpha;
    ctx.drawImage(blur(shadow.canvas, levels), 0, 0);
  }
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(PEN_ANGLE);
  ctx.drawImage(result, -.01 * w, -half * w);
  ctx.restore();
}

/** Devuelve false si el texto no cabe con un tamaño legible. */
export async function drawHighlight(ctx: CanvasRenderingContext2D, w: number, h: number, kind: HighlightKind, content: { title: string; body: string }, watermark: string) {
  await ensureSerif();
  const theme = HIGHLIGHT_TEMPLATES[kind];
  const { marked, plain } = splitHighlight(content.body);
  const title = content.title.trim();
  const textW = w * .68;

  // 1. Autoajuste del texto.
  type Line = { text: string; size: number; bold: boolean; marked: boolean; v: number; width: number };
  let best: { lines: Line[]; blockH: number; size: number; orphans: number } | undefined;
  for (let size = w * .064; size >= w * .027; size -= w * .0015) {
    // Ya cabe: se admite reducir hasta 26% más si así quedan menos palabras sueltas en un renglón.
    if (best && size < best.size * .74) break;
    const lines: Line[] = [];
    let blockH = 0, orphans = 0;
    const add = (text: string, fontSize: number, bold: boolean, isMarked: boolean, leading: number) => {
      ctx.font = `${bold ? 700 : 400} ${fontSize}px ${serif}`;
      const verses = text.split("\n").map(verse => verse.trim());
      for (const line of wrap(ctx, text, textW)) {
        if (!line.includes(" ") && !verses.includes(line)) orphans++;
        lines.push({ text: line, size: fontSize, bold, marked: isMarked, v: blockH + fontSize * leading / 2, width: ctx.measureText(line).width });
        blockH += fontSize * leading;
      }
    };
    if (title) { add(title, size * 1.1, true, false, 1.2); blockH += size * .35; }
    if (marked) add(marked, size, true, true, 1.34);
    for (const paragraph of plain) { blockH += size * .5; add(paragraph, size * .84, false, false, 1.28); }
    // Una palabra más ancha que la columna también obliga a reducir.
    if (blockH <= h * .54 && lines.every(line => line.width <= textW)) {
      if (!best) best = { lines, blockH, size, orphans };
      else if (orphans < best.orphans) best = { lines, blockH, size: best.size, orphans };
    }
  }
  if (!best) return false;
  const { lines, blockH } = best;

  const top = Math.max(h * .25, Math.min(h * .58 - blockH / 2, h * .8 - blockH));
  const left = w * .1;
  const at = (u: number, v: number): [number, number] => [left + u * Math.cos(TILT) + v * SLANT, top + u * Math.sin(TILT) + v];
  const write = (target: CanvasRenderingContext2D, text: string, u: number, v: number) => {
    const [x, y] = at(u, v);
    target.save();
    target.transform(Math.cos(TILT), Math.sin(TILT), .05, 1, x, y);
    target.fillText(text, 0, 0);
    target.restore();
  };

  // 2. Papel y texto impreso desenfocado alrededor.
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, w, h);
  const near = layer(w, h), far = layer(w, h);
  for (const target of [near.ctx, far.ctx]) { target.fillStyle = theme.ink; target.textBaseline = "middle"; }
  const rowH = w * .046;
  let word = 0;
  const filler = (u: number, v: number, width: number, size: number, target: CanvasRenderingContext2D) => {
    target.font = `400 ${size}px ${serif}`;
    let text = "";
    while (true) {
      const next = `${text}${text ? " " : ""}${FILLER[word % FILLER.length]}`;
      if (text && target.measureText(next).width > width) break;
      text = next; word++;
    }
    write(target, text, u, v);
  };
  for (let v = -top - w * .2, row = 0; v < h - top + w * .3; v += rowH, row++) {
    const above = v < -w * .075, y = top + v;
    if ((above && row % 9 !== 4) || y > h * .985) filler(row % 4 === 1 ? w * .03 : 0, v, textW * (row % 5 === 3 ? .55 : .92), w * .036, v < -w * .3 ? far.ctx : near.ctx);
    if (row % 7 !== 5) {
      filler(w * .8, v, w * .3, w * .025, far.ctx);
      filler(-w * .52, v, w * .42, w * .036, far.ctx);
    }
  }
  near.ctx.globalAlpha = .5;
  near.ctx.lineWidth = w * .002;
  near.ctx.strokeStyle = theme.ink;
  for (const u of [-w * .065, w * .765]) {
    near.ctx.beginPath(); near.ctx.moveTo(...at(u, -h)); near.ctx.lineTo(...at(u, h)); near.ctx.stroke();
  }
  ctx.globalAlpha = .62; ctx.drawImage(blur(near.canvas, 3), 0, 0);
  ctx.globalAlpha = .68; ctx.drawImage(blur(far.canvas, 4), 0, 0);
  ctx.globalAlpha = 1;

  // Borde de la página: se asoma la mesa en la esquina superior derecha.
  const table = layer(w, h);
  table.ctx.fillStyle = "#2a160c";
  polygon(table.ctx, [[w * .8, -w * .1], [w * 1.2, -w * .1], [w * 1.2, h * .5], [w * 1.02, h * .36]]);
  ctx.drawImage(blur(table.canvas, 4), 0, 0);

  // 3. Luz y sombra. La zona iluminada siempre rodea el bloque de texto.
  const shade = layer(w, h), s = shade.ctx;
  s.fillStyle = `rgba(${theme.shade},.76)`;
  s.fillRect(0, 0, w, h);
  s.globalCompositeOperation = "destination-out";
  const y0 = top - w * .1, y1 = top + blockH + w * .07;
  if (theme.light === "diagonal") {
    polygon(s, [[-w * .1, y0 + w * .12], [w * 1.1, y0 - w * .24], [w * 1.1, y1 - w * .16], [w * .1, y1 + w * .1], [-w * .1, y1 - w * .06]]);
  } else if (theme.light === "window") {
    // Cruz de la ventana: las barras solo atenúan la luz para no estorbar la lectura.
    polygon(s, [[w * .02, y0 + w * .06], [w * .95, y0 - w * .1], [w * 1.04, y1 - w * .1], [w * .1, y1 + w * .06]]);
    s.globalCompositeOperation = "source-over";
    s.strokeStyle = `rgba(${theme.shade},.34)`;
    s.lineWidth = w * .03;
    const middle = (y0 + y1) / 2;
    s.beginPath();
    s.moveTo(w * .47, y0 - w * .1); s.lineTo(w * .59, y1 + w * .1);
    s.moveTo(0, middle + w * .07); s.lineTo(w, middle - w * .09);
    s.stroke();
  } else if (theme.light === "blinds") {
    polygon(s, [[-w * .1, y0 + w * .08], [w * 1.1, y0 - w * .14], [w * 1.1, y1 - w * .08], [-w * .1, y1 + w * .1]]);
    s.fillStyle = "rgba(0,0,0,.6)";
    for (let y = -w * .1; y < h + w * .4; y += w * .15) polygon(s, [[0, y], [w, y - w * .2], [w, y - w * .12], [0, y + w * .08]]);
    s.globalCompositeOperation = "source-over";
    s.fillStyle = `rgba(${theme.shade},.13)`;
    for (let y = y0; y < y1 + w * .3; y += w * .15) polygon(s, [[0, y + w * .08], [w, y - w * .12], [w, y - w * .05], [0, y + w * .15]]);
  } else {
    const cy = (y0 + y1) / 2;
    s.translate(w * .48, cy);
    s.scale(1, Math.max(.75, (y1 - y0) / w * .95));
    const glow = s.createRadialGradient(0, 0, w * .3, 0, 0, w * .72);
    glow.addColorStop(0, "rgba(0,0,0,1)");
    glow.addColorStop(1, "rgba(0,0,0,0)");
    s.fillStyle = glow;
    s.fillRect(-w, -h * 2, w * 2, h * 4);
  }
  ctx.drawImage(blur(shade.canvas, 5), 0, 0);

  // 4. Marcatextos: acompaña al renglón más largo para no tapar ninguna palabra.
  const markedLines = lines.filter(line => line.marked);
  const longest = markedLines.reduce<Line | undefined>((widest, line) => !widest || line.width > widest.width ? line : widest, undefined);
  const titleW = Math.max(0, ...lines.filter(line => !line.marked && longest && line.v < longest.v).map(line => line.width));
  const penU = longest ? Math.max(longest.width + w * .045, titleW - w * .02, w * .5) : 0;
  const ink = layer(w, h);
  ink.ctx.fillStyle = theme.marker;
  markedLines.forEach((line, i) => {
    const [x, y] = at(0, line.v);
    const half = line.size * .6, start = -w * (.024 + (i % 2) * .008), end = line === longest ? penU : line.width + w * (.022 + (i % 3) * .006);
    ink.ctx.save();
    ink.ctx.transform(Math.cos(TILT), Math.sin(TILT), .05, 1, x, y);
    ink.ctx.beginPath();
    ink.ctx.roundRect(start, -half, end - start, half * 2, half * .55);
    ink.ctx.fill();
    ink.ctx.restore();
  });
  ctx.globalCompositeOperation = "multiply";
  const stroke = blur(ink.canvas, 1);
  ctx.drawImage(stroke, 0, 0);
  // Segunda capa normal: devuelve el tono fluorescente que el papel apaga.
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = .6;
  ctx.drawImage(stroke, 0, 0);
  ctx.globalAlpha = 1;

  // 5. Texto exacto.
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const line of lines) {
    ctx.font = `${line.bold ? 700 : 400} ${line.size}px ${serif}`;
    write(ctx, line.text, 0, line.v);
  }
  if (longest) drawPen(ctx, w, ...at(penU, longest.v), theme.tip, theme.body, theme.paper);

  // 6. Marca de agua tenue y grano de papel (determinista: la misma pieza siempre sale igual).
  const mark = watermark.trim();
  if (mark) {
    const x = w / 2, y = h * .93, font = (size: number) => `400 ${size}px Inter, "Segoe UI", "Helvetica Neue", Arial, sans-serif`;
    let size = w * .021;
    ctx.font = font(size);
    const width = ctx.measureText(mark).width;
    if (width > w * .6) { size *= w * .6 / width; ctx.font = font(size); }
    // Tono según el papel que queda debajo: claro sobre sombra, oscuro sobre luz.
    const { data } = ctx.getImageData(Math.round(x - w * .06), Math.round(y - w * .015), Math.round(w * .12), Math.round(w * .03));
    let light = 0;
    for (let i = 0; i < data.length; i += 4) light += data[i] * .299 + data[i + 1] * .587 + data[i + 2] * .114;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(TILT);
    ctx.textAlign = "center";
    ctx.globalAlpha = .38;
    ctx.fillStyle = light / (data.length / 4) > 135 ? theme.ink : "#ffffff";
    ctx.fillText(mark, 0, 0);
    ctx.restore();
  }
  const grain = layer(160, 160), pixels = grain.ctx.createImageData(160, 160);
  let seed = 7;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 48271) % 2147483647;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = seed % 256;
    pixels.data[i + 3] = 13;
  }
  grain.ctx.putImageData(pixels, 0, 0);
  const pattern = ctx.createPattern(grain.canvas, "repeat");
  if (pattern) { ctx.fillStyle = pattern; ctx.fillRect(0, 0, w, h); }
  return true;
}
