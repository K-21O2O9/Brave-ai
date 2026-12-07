import PDFDocument from 'pdfkit';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Footer, AlignmentType, Table, TableRow, TableCell, WidthType } from 'docx';
import { REFERENCE_HEADING_PATTERN } from '../public/engine/word-count.js';

const MAX_CONTENT = 150000;

function safeTitle(title) {
  return String(title || 'K2-X Document').replace(/[\r\n\0]/g, ' ').slice(0, 140) || 'K2-X Document';
}

function safeFilename(title, ext) {
  const base = safeTitle(title).replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-').toLowerCase() || 'k2-x-document';
  return `${base}.${ext}`;
}

function markdownLines(markdown) {
  return String(markdown || '').replace(/\r/g, '').slice(0, MAX_CONTENT).split('\n');
}

function splitReferenceBlock(content) {
  const lines = markdownLines(content);
  const index = lines.findIndex((line) => REFERENCE_HEADING_PATTERN.test(line));
  if (index < 0) return { mainLines: lines, referenceLines: [] };
  const mainLines = lines.slice(0, index);
  while (mainLines.length && !mainLines[mainLines.length - 1].trim()) mainLines.pop();
  const referenceLines = lines.slice(index);
  while (referenceLines.length && !referenceLines[0].trim()) referenceLines.shift();
  return { mainLines, referenceLines };
}

function normaliseHeading(value) {
  return stripInline(String(value || '')).replace(/[\s:.,!?-]+/g, ' ').trim().toLowerCase();
}

