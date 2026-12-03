import { buildLandscapePdf, fillRect, measurePdfText, text } from "./ReportPdfCanvas";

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
const chartColors = [blue, teal, [0.72, 0.38, 0.14], [0.42, 0.33, 0.67]];
const light = [0.94, 0.96, 0.99];
const divider = [0.86, 0.9, 0.94];
const white = [1, 1, 1];

type Page = { title: string; subtitle: string; draw: (commands: string[]) => void; tableBottom?: number };
type PreparedRow = { cells: string[][]; height: number; index: number };
type Scope = { title?: string; client: string; sector: string; audience: string; period: string; position: string };
type Cell = string | number | null;

function singleLine(value: string) {
  return value.normalize("NFC").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/\s+/g, " ").trim();
}

function wrap(value: string, available: number, size: number) {
  const lines: string[] = [];
  let current = "";
  for (const word of singleLine(value).split(" ")) {
    const next = current ? current + " " + word : word;
    if (measurePdfText(next, size) <= available) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = "";
    if (measurePdfText(word, size) <= available) {
      current = word;
      continue;
    }
    for (const char of word) {
      if (current && measurePdfText(current + char, size) > available) {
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

function centered(commands: string[], value: string, y: number, size: number, bold: boolean, color: number[]) {
  const fitted = wrap(value, bodyWidth, size)[0]!;
  text(commands, fitted, (width - measurePdfText(fitted, size, bold)) / 2, y, size, bold, color);
}

function chrome(commands: string[], scope: Scope, page: Page, index: number, total: number) {
  fillRect(commands, 0, 526, width, 69, navy);
  fillRect(commands, width / 2 - 24, 526, 48, 2.5, teal);
  centered(commands, scope.title ?? "Diagnóstico executivo por setor", 557, 20, true, white);
  centered(commands, scope.audience, 538, 10, false, white);
  const context = [scope.client, scope.sector].filter(Boolean).join(" | ");
  wrap(context, bodyWidth, 10).slice(0, 2).forEach((line, index) => text(commands, line, margin, 509 - index * 12, 10, true, navy));
  text(commands, scope.period, margin, 481, 9, false, muted);
  wrap(scope.position, bodyWidth, 8.5).slice(0, 2).forEach((line, index) => text(commands, line, margin, 468 - index * 10, 8.5, false, muted));
  centered(commands, page.title, 439, 16, true, navy);
  if (page.subtitle) {
    wrap(page.subtitle, bodyWidth, 9).slice(0, 2).forEach((line, index) =>
      text(commands, line, margin, 422 - index * 11, 9, false, muted));
  }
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
        const columns = metrics.length <= 5 ? Math.max(1, metrics.length) : 3;
        const cardWidth = (bodyWidth - gutter * (columns - 1)) / columns;
        metrics.forEach((metric, index) => {
          const x = margin + index % columns * (cardWidth + gutter);
          const y = 351 - Math.floor(index / columns) * 61;
          fillRect(commands, x, y, cardWidth, 51, light);
          fillRect(commands, x, y, 2.5, 51, index === 2 ? teal : blue);
          text(commands, metric.value, x + 13, y + 23, 20, true, navy);
          paragraph(commands, metric.label, x + 13, y + 14, cardWidth - 26, 9.2, false, muted);
        });
        let y = 319 - (Math.ceil(metrics.length / columns) - 1) * 61;
        for (const highlight of highlights) {
          text(commands, highlight.label, margin, y, 10, true, navy);
          y = paragraph(commands, highlight.value, margin, y - 13, bodyWidth - 12, 9.5) - 8;
        }
      },
    });
  }

  monthly(points: Array<{ label: string; openings: number; deliveries: number }>, note: string) {
    this.trend("Evolução de aberturas e entregas", ["Aberturas no Movidesk", "Correções e evoluções com versão"],
      points.map(point => ({ label: point.label, values: [point.openings, point.deliveries] })), note);
  }

  trend(title: string, series: string[], points: Array<{ label: string; values: number[] }>, note: string) {
    if (!points.length) return;
    const recent = points.slice(-12);
    this.pages.push({
      title,
      subtitle: points.length > 12 ? "Últimos 12 meses. O histórico completo está na tabela mensal." : "",
      draw: commands => {
        const max = Math.max(1, ...recent.flatMap(point => point.values));
        const interval = Math.max(1, Math.ceil(max / 4));
        const scale = interval * 4;
        const left = margin + 43;
        const bottom = 144;
        const chartWidth = bodyWidth - 56;
        const chartHeight = 218;
        const slot = chartWidth / recent.length;
        const barWidth = Math.min(27, slot * .72 / series.length);
        const scaleY = (value: number) => value / scale * chartHeight;
        [0, 1, 2, 3, 4].forEach(index => {
          const y = bottom + scaleY(interval * index);
          fillRect(commands, left, y, chartWidth, .55, divider);
          text(commands, (interval * index).toLocaleString("pt-BR"), margin, y - 3.5, 8, false, muted);
        });
        recent.forEach((point, index) => {
          const center = left + (index + .5) * slot;
          point.values.forEach((value, seriesIndex) => {
            if (value > 0) fillRect(commands, center - (series.length * barWidth) / 2 + seriesIndex * barWidth,
              bottom, Math.max(1, barWidth - 1.4), scaleY(value), chartColors[seriesIndex % chartColors.length]!);
          });
          text(commands, point.label, center - measurePdfText(point.label, 8) / 2, bottom - 16, 8, false, ink);
        });
        let marker = left;
        let legendY = 389;
        series.forEach((label, index) => {
          const legend = wrap(label, 330, 9)[0]!;
          const legendWidth = measurePdfText(legend, 9) + 33;
          if (marker + legendWidth > width - margin && marker !== left) {
            marker = left;
            legendY += 16;
          }
          fillRect(commands, marker, legendY, 8, 8, chartColors[index % chartColors.length]!);
          text(commands, legend, marker + 13, legendY + 1, 9, false, ink);
          marker += legendWidth;
        });
        paragraph(commands, note, margin, 99, bodyWidth, 10, false, muted);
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
