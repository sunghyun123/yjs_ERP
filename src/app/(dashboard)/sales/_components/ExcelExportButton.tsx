'use client'

import { useState } from 'react'
import type { PivotProjectRow } from './PivotProjectTable'
import type { SalesChartRow } from './SalesChart'
import { captureClientEvent, captureServerBackedEvent } from '@/lib/analytics/client'

type Props = {
  pivotData: PivotProjectRow[]
  chartData: SalesChartRow[]
  year: number
  잠정?: boolean[]
}

const MONTHS = ['1월','2월','3월','4월','5월','6월','7월','8월','9월','10월','11월','12월']

export function ExcelExportButton({ pivotData, chartData, year, 잠정 }: Props) {
  const [exporting, setExporting] = useState(false)

  async function handleExport() {
    if (exporting) return
    setExporting(true)

    captureClientEvent('excel_export_started', {
      entity_type: 'excel',
      action_type: 'export',
      export_type: 'profit_loss',
    })

    try {
      const XLSX = await import('xlsx')
      const wb = XLSX.utils.book_new()
      // 파일은 화면 밖으로 돌아다니므로 잠정 표시를 머리글에 남긴다
      const 달이름 = MONTHS.map((m, i) => (잠정?.[i] ? `${m}(잠정)` : m))

      // 시트 1: 공사별 (연간 합계, 이익률 제거)
      const sheet1 = XLSX.utils.aoa_to_sheet([
        ['지중No', '공사명', '성과금액(원)', '투입금액(원)', '손익금액(원)'],
        ...pivotData.map(r => [
          r.지중no,
          r.공사명,
          r.성과금액,
          r.투입금액,
          r.손익금액,
        ]),
      ])
      XLSX.utils.book_append_sheet(wb, sheet1, '공사별')

      // 시트 2: 월별 피벗 (공사 × 월)
      const pivotHeader = [
        '지중No',
        '공사명',
        ...달이름.flatMap(m => [`${m}성과`, `${m}투입`, `${m}손익`]),
      ]
      const sheet2 = XLSX.utils.aoa_to_sheet([
        pivotHeader,
        ...pivotData.map(r => [
          r.지중no,
          r.공사명,
          ...r.monthly.flatMap(m => [m.성과, m.투입, m.손익]),
        ]),
      ])
      XLSX.utils.book_append_sheet(wb, sheet2, '월별 피벗')

      // 시트 3: 월별 합계
      const sheet3 = XLSX.utils.aoa_to_sheet([
        ['월', '성과금액(원)', '투입금액(원)', '손익금액(원)'],
        ...chartData.map((r, i) => [달이름[i], r.성과금액, r.투입금액, r.손익금액]),
      ])
      XLSX.utils.book_append_sheet(wb, sheet3, '월별 합계')

      XLSX.writeFile(wb, `매출손익_${year}.xlsx`)
      void captureServerBackedEvent('excel_exported', {
        entity_type: 'excel',
        action_type: 'export',
        export_type: 'profit_loss',
        result: 'success',
      })
    } catch {
      captureClientEvent('excel_export_failed', {
        entity_type: 'excel',
        action_type: 'export',
        export_type: 'profit_loss',
        result: 'failure',
        error_code: 'excel_write_failed',
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <button
      onClick={() => void handleExport()}
      disabled={exporting}
      className="inline-flex items-center gap-1.5 h-9 px-3 text-sm font-medium text-green-700 bg-green-50 hover:bg-green-100 border border-green-200 rounded-md transition-colors"
    >
      ⬇ 엑셀 내보내기
    </button>
  )
}
