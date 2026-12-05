import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import { Card, Table, Spinner } from '../components/ui'

export default function AuditPage() {
  const { t } = useApp()
  const [data, setData] = useState<{ rows: { id: number; username: string | null; action: string; entityType: string | null; entityId: number | null; details: string | null; createdAt: string }[]; total: number } | null>(null)

  useEffect(() => { api.audit.list({ pageSize: 200 }).then(setData).catch(() => {}) }, [])

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">{t('audit.title')}</h1>
      <Card>
        {!data ? <Spinner /> : (
          <Table head={[t('audit.time'), t('audit.user'), t('audit.action'), t('audit.entity'), t('audit.details')]}>
            {data.rows.map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="px-3 py-2 text-xs text-slate-500 whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2 text-sm">{r.username}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.action}</td>
                <td className="px-3 py-2 text-xs">{r.entityType}#{r.entityId}</td>
                <td className="px-3 py-2 text-xs text-slate-500 max-w-64 truncate">{r.details}</td>
              </tr>
            ))}
            {!data.rows.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
          </Table>
        )}
      </Card>
    </div>
  )
}
