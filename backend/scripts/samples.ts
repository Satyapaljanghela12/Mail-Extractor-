import { PDFDocument, StandardFonts } from 'pdf-lib'
import { Document, Paragraph, Packer } from 'docx'
export async function pdf(lines: string[]) {
  const doc = await PDFDocument.create()
  doc.setCreationDate(new Date('2026-01-01'))
  doc.setModificationDate(new Date('2026-01-01'))
  const page = doc.addPage(),
    font = await doc.embedFont(StandardFonts.Helvetica)
  lines.forEach((line, i) => page.drawText(line, { x: 50, y: 760 - i * 30, size: i ? 13 : 19, font }))
  return Buffer.from(await doc.save())
}
export function docx(lines: string[]) {
  return Packer.toBuffer(
    new Document({ sections: [{ children: lines.map((text) => new Paragraph(text)) }] }),
  )
}
export function eml(
  name: string,
  role: string,
  body: string,
  files: [string, Buffer][] = [],
  html = false,
) {
  const address = name.toLowerCase().replaceAll(' ', '.') + '@example.test'
  return Buffer.from(
    [
      'From: ' + name + ' <' + address + '>',
      'To: careers@example.test',
      'Subject: Application for ' + role,
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="foundryy-demo"',
      '',
      '--foundryy-demo',
      'Content-Type: text/' + (html ? 'html' : 'plain') + '; charset=utf-8',
      '',
      body,
      ...files.flatMap(([filename, data]) => [
        '--foundryy-demo',
        'Content-Type: application/octet-stream',
        'Content-Disposition: attachment; filename="' + filename + '"',
        'Content-Transfer-Encoding: base64',
        '',
        data
          .toString('base64')
          .match(/.{1,76}/g)!
          .join('\r\n'),
      ]),
      '--foundryy-demo--',
      '',
    ].join('\r\n'),
  )
}
export const names = [
  'Aarav Mehta',
  'Priya Sharma',
  'Kabir Rao',
  'Ananya Gupta',
  'Rohan Verma',
  'Ishita Nair',
  'Dev Kapoor',
  'Meera Iyer',
  'Arjun Patel',
  'Sneha Joshi',
  'Vivaan Sen',
  'Neha Das',
  'Aditi Roy',
  'Karan Shah',
  'Tara Singh',
  'Riya Jain',
  'Mira Kumar',
  'Dhruv Bose',
  'Ayaan Malik',
  'Sana Khan',
  'Sai Reddy',
  'Tanya Rao',
  'Neil Varma',
  'Sara George',
]
export const roles = [
  ['Frontend Developer', 'B.Tech CSE', 'React, TypeScript, Next.js, CSS'],
  ['Product Designer', 'B.Des', 'Figma, UI/UX, Prototyping'],
  ['Data Analyst', 'B.Sc Statistics', 'Python, SQL, Tableau'],
  ['Backend Developer', 'MCA', 'Node.js, Express, PostgreSQL, AWS'],
  ['Marketing Intern', 'BBA', 'SEO, Analytics, Content'],
  ['Full Stack Developer', 'B.Tech IT', 'React, Node.js, MongoDB'],
  ['DevOps Engineer', 'B.Tech CSE', 'AWS, Docker, Kubernetes, Linux'],
  ['UI/UX Designer', 'M.Des', 'Figma, Sketch, Adobe XD'],
]
