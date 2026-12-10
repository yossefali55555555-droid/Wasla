// Lazy PDF tools. html2canvas and jsPDF load from unpkg (allowed by the CSP)
// only when someone exports an invoice, pinned with Subresource Integrity.
const LIBS = [
  {
    url: 'https://unpkg.com/html2canvas@1.4.1/dist/html2canvas.min.js',
    integrity: 'sha256-6H5VB5QyLldKH9oMFUmjxw2uWpPZETQXpCkBaDjquMs=',
    ready: () => typeof window.html2canvas === 'function'
  },
  {
    url: 'https://unpkg.com/jspdf@2.5.2/dist/jspdf.umd.min.js',
    integrity: 'sha256-hbosw/+FiiD6Sf5uRXvshj6kC1Wp83JeWKlA5i9vYaQ=',
    ready: () => Boolean(window.jspdf && window.jspdf.jsPDF)
  }
];
const LOAD_ERROR = 'أدوات الـ PDF مش قادرة تتحمّل دلوقتي (ممكن النت ضعيف). جرّب تاني، أو استخدم «اطبع» واختار «حفظ كـ PDF».';

let loading = null;

function loadScript({ url, integrity, ready }) {
  if (ready()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.integrity = integrity;
    script.crossOrigin = 'anonymous';
    script.async = true;
    const timer = setTimeout(() => reject(new Error(LOAD_ERROR)), 20000);
    script.onload = () => {
      clearTimeout(timer);
      if (ready()) resolve();
      else reject(new Error(LOAD_ERROR));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(LOAD_ERROR));
    };
    document.head.appendChild(script);
  });
}

function loadPdfTools() {
  if (!loading) {
    loading = Promise.all(LIBS.map(loadScript)).catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

/**
 * Renders a DOM element (an A4-width sheet) into a multi-page A4 PDF Blob.
 * The browser lays out the Arabic text itself, so shaping and RTL stay correct.
 */
export async function elementToPdf(element) {
  await loadPdfTools();
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  // Wait for images in the sheet (signature, photo).
  await Promise.all(
    [...element.querySelectorAll('img')].map((img) =>
      img.complete
        ? null
        : new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          })
    )
  );

  const canvas = await window.html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: false,
    logging: false,
    // Render the sheet alone in a light page: overlapping page parts (header,
    // dark theme, RTL offsets) otherwise bleed into the capture.
    onclone: (doc, clone) => {
      doc.documentElement.setAttribute('data-theme', 'light');
      doc.body.innerHTML = '';
      doc.body.style.cssText = 'margin:0;padding:0;background:#ffffff';
      clone.style.margin = '0';
      clone.style.boxShadow = 'none';
      clone.style.borderRadius = '0';
      doc.body.appendChild(clone);
    }
  });

  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210;
  const pageH = 297;
  const pxPerPage = Math.floor((canvas.width * pageH) / pageW);

  // A sheet sized exactly to A4 can come out a few pixels taller after
  // rounding; don't start a new (blank) page for a sliver.
  const sliver = Math.ceil(pxPerPage * 0.01);
  for (let y = 0, page = 0; y < canvas.height && (page === 0 || canvas.height - y > sliver); y += pxPerPage, page += 1) {
    const sliceH = Math.min(pxPerPage, canvas.height - y);
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = sliceH;
    const ctx = slice.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, y, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pageW, (sliceH * pageW) / canvas.width);
  }
  return pdf.output('blob');
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Opens the phone's share sheet (WhatsApp, Gmail…) with the file, when supported. */
export function canShareFiles() {
  try {
    const probe = new File([new Blob(['x'], { type: 'application/pdf' })], 'x.pdf', { type: 'application/pdf' });
    return Boolean(navigator.canShare && navigator.canShare({ files: [probe] }));
  } catch {
    return false;
  }
}

export async function shareFile(blob, filename, title) {
  const file = new File([blob], filename, { type: 'application/pdf' });
  await navigator.share({ files: [file], title, text: title });
}
