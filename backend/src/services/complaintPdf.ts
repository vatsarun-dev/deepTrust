function escapePdfText(value: string) {
  return value.replace(/[^\x20-\x7e]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export function flattenLines(text: string) {
  const lineWidth = 82;
  const words = text.match(/\S{1,82}/g) ?? [];
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > lineWidth) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }

  if (line) lines.push(line);
  return lines;
}

export function buildSimplePdfBuffer(lines: string[]) {
  if (lines.some(line => /[^\x20-\x7e]/.test(line))) {
    lines = ["Some characters cannot be printed in this PDF. Copy the original text from your case.", ...lines];
  }
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "",
    "3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj",
  ];
  const pages: string[] = [];
  for (let offset = 0; offset < lines.length; offset += 46) {
    const page = objects.length + 1;
    const content = page + 1;
    const commands = lines.slice(offset, offset + 46)
      .map((line, index) => `1 0 0 1 45 ${750 - index * 15} Tm (${escapePdfText(line)}) Tj`)
      .join("\n");
    const stream = `BT /F1 10 Tf 0 g\n${commands}\nET`;
    pages.push(`${page} 0 R`);
    objects.push(
      `${page} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${content} 0 R >> endobj`,
      `${content} 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj`,
    );
  }
  objects[1] = `2 0 obj << /Type /Pages /Kids [${pages.join(" ")}] /Count ${pages.length} >> endobj`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${obj}\n`;
  }

  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

