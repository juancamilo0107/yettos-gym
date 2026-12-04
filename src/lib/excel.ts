import { formatDateTime } from './format'

type Row = Record<string, unknown>

export interface Sheet {
  name: string
  rows: Row[]
  /** Columnas de dinero (formato $). */
  money?: string[]
  /** Columnas de fecha y hora (se muestran en hora de Bogotá). */
  datetime?: string[]
}

const HEADER: Record<string, string> = {
  costo_unitario: 'Costo unitario', valor_inventario: 'Valor inventario', precio_compra: 'Precio de compra',
  precio_venta: 'Precio de venta', plan_actual: 'Plan actual',
}

function header(k: string) {
  return HEADER[k] ?? k.charAt(0).toUpperCase() + k.slice(1).replace(/_/g, ' ')
}

/** Arma el libro de Excel en el navegador (exceljs se carga solo al exportar) y lo descarga. */
export async function downloadWorkbook(fileName: string, sheets: Sheet[]) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Yettos Gym'
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31))
    const keys = s.rows.length ? Object.keys(s.rows[0]) : []
    ws.columns = keys.map((k) => ({ header: header(k), key: k, width: Math.max(12, header(k).length + 2) }))
    for (const r of s.rows) {
      const row: Row = {}
      for (const k of keys) {
        const v = r[k]
        if (s.datetime?.includes(k)) row[k] = v ? formatDateTime(String(v)) : ''
        else if (s.money?.includes(k) || (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && k !== 'documento' && k !== 'telefono')) row[k] = v === null ? null : Number(v)
        else row[k] = v ?? ''
      }
      ws.addRow(row)
    }
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16191F' } }
    ws.views = [{ state: 'frozen', ySplit: 1 }]
    for (const k of s.money ?? []) {
      if (keys.includes(k)) ws.getColumn(k).numFmt = '"$"#,##0'
    }
    ws.columns.forEach((c) => {
      let w = c.width ?? 12
      c.eachCell?.({ includeEmpty: false }, (cell) => { w = Math.max(w, Math.min(50, String(cell.value ?? '').length + 2)) })
      c.width = w
    })
  }
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = fileName
  a.click()
  URL.revokeObjectURL(a.href)
}
