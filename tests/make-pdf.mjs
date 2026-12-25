// Writes a small two-column paper as a PDF, so the tests need no file from a publisher.
const wrap = (text, most) => text.split(' ').reduce((all, w) => { const last = all.at(-1); if (last && (last + ' ' + w).length <= most) all[all.length - 1] = `${last} ${w}`; else all.push(w); return all; }, []);
const safe = text => text.replace(/[\\()]/g, c => `\\${c}`);
export const TRIAL = {
  left: ['*Abstract', 'Adults with insomnia slept 42 minutes longer after eight weeks of cognitive therapy than after sleep hygiene advice. We assigned 120 adults to one of two groups.', '*1. Introduction', 'Poor sleep is common in older adults. Earlier studies in children found no effect of therapy.', '*2. Methods', 'We recruited 120 adults aged 40 to 65 years from two clinics in Norway. Each adult received one session of cognitive therapy per week for eight weeks.'],
  right: ['Sleep time was measured with a wrist sensor for seven nights before and after the treatment.', '*3. Results', 'Total sleep time increased by 42 minutes in the therapy group (p < 0.001). The control group slept 6 minutes longer.', '*4. Discussion', 'Therapy may help other groups. Larger studies should test this in teenagers.', '*References', '1. Smith J. Sleep in mice. J Sleep. 2001;1:1-9.'],
};
const column = (parts, x) => { let y = 690, out = ''; for (const part of parts) { const head = part.startsWith('*'); for (const line of wrap(part.replace(/^\*/, ''), 46)) { out += `BT /${head ? 'F2' : 'F1'} ${head ? 12 : 10} Tf 1 0 0 1 ${x} ${y} Tm (${safe(line)}) Tj ET\n`; y -= 12; } y -= 8; } return out; };
export function makePdf({ pages = 1, words = true, extra = '', trailer = '' } = {}) {
  const body = words ? `BT /F2 16 Tf 1 0 0 1 60 740 Tm (Cognitive therapy and sleep time in adults: a randomized trial) Tj ET\n${column(TRIAL.left, 60)}${column(TRIAL.right, 320)}` : '0 0 100 100 re f', objects = [
    `<< /Type /Catalog /Pages 2 0 R ${extra} >>`, `<< /Type /Pages /Count ${pages} /Kids [${Array.from({ length: pages }, () => '3 0 R').join(' ')}] >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  let out = '%PDF-1.4\n'; const at = objects.map((o, i) => { const start = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return start; }), xref = out.length;
  return Buffer.from(`${out}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer << /Size ${objects.length + 1} /Root 1 0 R ${trailer} >>\nstartxref\n${xref}\n%%EOF`, 'latin1');
}
