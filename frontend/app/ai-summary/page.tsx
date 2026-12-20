'use client'
import dynamic from 'next/dynamic'
const AiSummaryView = dynamic(() => import('@/components/AiSummaryView'), { ssr: false })
export default function Page() { return <AiSummaryView /> }
