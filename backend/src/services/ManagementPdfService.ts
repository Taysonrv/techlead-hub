import { scopedTicketWhere, scopedAzureWhere } from "../domain/OperationalScope";
import {
  Prisma,
} from "@prisma/client";

import {
  prisma,
} from "../database/prisma";

import {
  azureOperationalScope,
  ticketOperationalScope,
} from "../domain/OperationalScope";

import type {
  ReportFilters,
  ReportScope,
} from "./ExecutiveReportService";

import {
  buildManagementInsights,
} from "./ManagementInsightService";

type PdfOptions = {
  from: Date;
  to: Date;
  userId: number;
  scope: ReportScope;
  filters?: ReportFilters;
};

type Datum = {
  label: string;
  value: number;
};

export type ManagementPdfSection = {
  title: string;
  subtitle: string;
  data: Datum[];
  notes?: string[];
  detail?: { headings: string[]; widths: number[]; rows: string[][] };
};
type Section = ManagementPdfSection;

const COLORS = [
  [0.094, 0.78, 0.478],
  [0, 0.47, 0.83],
  [1, 0.67, 0],
  [0.86, 0.21, 0.27],
  [0.44, 0.26, 0.76],
  [0.13, 0.79, 0.59],
  [0.99, 0.49, 0.08],
  [0.42, 0.46, 0.49],
] as const;