function stripInline(text) {
  // Protect URLs and inline code first: emphasis rules must never remove the
  // underscores that are part of a real link (for example List_of_Pokémon_films).
  const protectedParts = [];
  const protect = (value) => {
    protectedParts.push(value);
    return '\u0000K2X' + (protectedParts.length - 1) + '\u0000';
  };
  let value = String(text)
    .replace(/https?:\/\/[^\s<>()]+/gi, (url) => protect(url))
    .replace(/\x60([^\x60]+)\x60/g, (_, code) => protect(code));
  value = value.replace(/\*\*(.*?)\*\*/g, '$1').replace(/__(.*?)__/g, '$1')
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '$1').replace(/_([^_]+)_/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  return value.replace(/\u0000K2X(\d+)\u0000/g, (_, index) => protectedParts[Number(index)] ?? '');
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;

function tableRowCells(line) {
  return String(line).trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

export function sendPdf(res, { title = 'K2-X Document', content = '' }) {
  const name = safeTitle(title);
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 66, bottom: 62, left: 62, right: 62 },
    info: { Title: name, Author: 'K210209 Studios · K2-X AI', Creator: 'K2-X AI' },
    bufferPages: true,
    compress: true,
  });
  res.status(200);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(name, 'pdf')}"`);
  res.setHeader('Cache-Control', 'no-store');
  doc.pipe(res);

  doc.font('Helvetica-Bold').fontSize(9).fillColor('#A3123D').text('K2-X AI  /  K210209 STUDIOS', { characterSpacing: 1.2 });
  doc.moveDown(1.2);
  doc.font('Helvetica-Bold').fontSize(26).fillColor('#171014').text(name, { lineGap: 4 });
  doc.moveDown(0.7);
  doc.moveTo(62, doc.y).lineTo(533, doc.y).lineWidth(1.5).strokeColor('#A3123D').stroke();
  doc.moveDown(1.3);

  const { mainLines, referenceLines } = splitReferenceBlock(content);
  let mainHasContent = false;
  let skippedDuplicateTitle = false;
  const renderTable = (rows) => {
    if (!rows.length) return;
    const columns = Math.max(...rows.map((row) => row.length));
    const usable = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const columnWidth = usable / columns;
    const startX = doc.page.margins.left;
    rows.forEach((row, rowIndex) => {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 60) doc.addPage();
      const y = doc.y;
      let height = 0;
      for (let column = 0; column < columns; column++) {
        const cell = stripInline(row[column] || '');
        const width = Math.max(24, columnWidth - 8);
        doc.font(rowIndex === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#292329');
        doc.text(cell, startX + column * columnWidth, y, { width, lineGap: 1 });
        height = Math.max(height, doc.heightOfString(cell, { width, lineGap: 1 }));
      }
      doc.y = y + height + 5;
      if (rowIndex === 0) {
        doc.moveTo(startX, doc.y - 2).lineTo(startX + usable, doc.y - 2).lineWidth(0.5).strokeColor('#D9C9D0').stroke();
        doc.moveDown(0.2);
      }
    });
    doc.moveDown(0.4);
  };
  const renderLines = (lines, isReferences = false) => {
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index].trimEnd();
      if (!line.trim()) { doc.moveDown(0.48); continue; }
      if (TABLE_ROW.test(line) && TABLE_SEPARATOR.test(lines[index + 1] || '')) {
        if (!isReferences) mainHasContent = true;
        const rows = [];
        let cursor = index;
        while (cursor < lines.length && TABLE_ROW.test(lines[cursor].trimEnd())) {
          if (!TABLE_SEPARATOR.test(lines[cursor].trimEnd())) rows.push(tableRowCells(lines[cursor]));
          cursor += 1;
        }
        renderTable(rows);
        index = cursor - 1;
        continue;
      }
      const heading = /^(#{1,3})\s+(.+)$/.exec(line);
      const bullet = /^\s*[-*+]\s+(.+)$/.exec(line);
      const numbered = /^\s*\d+[.)]\s+(.+)$/.exec(line);
      const quote = /^>\s?(.*)$/.exec(line);
      const code = /^\s{4}(.*)$/.exec(line);
      if (heading) {
        const level = heading[1].length;
        if (!isReferences && !skippedDuplicateTitle && level === 1 && normaliseHeading(heading[2]) === normaliseHeading(name)) {
          skippedDuplicateTitle = true;
          continue;
        }
        if (!isReferences) mainHasContent = true;
        doc.moveDown(level === 1 ? 0.8 : 0.5);
        doc.font('Helvetica-Bold').fontSize(level === 1 ? 19 : level === 2 ? 14 : 11.5)
          .fillColor(level === 1 ? '#8F1232' : '#5E172D')
          .text(stripInline(heading[2]), { lineGap: 2, paragraphGap: 4, keepWithNext: true });
        doc.moveDown(0.2);
      } else if (bullet || numbered) {
        if (!isReferences) mainHasContent = true;
        const text = stripInline((bullet || numbered)[1]);
        doc.font('Helvetica').fontSize(10.2).fillColor('#292329')
          .text(`•  ${text}`, { indent: 10, hanging: 4, lineGap: 2, paragraphGap: 3 });
      } else if (quote) {
        if (!isReferences) mainHasContent = true;
        doc.font('Helvetica-Oblique').fontSize(10).fillColor('#5F5660')
          .text(stripInline(quote[1]), { indent: 18, width: 450, lineGap: 3 });
      } else if (code) {
        if (!isReferences) mainHasContent = true;
        doc.font('Courier').fontSize(8.5).fillColor('#3E2630')
          .text(code[1], { indent: 12, lineGap: 2 });
      } else {
        if (!isReferences && line.trim()) mainHasContent = true;
        doc.font('Helvetica').fontSize(10.2).fillColor('#292329')
          .text(stripInline(line), { lineGap: 3.2, paragraphGap: 5, align: 'left' });
      }
    }
  };

  renderLines(mainLines, false);
  if (referenceLines.length) {
    const contentTop = doc.page.margins.top || 66;
    if (mainHasContent && doc.y > contentTop + 12) doc.addPage();
    renderLines(referenceLines, true);
  }

  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const page = doc.page;
    const originalBottomMargin = page.margins.bottom;
    // PDFKit calculates its text boundary from the page margins. Temporarily open
    // the bottom margin so the footer can be drawn in the physical footer area
    // without causing an automatic page break.
    page.margins.bottom = 0;
    try {
      const y = page.height - 38;
      doc.moveTo(62, y - 9).lineTo(533, y - 9).lineWidth(0.5).strokeColor('#E6DCE0').stroke();
      doc.font('Helvetica').fontSize(8).fillColor('#887C82');
      doc.text('Made by K210209 Studios', 62, y, { lineBreak: false });
      doc.text('Page ' + (i + 1) + ' of ' + range.count, 450, y, { width: 83, align: 'right', lineBreak: false });
    } finally {
      page.margins.bottom = originalBottomMargin;
    }
  }
  doc.end();
}

