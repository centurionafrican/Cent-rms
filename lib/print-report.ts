
export interface PrintField {
  label: string
  value: string
}

export interface PrintSignatory {
  name: string
  title: string
  signature?: string
}

export interface PrintReportOptions {
  title: string
  subtitle: string
  fields: PrintField[]
  headers: string[]
  rows: string[][]
  totals: PrintField[]
  signatories?: PrintSignatory[]
}

const COMPANY_NAME = "CENTURION AFRICA LIMITED"

interface Signatory {
  name: string
  title: string
  signature?: string
}

const SIGNATORIES: Signatory[] = [
  {
    name: "Laurent Gasana",
    title: "Operations Manager",
    signature: "/signatures/laurent-gasana.png",
  },
  {
    name: "Josette Musaninkindi",
    title: "Human Resource",
    signature: "/josette-signature.png"
  },
  {
    name: "Patrick Gasana Rugomboka",
    title: "CO-CEO",
    signature: "/signatures/patrick-gasana.png",
  },
]

const PRINT_STYLES = `
  @page {
    size: A4 landscape;
    margin: 14mm;
  }

  * {
    box-sizing: border-box;
  }

  body {
    margin: 0;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11px;
    color: #111827;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  .report-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 24px;
    padding-bottom: 10px;
    margin-bottom: 14px;
    border-bottom: 2px solid #1e40af;
  }

  .company {
    margin: 0;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.06em;
    color: #1e40af;
  }

  h1 {
    margin: 4px 0 2px;
    font-size: 20px;
  }

  .subtitle {
    margin: 0;
    color: #4b5563;
    font-size: 11px;
  }

  .generated {
    margin: 0;
    text-align: right;
    font-size: 10px;
    color: #6b7280;
  }

  .fields {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 28px;
    margin-bottom: 14px;
  }

  .field {
    display: flex;
    gap: 6px;
    align-items: baseline;
  }

  .field-label {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #6b7280;
  }

  .field-value {
    font-weight: 700;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  thead {
    display: table-header-group;
  }

  tr {
    break-inside: avoid;
  }

  th {
    padding: 7px 8px;
    text-align: left;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #ffffff;
    background: #1e40af;
  }

  td {
    padding: 7px 8px;
    vertical-align: top;
    border-bottom: 1px solid #e5e7eb;
  }

  tbody tr:nth-child(even) td {
    background: #f8fafc;
  }

  .index {
    width: 36px;
    color: #6b7280;
  }

  .empty {
    padding: 24px;
    text-align: center;
    color: #6b7280;
  }

  .totals {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 16px;
  }

  .total {
    min-width: 150px;
    padding: 8px 12px;
    border: 1px solid #bfdbfe;
    border-radius: 6px;
    background: #eff6ff;
  }

  .total-label {
    display: block;
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #1e40af;
  }

  .total-value {
    display: block;
    font-size: 16px;
    font-weight: 700;
    color: #1e3a8a;
  }

  .signatures {
    display: flex;
    flex-wrap: wrap;
    gap: 32px;
    margin-top: 44px;
    break-inside: avoid;
  }

  .signature {
    flex: 1;
    max-width: 300px;
    min-width: 180px;
  }

  .signature-role {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #6b7280;
  }

  .signature-space {
    height: 56px;
    display: flex;
    align-items: flex-end;
  }

  .signature-space img {
    max-height: 56px;
    max-width: 220px;
    object-fit: contain;
  }

  .signature-line {
    padding-top: 4px;
    border-top: 1px solid #111827;
    font-size: 10px;
    color: #374151;
  }

  .signatory-name {
    font-weight: 700;
    color: #111827;
  }
`

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function renderFields(fields: PrintField[], className: string) {
  return fields
    .map(
      (field) =>
        `<div class="${className}">
          <span class="${className}-label">${escapeHtml(field.label)}</span>
          <span class="${className}-value">${escapeHtml(field.value)}</span>
        </div>`
    )
    .join("")
}

function renderRows({ headers, rows }: PrintReportOptions) {
  if (rows.length === 0) {
    return `<tr><td class="empty" colspan="${headers.length + 1}">No records to show.</td></tr>`
  }

  return rows
    .map(
      (cells, index) =>
        `<tr>
          <td class="index">${index + 1}</td>
          ${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}
        </tr>`
    )
    .join("")
}

function renderSignatories(signatories: Signatory[]) {
  if (signatories.length === 0) {
    return ""
  }

  return signatories
    .map(({ name, title, signature }) => {
      const signatureImage = signature
        ? `<img src="${escapeHtml(signature)}" alt="Signature of ${escapeHtml(name)}" />`
        : ""

      return `
        <div class="signature">
          <div class="signature-role">Approved By</div>

          <div class="signature-space">
            ${signatureImage}
          </div>

          <div class="signature-line">
            <span class="signatory-name">${escapeHtml(name)}</span>
            <br />
            ${escapeHtml(title)}
          </div>
        </div>
      `
    })
    .join("")
}

function buildDocument(options: PrintReportOptions) {
  const generatedAt = new Date().toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  })

  const headerCells = ["#", ...options.headers]
    .map((header) => `<th>${escapeHtml(header)}</th>`)
    .join("")

  // Use the supplied signatories when available.
  // Other reports retain the original default signatories.
  const signatories = renderSignatories(
    options.signatories ?? SIGNATORIES
  )

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(options.title)}</title>
<style>${PRINT_STYLES}</style>
</head>

<body>
  <header class="report-header">
    <div>
      <p class="company">${COMPANY_NAME}</p>
      <h1>${escapeHtml(options.title)}</h1>
      <p class="subtitle">${escapeHtml(options.subtitle)}</p>
    </div>

    <p class="generated">
      Generated<br />
      ${escapeHtml(generatedAt)}
    </p>
  </header>

  <section class="fields">
    ${renderFields(options.fields, "field")}
  </section>

  <table>
    <thead>
      <tr>${headerCells}</tr>
    </thead>

    <tbody>
      ${renderRows(options)}
    </tbody>
  </table>

  <section class="totals">
    ${renderFields(options.totals, "total")}
  </section>

  <section class="signatures">
    ${signatories}
  </section>

  <script>
    window.addEventListener("load", function () {
      const images = Array.from(document.images)

      Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve()

          return new Promise((resolve) => {
            img.onload = resolve
            img.onerror = resolve
          })
        })
      ).then(() => {
        window.print()
      })
    })
  </script>
</body>
</html>`
}

// Returns false when the browser blocks the print window.
export function openPrintReport(options: PrintReportOptions): boolean {
  const printWindow = window.open("", "_blank")

  if (!printWindow) return false

  printWindow.document.open()
  printWindow.document.write(buildDocument(options))
  printWindow.document.close()

  return true
}