export class ManagementPdfService {
  public async generate(
    options:
      PdfOptions,
  ) {
    const ticketWhere:
      Prisma.TicketWhereInput = {
      AND: [
        ticketOperationalScope(),
        {
          createdDate: {
            gte:
              options.from,
            lte:
              options.to,
          },
        },
        ...this.ticketFilters(options.filters),
      ],
    };

    const azureWhere:
      Prisma.AzureWorkItemWhereInput = {
      AND: [
        azureOperationalScope(),
        { workItemType: { equals: "Correção Clientes", mode: "insensitive" } },
        {
          OR: [
            {
              azureCreatedAt: {
                gte:
                  options.from,
                lte:
                  options.to,
              },
            },
            {
              azureCreatedAt:
                null,
              syncedAt: {
                gte:
                  options.from,
                lte:
                  options.to,
              },
            },
          ],
        },
        ...this.azureFilters(options.filters),
      ],
    };

    const [
      user,
      ticketTotal,
      ticketOpen,
      ticketResolved,
      ticketClosed,
      slaTickets,
      analysts,
      clients,
      categories,
      corrections,
      evolutions,
      supports,
      prioritized,
      blocked,
      states,
      versions,
      ticketTimeline,
    ] =
      await Promise.all([
        prisma.user.findUnique({
          where: {
            id:
              options.userId,
          },
          select: {
            name:
              true,
            username:
              true,
          },
        }),
        prisma.ticket.count({
          where:
            scopedTicketWhere(ticketWhere),
        }),
        prisma.ticket.count({
          where: scopedTicketWhere({
            ...ticketWhere,
            resolvedDate:
              null,
            closedDate:
              null,
          }),
        }),
        prisma.ticket.count({
          where: scopedTicketWhere({
            ...ticketWhere,
            resolvedDate: {
              not:
                null,
            },
            closedDate:
              null,
          }),
        }),
        prisma.ticket.count({
          where: scopedTicketWhere({
            ...ticketWhere,
            closedDate: {
              not:
                null,
            },
          }),
        }),
        prisma.ticket.findMany({
          where:
            scopedTicketWhere(ticketWhere),
          select: {
            solutionSlaIndicator: true,
            dueDate: true,
            resolvedDate: true,
            closedDate: true,
          },
        }),
        prisma.ticket.groupBy({
          by: [
            "owner",
          ],
          where: scopedTicketWhere({
            ...ticketWhere,
            owner: {
              not:
                null,
            },
          }),
          _count: {
            _all:
              true,
          },
          orderBy: {
            _count: {
              owner:
                "desc",
            },
          },
          take:
            15,
        }),
        prisma.ticket.groupBy({
          by: [
            "client",
          ],
          where: scopedTicketWhere({
            ...ticketWhere,
            client: {
              not:
                null,
            },
          }),
          _count: {
            _all:
              true,
          },
          orderBy: {
            _count: {
              client:
                "desc",
            },
          },
          take:
            15,
        }),
        prisma.ticket.groupBy({
          by: [
            "category",
          ],
          where: scopedTicketWhere({
            ...ticketWhere,
            category: {
              not:
                null,
            },
          }),
          _count: {
            _all:
              true,
          },
          orderBy: {
            _count: {
              category:
                "desc",
            },
          },
          take:
            15,
        }),
        this.countAzureType(
          azureWhere,
          "Correção Clientes",
        ),
        this.countAzureType(
          azureWhere,
          "Evolução",
        ),
        this.countAzureType(
          azureWhere,
          "APOIO",
        ),
        prisma.azureWorkItem.count({
          where: scopedAzureWhere({
            ...azureWhere,
            prioritized:
              true,
          }),
        }),
        prisma.azureWorkItem.count({
          where: scopedAzureWhere({
            ...azureWhere,
            blockedProcess:
              true,
          }),
        }),
        prisma.azureWorkItem.groupBy({
          by: [
            "state",
          ],
          where:
            scopedAzureWhere(azureWhere),
          _count: {
            _all:
              true,
          },
          orderBy: {
            _count: {
              state:
                "desc",
            },
          },
          take:
            15,
        }),
        prisma.azureWorkItem.groupBy({
          by: [
            "deliveredVersion",
          ],
          where: scopedAzureWhere({
            ...azureWhere,
            deliveredVersion: {
              not:
                null,
            },
          }),
          _count: {
            _all:
              true,
          },
          orderBy: {
            _count: {
              deliveredVersion:
                "desc",
            },
          },
          take:
            15,
        }),
        prisma.ticket.findMany({
          where: scopedTicketWhere(ticketWhere),
          select: { createdDate: true, resolvedDate: true, closedDate: true },
          orderBy: { createdDate: "asc" },
        }),
      ]);

    const slaResults = slaTickets.map((ticket) => classifySolutionSla(
      ticket.solutionSlaIndicator,
      ticket.resolvedDate ?? ticket.closedDate,
      ticket.dueDate,
    ));
    const slaMeasured = slaResults.filter((result) => result !== null).length;
    const slaMet = slaResults.filter((result) => result === true).length;
    const situationByMonth = new Map<string, { open: number; resolved: number; closed: number }>();
    for (const ticket of ticketTimeline) {
      const month = ticket.createdDate.toISOString().slice(0, 7);
      const current = situationByMonth.get(month) ?? { open: 0, resolved: 0, closed: 0 };
      if (ticket.closedDate) current.closed += 1;
      else if (ticket.resolvedDate) current.resolved += 1;
      else current.open += 1;
      situationByMonth.set(month, current);
    }
    const situationNotes = [...situationByMonth.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([month, values]) => `${month.split("-").reverse().join("/")}: ${values.open} em aberto, ${values.resolved} resolvidos e ${values.closed} fechados.`);

    const managementInsights = buildManagementInsights({
      ticketsTotal: ticketTotal,
      ticketsOpen: ticketOpen,
      ticketsResolved: ticketResolved,
      ticketsClosed: ticketClosed,
      slaMeasured,
      slaMet,
      corrections,
      evolutions,
      supports,
      prioritized,
      blocked,
      topCategory: categories[0] ? {
        label: categories[0].category ?? "Não informado",
        total: categories[0]._count._all,
      } : null,
      topAnalyst: analysts[0] ? {
        label: analysts[0].owner ?? "Não informado",
        total: analysts[0]._count._all,
      } : null,
      topVersion: versions[0] ? {
        label: versions[0].deliveredVersion ?? "Não informada",
        total: versions[0]._count._all,
      } : null,
    });

    const all:
      Record<
        string,
        Section
      > = {
      insights: {
        title: "Leitura executiva",
        subtitle: "Achados e recomendações produzidos a partir do recorte selecionado",
        data: [],
        notes: managementInsights.flatMap((item) => [
          `${item.priority} | ${item.topic}: ${item.finding}`,
          `Recomendação: ${item.recommendation}`,
        ]),
      },
      clientHealth: {
        title: options.filters?.client ? `Saúde do cliente · ${options.filters.client}` : "Saúde da carteira de clientes",
        subtitle: "Resumo executivo de atendimento, SLA e desenvolvimento",
        data: [
          { label: "Atendimentos", value: ticketTotal },
          { label: "Pendências", value: ticketOpen },
          { label: "SLA no prazo", value: slaMet },
          { label: "Correções", value: corrections },
          { label: "Priorizados", value: prioritized },
          { label: "Bloqueados", value: blocked },
        ],
        notes: [
          `Taxa de resolução: ${ticketTotal > 0 ? (((ticketResolved + ticketClosed) / ticketTotal) * 100).toFixed(1) : "0.0"}%.`,
          `SLA de solução: ${slaMeasured > 0 ? ((slaMet / slaMeasured) * 100).toFixed(1) : "0.0"}% (${slaMet} de ${slaMeasured} medidos).`,
          ...managementInsights.slice(0, 3).map((item) => `${item.topic}: ${item.finding}`),
        ],
      },
      tickets: {
        title:
          "Atendimentos",
        subtitle:
          "Situação dos tickets Movidesk",
        data: [
          {
            label:
              "Em aberto",
            value:
              ticketOpen,
          },
          {
            label:
              "Resolvidos",
            value:
              ticketResolved,
          },
          {
            label:
              "Fechados",
            value:
              ticketClosed,
          },
        ],
      },
      sla: {
        title:
          "SLA de solução",
        subtitle:
          `Total de ${ticketTotal} tickets no período`,
        data: [
          {
            label:
              "Dentro do prazo",
            value:
              slaMet,
          },
          {
            label:
              "Fora do prazo",
            value:
              Math.max(
                0,
                slaMeasured -
                  slaMet,
              ),
          },
        ],
      },
      analysts: {
        title:
          "Analistas e produtividade",
        subtitle:
          "Volume de tickets por responsável",
        data:
          analysts.map(
            (
              item,
            ) => ({
              label:
                item.owner ??
                "Não informado",
              value:
                item._count
                  ._all,
            }),
          ),
      },
      clients: {
        title:
          "Clientes",
        subtitle:
          "Volume de atendimentos por cliente",
        data:
          clients.map(
            (
              item,
            ) => ({
              label:
                item.client ??
                "Não informado",
              value:
                item._count
                  ._all,
            }),
          ),
      },
      categories: {
        title:
          "Categorias",
        subtitle:
          "Distribuição dos atendimentos",
        data:
          categories.map(
            (
              item,
            ) => ({
              label:
                item.category ??
                "Não informada",
              value:
                item._count
                  ._all,
            }),
          ),
      },
      development: {
        title:
          "Correções",
        subtitle:
          "Correções de suporte e sustentação; evoluções e apoios não compõem este relatório",
        data: [
          {
            label:
              "Correções",
            value:
              corrections,
          },
          {
            label:
              "Priorizados",
            value:
              prioritized,
          },
          {
            label:
              "Processo bloqueado",
            value:
              blocked,
          },
        ],
      },
      situationEvolution: {
        title: "Evolução mensal dos atendimentos",
        subtitle: "Situação atual dos tickets agrupada pelo mês de abertura",
        data: [],
        notes: situationNotes.length ? situationNotes : ["Sem atendimentos no período selecionado."],
      },
      states: {
        title:
          "Estados Azure",
        subtitle:
          "Distribuição dos Work Items por estado",
        data:
          states.map(
            (
              item,
            ) => ({
              label:
                item.state,
              value:
                item._count
                  ._all,
            }),
          ),
      },
      versions: {
        title:
          "Versões",
        subtitle:
          "Work Items por versão entregue",
        data:
          versions.map(
            (
              item,
            ) => ({
              label:
                item.deliveredVersion ??
                "Não informada",
              value:
                item._count
                  ._all,
            }),
          ),
      },
    };

    const selection:
      Record<
        ReportScope,
        string[]
      > = {
      executive: [
        "clientHealth",
        "situationEvolution",
        "categories",
        "analysts",
        "development",
        "states",
        "versions",
      ],
      analysts: [
        "situationEvolution",
        "insights",
        "analysts",
        "tickets",
      ],
      sla: [
        "situationEvolution",
        "insights",
        "sla",
        "tickets",
        "categories",
      ],
      clients: [
        "situationEvolution",
        "clientHealth",
        "insights",
        "clients",
        "categories",
        "tickets",
      ],
      development: [
        "situationEvolution",
        "insights",
        "development",
        "states",
        "versions",
      ],
      versions: [
        "situationEvolution",
        "insights",
        "versions",
        "states",
        "development",
      ],
      "operational-causes": [
        "situationEvolution",
        "insights",
        "categories",
        "clients",
        "tickets",
      ],
      "operational-errors": [
        "situationEvolution",
        "insights",
        "categories",
        "tickets",
      ],
    };

    const sections =
      selection[
        options.scope
      ].map(
        (
          key,
        ) =>
          all[key]!,
      );

    return buildPdf({
      title:
        reportTitle(
          options.scope,
        ),
      period:
        `${dateLabel(options.from)} a ${dateLabel(options.to)}`,
      generatedBy:
        user?.name ??
        user?.username ??
        "Usuário",
      filters: reportFiltersLabel(options.filters),
      sections,
    });
  }

