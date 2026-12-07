import PDFDocument from 'pdfkit';

function cleanMarkdown(markdown) {
  // Keep URL underscores intact: emphasis stripping must not rewrite real links.
  const urls = [];
  const protectedText = String(markdown || '').replace(/https?:\/\/[^\s<>()]+/gi, (url) => {
    urls.push(url);
    return '\u0000U' + (urls.length - 1) + '\u0000';
  });
  const value = protectedText
    .replace(/```[a-z]*\n?/gi, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/_(.*?)_/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*\d+\.\s+/gm, '• ')
    .replace(/^>\s?/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return value.replace(/\u0000U(\d+)\u0000/g, (_, index) => urls[Number(index)] ?? '');
}

export function sendPdf(res, { title = 'K2-X Document', content = '' }) {
  const document = new PDFDocument({
    size: 'A4',
    margins: { top: 58, bottom: 58, left: 58, right: 58 },
    info: { Title: title, Author: 'K210209 Studios · K2-X AI', Creator: 'K2-X AI' },
    bufferPages: true,
  });
  const safeTitle = String(title).replace(/[\r\n]/g, ' ').slice(0, 140) || 'K2-X Document';
  res.status(200);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeTitle.replace(/[^a-z0-9-_ ]/gi, '').replace(/\s+/g, '-')}.pdf"`);
  res.setHeader('Cache-Control', 'no-store');
  document.pipe(res);

  document.font('Helvetica-Bold').fontSize(10).fillColor('#B1123A').text('K2-X AI  /  K210209 STUDIOS', { characterSpacing: 1 });
  document.moveDown(0.8);
  document.font('Helvetica-Bold').fontSize(23).fillColor('#171014').text(safeTitle, { lineGap: 3 });
  document.moveDown(0.8);
  document.moveTo(58, document.y).lineTo(537, document.y).lineWidth(1.2).strokeColor('#B1123A').stroke();
  document.moveDown(1.1);

  const lines = cleanMarkdown(content).split('\n');
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { document.moveDown(0.55); continue; }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      document.moveDown(0.5);
      document.font('Helvetica-Bold').fontSize(heading[1].length === 1 ? 17 : heading[1].length === 2 ? 13 : 11).fillColor('#8F1232').text(heading[2], { paragraphGap: 4 });
      document.moveDown(0.25);
    } else {
      document.font('Helvetica').fontSize(10.5).fillColor('#252126').text(line, { lineGap: 3, paragraphGap: 5 });
    }
  }

  const range = document.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    document.switchToPage(i);
    const y = document.page.height - 38;
    document.font('Helvetica').fontSize(8).fillColor('#81777C');
    document.text('Made by K210209 Studios', 58, y, { lineBreak: false });
    document.text(`Page ${i + 1} of ${range.count}`, 450, y, { width: 87, align: 'right', lineBreak: false });
  }
  document.end();
}
