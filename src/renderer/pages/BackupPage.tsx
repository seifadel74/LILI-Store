import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useApp } from '../AppContext'
import { api } from '../api'
import type { BackupInfo } from '@shared/types'
import { Button, Card, Table, Badge, Spinner, ConfirmDialog } from '../components/ui'
import { Database, Download, Upload } from 'lucide-react'

export default function BackupPage() {
  const { t, toast } = useApp()
  const [backups, setBackups] = useState<BackupInfo[] | null>(null)
  const [restoreTarget, setRestoreTarget] = useState<BackupInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [dbPath, setDbPath] = useState('')

  const load = () => {
    api.backup.list().then(setBackups).catch((e) => toast('error', e.message))
    api.db.path().then(setDbPath).catch(() => {})
  }
  useEffect(() => { load() }, [])

  const create = async (kind = 'manual') => {
    setBusy(true)
    try {
      const b = await api.backup.create(kind)
      toast('success', `${t('backup.created')}: ${b.filePath}`)
      load()
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const restoreFromFile = async () => {
    setBusy(true)
    try {
      const p = await api.backup.pickFile()
      if (!p) return
      const check = await api.backup.validate(p)
      if (!check.ok) { toast('error', `${t('backup.integrityFail')}: ${check.error}`); return }
      toast('info', t('backup.integrityOk'))
      if (confirm(t('backup.confirmRestore'))) {
        const res = await api.backup.restore(p)
        if (!res.ok) toast('error', res.error || 'Error')
      }
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false) }
  }

  const doRestore = async () => {
    if (!restoreTarget) return
    setBusy(true)
    try {
      const res = await api.backup.restore(restoreTarget.filePath)
      if (res.ok) toast('info', t('backup.restartNotice'))
      else toast('error', res.error || 'Error')
    } catch (e) { toast('error', (e as Error).message) } finally { setBusy(false); setRestoreTarget(null) }
  }

  const fmtSize = (b: number) => b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1024).toFixed(0)} KB`

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-slate-800">{t('backup.title')}</h1>
      <Card>
        <div className="flex flex-wrap gap-3 items-center">
          <Button onClick={() => create('manual')} disabled={busy}><Database size={16} /> {t('backup.createNow')}</Button>
          <Button variant="secondary" onClick={restoreFromFile} disabled={busy}><Upload size={16} /> {t('backup.restore')}</Button>
          <span className="text-xs text-slate-400 ms-auto">DB: {dbPath}</span>
        </div>
        <p className="text-xs text-slate-500 mt-3">{t('backup.restoreWarning')}</p>
      </Card>
      <Card title={t('backup.history')}>
        {!backups ? <Spinner /> : (
          <Table head={[t('backup.file'), t('backup.size'), t('backup.kind'), t('backup.date'), t('common.actions')]}>
            {backups.map((b) => (
              <tr key={b.id} className="border-b border-slate-100">
                <td className="px-3 py-2 font-mono text-xs max-w-72 truncate">{b.filePath}</td>
                <td className="px-3 py-2">{fmtSize(b.fileSize)}</td>
                <td className="px-3 py-2"><Badge color={b.kind === 'auto' ? 'blue' : b.kind === 'pre-migration' ? 'amber' : 'green'}>{t(`backup.${b.kind === 'pre-migration' ? 'preMigration' : b.kind}`)}</Badge></td>
                <td className="px-3 py-2 text-sm">{new Date(b.createdAt).toLocaleString()}</td>
                <td className="px-3 py-2">
                  <Button size="sm" variant="secondary" onClick={() => setRestoreTarget(b)}>{t('backup.restore')}</Button>
                </td>
              </tr>
            ))}
            {!backups.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-400">{t('common.noData')}</td></tr>}
          </Table>
        )}
      </Card>
      <ConfirmDialog open={!!restoreTarget} message={t('backup.restoreWarning')} onConfirm={doRestore} onCancel={() => setRestoreTarget(null)} danger />
    </div>
  )
}