  private countAzureType(
    baseWhere:
      Prisma.AzureWorkItemWhereInput,
    type:
      string,
  ) {
    return prisma.azureWorkItem.count({
      where: scopedAzureWhere({
        AND: [
          baseWhere,
          {
            workItemType: {
              equals:
                type,
              mode:
                "insensitive",
            },
          },
        ],
      }),
    });
  }

  private ticketFilters(filters?: ReportFilters): Prisma.TicketWhereInput[] {
    if (!filters) return [];
    return [
      ...(filters.client ? [{ client: { equals: filters.client, mode: "insensitive" as const } }] : []),
      ...(filters.analyst ? [{ owner: { equals: filters.analyst, mode: "insensitive" as const } }] : []),
      ...(filters.category ? [{ category: { equals: filters.category, mode: "insensitive" as const } }] : []),
      ...(filters.ticketStatus ? [{ status: { equals: filters.ticketStatus, mode: "insensitive" as const } }] : []),
    ];
  }

  private azureFilters(filters?: ReportFilters): Prisma.AzureWorkItemWhereInput[] {
    if (!filters) return [];
    return [
      ...(filters.client ? [{
        OR: clientAliases(filters.client).flatMap((client) => [
          { client: { contains: client, mode: "insensitive" as const } },
          { participantClients: { contains: client, mode: "insensitive" as const } },
        ]),
      }] : []),
      ...(filters.analyst ? [{ OR: [{ assignedToName: { equals: filters.analyst, mode: "insensitive" as const } }, { createdByName: { equals: filters.analyst, mode: "insensitive" as const } }] }] : []),
      ...(filters.workItemType ? [{ workItemType: { equals: filters.workItemType, mode: "insensitive" as const } }] : []),
      ...(filters.azureState ? [{ state: { equals: filters.azureState, mode: "insensitive" as const } }] : []),
      ...(filters.version ? [{ deliveredVersion: { equals: filters.version, mode: "insensitive" as const } }] : []),
    ];
  }
}

