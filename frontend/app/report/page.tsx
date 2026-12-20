'use client'
import dynamic from 'next/dynamic'
const ReportsTabs = dynamic(() => import('@/components/ReportsTabs'), { ssr: false })
export default function Page() { return <ReportsTabs /> }
