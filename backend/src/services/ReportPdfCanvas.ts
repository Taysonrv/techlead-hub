export function buildLandscapePdf(contents: readonly string[]) {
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

  for (const commands of contents) {
    const stream = add(
      `<< /Length ${Buffer.byteLength(commands, "latin1")} >>\nstream\n${commands}\nendstream`,
    );
    pageIds.push(add(
      `<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 842 595] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${stream} 0 R >>`,
    ));
  }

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
  const offsets = [0];
  let xrefOffset = chunks[0]!.length;
  objects.forEach((object, index) => {
    const chunk = Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`, "latin1");
    offsets.push(xrefOffset);
    chunks.push(chunk);
    xrefOffset += chunk.length;
  });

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

export function fillRect(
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

export function text(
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

function number(
  value:
    number,
) {
  return value.toFixed(
    2,
  );
}

// Larguras dos caracteres ASCII das fontes Helvetica padrão do PDF, em milésimos de em.
const regularWidths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const boldWidths = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

export function measurePdfText(value: string, size: number, bold = false) {
  const widths = bold ? boldWidths : regularWidths;
  const plain = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return Array.from(plain).reduce((sum, char) => sum + (widths[char.charCodeAt(0) - 32] ?? 556), 0) * size / 1000;
}
