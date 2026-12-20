'use client'
import dynamic from 'next/dynamic'
import { useRouter, useSearchParams } from 'next/navigation'
import { C } from '@/lib/theme'
import DailyReportView from '@/components/DailyReportView'
import css from './DailyReportView.module.css'

const WeeklyReport = dynamic(() => import('@/components/WeeklyReport'), { ssr: false })

const themeVars = {
  '--deep': C.surfaceDeep, '--surface': C.surface, '--line': C.border, '--muted': C.textSecondary, '--accent': C.accent,
} as React.CSSProperties

const TABS = [{ id: 'daily', label: 'DAILY' }, { id: 'weekly', label: 'WEEKLY' }] as const

// Reports page: Daily (stored snapshots, default) and Weekly (the existing report). The tab lives in the URL (?tab=weekly).
export default function ReportsTabs() {
  const router = useRouter()
  const tab = useSearchParams().get('tab') === 'weekly' ? 'weekly' : 'daily'
  return (
    <>
      <div className={css.tabs} style={themeVars} role="tablist" aria-label="Report type">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={css.tab}
            onClick={() => router.replace(t.id === 'daily' ? '/report' : `/report?tab=${t.id}`)}>{t.label}</button>
        ))}
      </div>
      {tab === 'daily' ? <DailyReportView /> : <WeeklyReport />}
    </>
  )
}