function reportFiltersLabel(filters?: ReportFilters) {
  const labels = [
    filters?.client ? `Cliente: ${filters.client}` : null,
    filters?.analyst ? `Analista: ${filters.analyst}` : null,
    filters?.category ? `Categoria: ${filters.category}` : null,
    filters?.ticketStatus ? `Status ticket: ${filters.ticketStatus}` : null,
    filters?.workItemType ? `Tipo Azure: ${filters.workItemType}` : null,
    filters?.azureState ? `Estado Azure: ${filters.azureState}` : null,
    filters?.version ? `Versão: ${filters.version}` : null,
  ].filter((value): value is string => Boolean(value));
  return labels.length ? labels.join(" | ") : "Todos os registros do escopo operacional";
}

function reportTitle(
  scope:
    ReportScope,
) {
  const titles:
    Record<
      ReportScope,
      string
    > = {
    executive:
      "Relatório Executivo",
    analysts:
      "Analistas e Produtividade",
    sla:
      "SLA e Atendimento",
    clients:
      "Análise de Clientes",
    development:
      "Correções de Suporte",
    versions:
      "Análise por Versões",
    "operational-causes":
      "Causas e Soluções de Contorno",
    "operational-errors":
      "Erro Operacional por Área",
  };

  return titles[
    scope
  ];
}

