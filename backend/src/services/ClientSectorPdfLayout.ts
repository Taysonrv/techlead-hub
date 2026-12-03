import { buildLandscapePdf, fillRect, text } from "./ManagementPdfService";

const width = 842;
const margin = 36;
const bodyWidth = width - margin * 2;
const tableTop = 403;
const pageBottom = 48;
const lineHeight = 11;
const rowPadding = 6;
const font = 8.8;

const navy = [0.086, 0.176, 0.278];
const ink = [0.12, 0.20, 0.29];
const muted = [0.29, 0.36, 0.43];
const blue = [0.19, 0.36, 0.66];
const teal = [0.09, 0.46, 0.43];
const light = [0.94, 0.96, 0.99];
const divider = [0.86, 0.9, 0.94];
const white = [1, 1, 1];

type Page = { title: string; subtitle: string; draw: (commands: string[]) => void; tableBottom?: number };
type PreparedRow = { cells: string[][]; height: number; index: number };
type Scope = { client: string; sector: string; audience: string; period: string; position: string };
type Cell = string | number | null;

function singleLine(value: string) {
  return value.normalize("NFC").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/\s+/g, " ").trim();
}

function estimateWidth(value: string, size: number) {
  return [...value].reduce((sum, char) => {
    if (/^[ ijlI1.,:;'!|]$/.test(char)) return sum + .35 * size;
    if (/^[mMwW@%&]$/.test(char)) return sum + 1.04 * size;
    if (/^[A-ZÀ-Ý]$/.test(char)) return sum + .77 * size;
    return sum + .64 * size;
  }, 0);
}

function wrap(value: string, available: number, size: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of singleLine(value).split(" ")) {
    const next = current ? current + " " + word : word;
    if (estimateWidth(next, size) <= available) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    if (estimateWidth(word, size) <= available) {
      current = word;
      continue;
    }
    for (const char of word) {
      if (current && estimateWidth(current + char, size) > available) {
        lines.push(current);
        current = "";
      }
      current += char;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function paragraph(commands: string[], value: string, x: number, y: number, available: number, size: number, bold = false, color = ink) {
  const lines = wrap(value, available, size);
  lines.forEach((line, index) => text(commands, line, x, y - index * (size + 3), size, bold, color));
  return y - lines.length * (size + 3);
}

function chrome(commands: string[], scope: Scope, page: Page, index: number, total: number) {
  fillRect(commands, 0, 526, width, 69, navy);
  fillRect(commands, margin, 526, 56, 2.5, teal);
  text(commands, "Diagnóstico executivo por setor", margin, 557, 20, true, white);
  text(commands, scope.audience, margin, 538, 10, false, white);
  const context = scope.client + " | " + scope.sector;
  const contextSize = wrap(context, bodyWidth, 10).length > 2 ? 8 : 10;
  paragraph(commands, context, margin, 509, bodyWidth, contextSize, true);
  text(commands, scope.period, margin, 481, 9, false, muted);
  text(commands, scope.position, margin, 468, 9, false, muted);
  text(commands, page.title, margin, 439, 16, true, navy);
  if (page.subtitle) paragraph(commands, page.subtitle, margin, 422, bodyWidth, 9, false, muted);
  fillRect(commands, margin, 33, bodyWidth, .65, divider);
  text(commands, "TechLead Hub | Suporte SIMER", margin, 19, 8, false, muted);
  text(commands, `Página ${index} de ${total}`, width - 122, 19, 8, false, muted);
}

export class ClientSectorPdfLayout {
  private readonly pages: Page[] = [];

  constructor(private readonly scope: Scope) {}

  overview(metrics: Array<{ label: string; value: string }>, highlights: Array<{ label: string; value: string }>) {
    this.pages.push({
      title: "Síntese executiva",
      subtitle: "Volume no período, situação atual e prioridade para a reunião",
      draw: commands => {
        const gutter = 11;
        const cardWidth = (bodyWidth - gutter * 2) / 3;
        metrics.forEach((metric, index) => {
          const x = margin + index % 3 * (cardWidth + gutter);
          const y = 351 - Math.floor(index / 3) * 61;
          fillRect(commands, x, y, cardWidth, 51, light);
          fillRect(commands, x, y, 2.5, 51, index === 2 ? teal : blue);
          text(commands, metric.value, x + 13, y + 23, 20, true, navy);
          text(commands, metric.label, x + 13, y + 8, 9.5, false, muted);
        });
        let y = 259;
        for (const highlight of highlights) {
          text(commands, highlight.label, margin, y, 10, true, navy);
          y = paragraph(commands, highlight.value, margin, y - 13, bodyWidth - 12, 9.5) - 8;
        }
      },
    });
  }

  monthly(points: Array<{ label: string; openings: number; deliveries: number }>, note: string) {
    if (!points.length) return;
    this.pages.push({
      title: "Evolução de aberturas e entregas",
      subtitle: "Até 12 meses finais do recorte observado. A série mensal completa consta no anexo.",
      draw: commands => {
        const max = Math.max(1, ...points.flatMap(point => [point.openings, point.deliveries]));
        const interval = Math.max(1, Math.ceil(max / 4));
        const scale = interval * 4;
        const left = margin + 52;
        const bottom = 157;
        const chartWidth = bodyWidth - 68;
        const chartHeight = 205;
        const slot = chartWidth / points.length;
        const barWidth = Math.min(26, slot * .24);
        const scaleY = (value: number) => value / scale * chartHeight;
        [0, 1, 2, 3, 4].forEach(index => {
          const y = bottom + scaleY(interval * index);
          fillRect(commands, left, y, chartWidth, .55, divider);
          text(commands, (interval * index).toLocaleString("pt-BR"), margin, y - 3.5, 8, false, muted);
        });
        points.forEach((point, index) => {
          const center = left + (index + .5) * slot;
          fillRect(commands, center - barWidth - 1.5, bottom, barWidth, scaleY(point.openings), blue);
          fillRect(commands, center + 1.5, bottom, barWidth, scaleY(point.deliveries), teal);
          text(commands, point.label, center - estimateWidth(point.label, 8) / 2, bottom - 16, 8, false, ink);
        });
        fillRect(commands, left, 383, 9, 9, blue);
        text(commands, "Aberturas no Movidesk", left + 14, 384, 9, false, ink);
        fillRect(commands, left + 171, 383, 9, 9, teal);
        text(commands, "Correções e evoluções com versão de entrega", left + 185, 384, 9, false, ink);
        paragraph(commands, note, margin, 102, bodyWidth, 10, false, muted);
      },
    });
  }

  table(title: string, subtitle: string, headings: string[], widths: number[], rows: Cell[][], compact = false) {
    const headingLines = headings.map((heading, index) => wrap(heading, widths[index]! - 12, font));
    const headingHeight = Math.max(...headingLines.map(lines => lines.length)) * lineHeight + rowPadding;
    const room = tableTop - headingHeight - pageBottom;
    const freshPageLines = Math.floor((room - rowPadding) / lineHeight);
    const parts: PreparedRow[][] = [[]];
    let used = 0;
    function nextPage() {
      parts.push([]);
      used = 0;
    }

    rows.forEach((row, index) => {
      const cells = widths.map((column, i) => wrap(String(row[i] ?? ""), column - 12, font));
      const depth = Math.max(...cells.map(lines => lines.length));
      for (let start = 0; start < depth;) {
        let available = Math.floor((room - used - rowPadding) / lineHeight);
        if (available < 1 || (depth - start <= freshPageLines && depth - start > available)) {
          nextPage();
          available = freshPageLines;
        }
        const end = Math.min(depth, start + available);
        const height = (end - start) * lineHeight + rowPadding;
        parts.at(-1)!.push({ cells: cells.map(lines => lines.slice(start, end)), height, index });
        used += height;
        start = end;
      }
    });

    const paint = (commands: string[], part: PreparedRow[], top: number) => {
      let y = top;
      if (!part.length) {
        text(commands, "Sem registros neste recorte.", margin, y - 10, 10, false, muted);
        return;
      }
      fillRect(commands, margin, y - headingHeight, bodyWidth, headingHeight, navy);
      this.drawCells(commands, headingLines, widths, y, white, true);
      y -= headingHeight;
      for (const row of part) {
        if (row.index % 2 === 0) fillRect(commands, margin, y - row.height, bodyWidth, row.height, light);
        this.drawCells(commands, row.cells, widths, y, ink, false);
        y -= row.height;
      }
    };
    const heightOf = (part: PreparedRow[]) => part.length ? headingHeight + part.reduce((height, row) => height + row.height, 0) : 20;
    const previous = this.pages.at(-1);
    if (compact && parts.length === 1 && previous?.tableBottom !== undefined) {
      const titleY = previous.tableBottom - 20;
      const top = titleY - 14 - wrap(subtitle, bodyWidth, 9).length * 12;
      const bottom = top - heightOf(parts[0]!);
      if (bottom >= pageBottom) {
        const drawPrevious = previous.draw;
        previous.draw = commands => {
          drawPrevious(commands);
          text(commands, title, margin, titleY, 12, true, navy);
          paragraph(commands, subtitle, margin, titleY - 14, bodyWidth, 9, false, muted);
          paint(commands, parts[0]!, top);
        };
        previous.tableBottom = bottom;
        return;
      }
    }
    parts.forEach((part, index) => {
      this.pages.push({
        title,
        subtitle: parts.length > 1 ? `${subtitle} | Parte ${index + 1} de ${parts.length}` : subtitle,
        tableBottom: tableTop - heightOf(part),
        draw: commands => paint(commands, part, tableTop),
      });
    });
  }

  finish() {
    return buildLandscapePdf(this.pages.map((page, index) => {
      const commands: string[] = [];
      chrome(commands, this.scope, page, index + 1, this.pages.length);
      page.draw(commands);
      return commands.join("\n");
    }));
  }

  private drawCells(commands: string[], cells: string[][], widths: number[], y: number, color: number[], heading: boolean) {
    let x = margin;
    cells.forEach((lines, index) => {
      for (const [row, line] of lines.entries()) text(commands, line, x + 6, y - 10 - row * lineHeight, font, heading || index === 0, color);
      x += widths[index]!;
    });
  }
}
