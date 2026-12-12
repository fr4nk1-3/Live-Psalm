/**
 * Minimal, dependency-free PDF writer.
 *
 * Each slide becomes one page containing one JPEG (DCTDecode) image. The file
 * follows the PDF 1.4 object/xref layout, so every viewer can open it; there is
 * no text layer, which is normal for a slide-image export.
 */

export interface PdfImagePage {
  /** Page size in PDF points (1/72 in). */
  widthPt: number;
  heightPt: number;
  /** Pixel dimensions of the JPEG. */
  pixelWidth: number;
  pixelHeight: number;
  jpeg: Uint8Array;
}

const encoder = new TextEncoder();

function ascii(text: string): Uint8Array {
  return encoder.encode(text);
}

function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function pad10(value: number): string {
  return value.toString().padStart(10, '0');
}

export function buildImagePdf(pages: PdfImagePage[]): Blob {
  if (pages.length === 0) {
    throw new Error('A PDF needs at least one page.');
  }
  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [];
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    length += chunk.byteLength;
  };
  const startObject = (id: number) => {
    offsets[id] = length;
    push(ascii(`${id} 0 obj\n`));
  };
  const endObject = () => push(ascii('\nendobj\n'));

  push(ascii('%PDF-1.4\n'));
  // A non-ASCII comment marks the file as binary for transfer tools.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageCount = pages.length;
  const pageId = (index: number) => 3 + index * 3;

  startObject(1);
  push(ascii('<< /Type /Catalog /Pages 2 0 R >>'));
  endObject();

  startObject(2);
  const kids = pages.map((_, index) => `${pageId(index)} 0 R`).join(' ');
  push(ascii(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`));
  endObject();

  pages.forEach((page, index) => {
    const currentPage = pageId(index);
    const content = currentPage + 1;
    const image = currentPage + 2;

    startObject(currentPage);
    push(
      ascii(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.widthPt} ${page.heightPt}] ` +
          `/Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`
      )
    );
    endObject();

    const contentStream = `q\n${page.widthPt} 0 0 ${page.heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
    startObject(content);
    push(ascii(`<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream`));
    endObject();

    startObject(image);
    push(
      ascii(
        `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.byteLength} >>\nstream\n`
      )
    );
    push(page.jpeg);
    push(ascii('\nendstream'));
    endObject();
  });

  const objectCount = 2 + pageCount * 3;
  const xrefOffset = length;
  const xref: string[] = ['xref', `0 ${objectCount + 1}`, '0000000000 65535 f '];
  for (let id = 1; id <= objectCount; id += 1) {
    xref.push(`${pad10(offsets[id] || 0)} 00000 n `);
  }
  push(ascii(`${xref.join('\n')}\n`));
  push(ascii(`trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`));

  return new Blob([concat(chunks).buffer as ArrayBuffer], { type: 'application/pdf' });
}

/** Decodes a data URL into raw bytes (used for canvas JPEG output). */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