export function buildPdf(input: {
  title: string;
  period: string;
  generatedBy: string;
  filters: string;
  sections: Section[];
}) {
  const objects:
    string[] = [];

  const add = (
    value:
      string
  ) => {
    objects.push(
      value
    );
    return objects.length;
  };

  const font =
    add(
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
    );
  const bold =
    add(
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
    );

  const pageIds:
    number[] = [];

  input.sections.forEach(
    (
      section,
      index,
    ) => {
      const commands =
        pageContent(
          input,
          section,
          index + 1,
          input.sections
            .length,
        );
      const stream =
        add(
          `<< /Length ${Buffer.byteLength(commands, "latin1")} >>\nstream\n${commands}\nendstream`
        );
      const page =
        add(
          `<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 842 595] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${stream} 0 R >>`
        );

      pageIds.push(
        page
      );
    },
  );

  const pages =
    add(
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`
    );

  pageIds.forEach(
    (
      id,
    ) => {
      objects[id - 1] =
        objects[id - 1]!
          .replace(
            "PAGES_REF",
            `${pages} 0 R`,
          );
    },
  );

  const catalog =
    add(
      `<< /Type /Catalog /Pages ${pages} 0 R >>`
    );

  const chunks:
    Buffer[] = [
      Buffer.from(
        "%PDF-1.4\n%âãÏÓ\n",
        "latin1",
      ),
    ];
  const offsets:
    number[] = [
      0,
    ];

  objects.forEach(
    (
      object,
      index,
    ) => {
      offsets.push(
        chunks.reduce(
          (
            total,
            chunk,
          ) =>
            total +
            chunk.length,
          0,
        ),
      );
      chunks.push(
        Buffer.from(
          `${index + 1} 0 obj\n${object}\nendobj\n`,
          "latin1",
        ),
      );
    },
  );

  const xrefOffset =
    chunks.reduce(
      (
        total,
        chunk,
      ) =>
        total +
        chunk.length,
      0,
    );

  let xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;

  for (
    let index =
      1;
    index <
      offsets.length;
    index += 1
  ) {
    xref +=
      `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }

  xref +=
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  chunks.push(
    Buffer.from(
      xref,
      "latin1",
    ),
  );

  return Buffer.concat(
    chunks
  );
}

function pageContent(
  report: {
    title: string;
    period: string;
    generatedBy: string;
    filters: string;
  },
  section:
    Section,
  page:
    number,
  pageCount:
    number,
) {
  const commands:
    string[] = [];

  fillRect(
    commands,
    0,
    550,
    842,
    45,
    [
      0.094,
      0.78,
      0.478,
    ],
  );

  centeredText(
    commands,
    report.title,
    421,
    568,
    19,
    true,
    [
      0.03,
      0.1,
      0.07,
    ],
  );
  text(
    commands,
    `Período: ${report.period}   |   Gerado por: ${report.generatedBy}`,
    34,
    535,
    9,
    false,
    [
      0.32,
      0.36,
      0.4,
    ],
  );
  text(
    commands,
    `Filtros: ${report.filters}`,
    34,
    520,
    8,
    false,
    [0.32, 0.36, 0.4],
  );
  centeredText(
    commands,
    section.title,
    421,
    500,
    18,
    true,
  );
  centeredText(
    commands,
    section.subtitle,
    421,
    480,
    10,
    false,
    [
      0.35,
      0.39,
      0.44,
    ],
  );

  const data =
    section.data
      .filter(
        (
          item,
        ) =>
          Number.isFinite(
            item.value,
          ),
      )
      .slice(
        0,
        12,
      );

  if (section.detail) {
    drawDetailTable(commands, section.detail);
    text(commands, `TechLead Hub | Página ${page} de ${pageCount}`, 34, 22, 8, false, [0.45, 0.48, 0.52]);
    return commands.join("\n");
  }

  if (section.notes?.length) {
    let noteY = 440;
    section.notes.slice(0, 12).forEach((line, index) => {
      const recommendation = line.startsWith("Recomendação:");
      if (!recommendation) {
        fillRect(commands, 34, noteY - 7, 7, 7, COLORS[Math.floor(index / 2) % COLORS.length]!);
      }
      text(
        commands,
        truncate(line, recommendation ? 125 : 112),
        recommendation ? 48 : 50,
        noteY,
        recommendation ? 8 : 9,
        !recommendation,
        recommendation ? [0.28, 0.32, 0.36] : [0.08, 0.16, 0.12],
      );
      noteY -= recommendation ? 34 : 19;
    });

    text(
      commands,
      `TechLead Hub | Página ${page} de ${pageCount}`,
      34,
      22,
      8,
      false,
      [0.45, 0.48, 0.52],
    );
    return commands.join("\n");
  }

  text(commands, sectionDefinition(section.title), 34, 448, 9, false, [0.28, 0.32, 0.36]);
  drawTable(
    commands,
    data,
    section.title,
    34,
    155,
    770,
  );

  text(
    commands,
    `TechLead Hub | Página ${page} de ${pageCount}`,
    34,
    22,
    8,
    false,
    [
      0.45,
      0.48,
      0.52,
    ],
  );

  return commands.join(
    "\n"
  );
}