export async function sendDocx(res, { title = 'K2-X Document', content = '' }) {
  const name = safeTitle(title);
  const children = [
    new Paragraph({ text: name, heading: HeadingLevel.TITLE, spacing: { after: 320 } }),
    new Paragraph({ children: [new TextRun({ text: 'K2-X AI  /  K210209 STUDIOS', bold: true, color: 'A3123D', size: 18 })], spacing: { after: 260 } }),
  ];
  const { mainLines, referenceLines } = splitReferenceBlock(content);
  let skippedDuplicateTitle = false;
  const appendLines = (sourceLines, isReferenceBlock = false) => {
    let firstReferenceParagraph = isReferenceBlock;
    for (let index = 0; index < sourceLines.length; index++) {
      const line = sourceLines[index];
      const value = line.trim();
      if (!value) {
        children.push(new Paragraph({ text: '' }));
        continue;
      }
      if (TABLE_ROW.test(value) && TABLE_SEPARATOR.test((sourceLines[index + 1] || '').trim())) {
        const rows = [];
        let cursor = index;
        while (cursor < sourceLines.length && TABLE_ROW.test(sourceLines[cursor].trim())) {
          if (!TABLE_SEPARATOR.test(sourceLines[cursor].trim())) rows.push(tableRowCells(sourceLines[cursor]));
          cursor += 1;
        }
        if (firstReferenceParagraph) children.push(new Paragraph({ pageBreakBefore: true, text: '' }));
        firstReferenceParagraph = false;
        children.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: rows.map((cells, rowIndex) => new TableRow({
            children: cells.map((cell) => new TableCell({
              children: [new Paragraph({
                children: [new TextRun({ text: stripInline(cell), bold: rowIndex === 0, size: 18 })],
                spacing: { after: 40 },
              })],
            })),
          })),
        }));
        index = cursor - 1;
        continue;
      }
      const heading = /^(#{1,3})\s+(.+)$/.exec(value);
      const bullet = /^[-*+]\s+(.+)$/.exec(value);
      const numbered = /^\d+[.)]\s+(.+)$/.exec(value);
      const pageBreakBefore = firstReferenceParagraph;
      firstReferenceParagraph = false;
      if (heading) {
        const level = heading[1].length;
        if (!skippedDuplicateTitle && level === 1 && normaliseHeading(heading[2]) === normaliseHeading(name)) {
          skippedDuplicateTitle = true;
          continue;
        }
        children.push(new Paragraph({
          text: stripInline(heading[2]),
          heading: level === 1 ? HeadingLevel.HEADING_1 : level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          spacing: { before: 240, after: 100 },
          keepNext: true,
          pageBreakBefore,
        }));
      } else if (bullet) {
        children.push(new Paragraph({
          text: stripInline(bullet[1]),
          bullet: { indent: 360 },
          spacing: { after: 60 },
          pageBreakBefore,
        }));
      } else if (numbered) {
        children.push(new Paragraph({
          text: '1. ' + stripInline(numbered[1]),
          spacing: { after: 60 },
          pageBreakBefore,
        }));
      } else {
        children.push(new Paragraph({
          children: [new TextRun({ text: stripInline(value), size: 21 })],
          spacing: { after: 130, line: 300 },
          pageBreakBefore,
        }));
      }
    }
  };
  appendLines(mainLines, false);
  if (referenceLines.length) appendLines(referenceLines, true);

  const document = new Document({
    creator: 'K210209 Studios',
    title: name,
    description: 'Created by K2-X AI',
    sections: [{
      properties: { page: { margin: { top: 1100, right: 1050, bottom: 1100, left: 1050 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Made by K210209 Studios', color: '8A7C82', size: 16 })] })] }) },
      children,
    }],
  });
  const buffer = await Packer.toBuffer(document);
  res.status(200);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename(name, 'docx')}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buffer);
}

export async function extractDocument({ filename, mimeType = '', base64 }) {
  if (!base64) throw new Error('The uploaded file is empty.');
  const buffer = Buffer.from(String(base64).replace(/^data:[^,]+,/, ''), 'base64');
  if (!buffer.length) throw new Error('The uploaded file could not be decoded.');
  if (buffer.length > 12 * 1024 * 1024) throw new Error('Files must be 12 MB or smaller.');
  const name = String(filename || 'uploaded-document').slice(0, 180);
  const ext = name.split('.').pop().toLowerCase();
  let text = '';
  if (['txt', 'md', 'markdown', 'csv', 'json', 'html', 'xml', 'log', 'yml', 'yaml'].includes(ext) || mimeType.startsWith('text/')) {
    text = buffer.toString('utf8');
    if (ext === 'html') text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  } else if (ext === 'docx') {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    text = result.value || '';
  } else if (ext === 'pdf' || mimeType === 'application/pdf') {
    const { PDFParse } = await import('pdf-parse');
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      text = result.text || '';
    } finally {
      await parser.destroy();
    }
  } else {
    throw new Error('Supported imports: text-based PDF, DOCX, TXT, Markdown, CSV, JSON, HTML, XML and common text files.');
  }
  text = String(text).replace(/\u0000/g, '').replace(/\r/g, '').trim();
  if (!text) throw new Error('No readable text was found. Scanned PDFs and image-only documents need OCR before they can be edited.');
  if (text.length > MAX_CONTENT) text = text.slice(0, MAX_CONTENT);
  return { filename: name, title: name.replace(/\.[^.]+$/, '') || 'Imported document', content: text, characters: text.length, truncated: text.length >= MAX_CONTENT };
}