function drawDetailTable(commands: string[], detail: NonNullable<Section["detail"]>) {
  const left = 34;
  const top = 452;
  const height = 25;
  const width = detail.widths.reduce((total, value) => total + value, 0);
  fillRect(commands, left, top - 22, width, 22, [0.09, 0.19, 0.29]);
  let x = left;
  detail.headings.forEach((heading, index) => {
    text(commands, heading, x + 5, top - 14, 8, true, [1, 1, 1]);
    x += detail.widths[index] ?? 0;
  });
  detail.rows.forEach((row, rowIndex) => {
    const y = top - 22 - rowIndex * height;
    if (rowIndex % 2 === 0) fillRect(commands, left, y - height, width, height, [0.95, 0.97, 0.99]);
    let columnX = left;
    detail.widths.forEach((columnWidth, columnIndex) => {
      const limit = Math.floor((columnWidth - 10) / 4.45);
      const cell = (row[columnIndex] ?? "").replace(/\s+/g, " ").trim();
      const space = cell.lastIndexOf(" ", limit);
      const split = cell.length > limit && space > limit / 2 ? space : limit;
      text(commands, cell.slice(0, split), columnX + 5, y - 9, 8, columnIndex === 0);
      if (cell.length > split) {
        const tail = cell.slice(split).trimStart();
        text(commands, tail.length > limit ? tail.slice(0, limit - 3) + "..." : tail, columnX + 5, y - 19, 8);
      }
      columnX += columnWidth;
    });
  });
}

function drawTable(
  commands:
    string[],
  data:
    Datum[],
  sectionTitle: string,
  x:
    number,
  y:
    number,
  width:
    number,
) {
  const rows =
    data.slice(
      0,
      6,
    );
  const rowHeight =
    34;
  const top =
    y +
    (
      rows.length +
      1
    ) *
    rowHeight;

  fillRect(
    commands,
    x,
    top -
      rowHeight,
    width,
    rowHeight,
    [
      0.03,
      0.1,
      0.07,
    ],
  );
  text(
    commands,
    "Indicador",
    x + 8,
    top - 13,
    8,
    true,
    [
      1,
      1,
      1,
    ],
  );
  text(
    commands,
    "Quantidade",
    x + width - 92,
    top - 13,
    8,
    true,
    [
      1,
      1,
      1,
    ],
  );

  const total =
    rows.reduce(
      (
        sum,
        item,
      ) =>
        sum +
        item.value,
      0,
    );

  rows.forEach(
    (
      item,
      index,
    ) => {
      const currentY =
        top -
        (
          index +
          2
        ) *
        rowHeight;

      if (
        index %
          2 ===
        0
      ) {
        fillRect(
          commands,
          x,
          currentY,
          width,
          rowHeight,
          [
            0.96,
            0.97,
            0.98,
          ],
        );
      }

      text(
        commands,
        truncate(
          item.label,
          85,
        ),
        x + 8,
        currentY + 20,
        8,
        true,
      );
      text(
        commands,
        truncate(datumDefinition(sectionTitle, item.label), 112),
        x + 8,
        currentY + 7,
        7,
        false,
        [0.34, 0.38, 0.42],
      );
      text(
        commands,
        `${item.value}  (${total > 0 ? (item.value / total * 100).toFixed(1) : "0.0"}%)`,
        x + width - 92,
        currentY + 17,
        8,
      );
    },
  );
}

function fillRect(
  commands:
    string[],
  x:
    number,
  y:
    number,
  width:
    number,
  height:
    number,
  color:
    readonly number[],
) {
  commands.push(
    `${color.join(" ")} rg`,
    `${number(x)} ${number(y)} ${number(width)} ${number(height)} re f`,
  );
}

function text(
  commands:
    string[],
  value:
    string,
  x:
    number,
  y:
    number,
  size:
    number,
  bold =
    false,
  color:
    readonly number[] = [
      0.04,
      0.06,
      0.08,
    ],
) {
  commands.push(
    `${color.join(" ")} rg`,
    `BT /${bold ? "F2" : "F1"} ${size} Tf ${number(x)} ${number(y)} Td (${pdfText(value)}) Tj ET`,
  );
}

function centeredText(
  commands: string[],
  value: string,
  centerX: number,
  y: number,
  size: number,
  bold = false,
  color: readonly number[] = [0.04, 0.06, 0.08],
) {
  const estimatedWidth = pdfText(value).length * size * (bold ? 0.56 : 0.51);
  text(commands, value, Math.max(34, centerX - estimatedWidth / 2), y, size, bold, color);
}

function pdfText(
  value:
    string,
) {
  return value
    .replace(
      /[^\x20-\xFF]/g,
      "",
    )
    .replace(
      /\\/g,
      "\\\\",
    )
    .replace(
      /\(/g,
      "\\(",
    )
    .replace(
      /\)/g,
      "\\)",
    );
}

function truncate(
  value:
    string,
  length:
    number,
) {
  return value.length >
    length
    ? `${value.slice(0, length - 1)}…`
    : value;
}

function number(
  value:
    number,
) {
  return value.toFixed(
    2,
  );
}

function dateLabel(
  value:
    Date,
) {
  return value.toLocaleDateString(
    "pt-BR",
  );
}


function classifySolutionSla(
  indicator: string | null,
  completedAt: Date | null,
  dueAt: Date | null,
): boolean | null {
  const normalized = indicator
    ?.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .trim().toLocaleLowerCase("pt-BR");

  if (normalized) {
    if (/nao violad|dentro|no prazo|cumprid|atingid|within|not violated|\bmet\b/.test(normalized)) return true;
    if (/fora|vencid|violad|nao cumpr|not met|expired|estourad/.test(normalized)) return false;
  }
  if (completedAt && dueAt) return completedAt.getTime() <= dueAt.getTime();
  return null;
}

function clientAliases(value: string) {
  const normalized = value.trim();
  const shortName = normalized.split(/\s+-\s+/)[0]?.trim() ?? normalized;
  return [...new Set([normalized, shortName].filter((item) => item.length >= 3))];
}

function sectionDefinition(title: string) {
  if (title.includes("SLA")) return "Somente tickets com medição válida compõem quantidades e percentuais; registros não medidos são excluídos.";
  if (title.includes("Evolução mensal")) return "Cada linha apresenta a situação atual dos tickets criados naquele mês.";
  if (title.includes("Correções")) return "Somente Correções de suporte e sustentação do Azure DevOps; Evoluções e APOIOs são excluídos.";
  return "Valores calculados com o período e os filtros indicados no cabeçalho.";
}

function datumDefinition(section: string, label: string) {
  if (section.includes("SLA")) return label.includes("Dentro") ? "Medição oficial dentro do prazo ou conclusão anterior ao vencimento." : "Medição oficial violada ou conclusão posterior ao vencimento.";
  if (section.includes("Atendimentos")) {
    if (label.includes("Em aberto")) return "Sem resolução e sem fechamento.";
    if (label.includes("Resolvidos")) return "Com resolução registrada e ainda sem fechamento.";
    if (label.includes("Fechados")) return "Com data de fechamento registrada.";
  }
  if (section.includes("Analistas")) return "Tickets atribuídos ao responsável no recorte.";
  if (section.includes("Clientes")) return "Tickets vinculados ao cliente no recorte.";
  if (section.includes("Categorias")) return "Tickets classificados nesta categoria.";
  if (section.includes("Estados")) return "Correções atualmente neste estado do Azure.";
  if (section.includes("Versões")) return "Correções entregues nesta versão.";
  if (section.includes("Correções")) return "Correções de suporte e sustentação no recorte.";
  return "Quantidade apurada no período selecionado.";
}
