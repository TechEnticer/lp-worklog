import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3,
  BellRing,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  ClipboardList,
  Clock,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  History,
  Layers,
  LogOut,
  MapPin,
  Moon,
  Palette,
  Paperclip,
  PieChart as PieChartIcon,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  Sun,
  Tag,
  Trash2,
  User,
  Users,
  Video,
  X,
} from 'lucide-react'
import { api } from './api'
import { applyTheme } from './theme'

const STAGE_STYLE_FALLBACK = {
  observation: { color: '#3b82f6', bg: 'rgba(59,130,246,0.16)', border: 'rgba(59,130,246,0.45)', text: '#60a5fa' },
  cctv_review: { color: '#f59e0b', bg: 'rgba(245,158,11,0.16)', border: 'rgba(245,158,11,0.45)', text: '#fbbf24' },
  gathering_evidence: { color: '#f97316', bg: 'rgba(249,115,22,0.16)', border: 'rgba(249,115,22,0.45)', text: '#fb923c' },
  auror_report: { color: '#a855f7', bg: 'rgba(168,85,247,0.16)', border: 'rgba(168,85,247,0.45)', text: '#c084fc' },
  facial_recognition: { color: '#14b8a6', bg: 'rgba(20,184,166,0.16)', border: 'rgba(20,184,166,0.45)', text: '#2dd4bf' },
  closed: { color: '#64748b', bg: 'rgba(100,116,139,0.16)', border: 'rgba(100,116,139,0.4)', text: '#94a3b8' },
  auror_created_nfa: { color: '#10b981', bg: 'rgba(16,185,129,0.16)', border: 'rgba(16,185,129,0.45)', text: '#34d399' },
}

const NEXT_STAGE = {
  observation: 'cctv_review',
  cctv_review: 'gathering_evidence',
  gathering_evidence: 'auror_report',
  auror_report: 'closed',
  facial_recognition: 'closed',
}

function formatRelativeAge(isoStr, nowDate) {
  if (!isoStr) return ''
  const diffSec = Math.max(0, Math.floor((nowDate.getTime() - new Date(isoStr).getTime()) / 1000))
  if (diffSec < 60) return `${diffSec}s ago`
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  const remM = mins % 60
  if (hrs < 24) return `${hrs}h ${remM}m ago`
  const days = Math.floor(hrs / 24)
  return `${days}d ${hrs % 24}h ago`
}

function formatLiveClock(dateObj, timeZone) {
  try {
    const parts = new Intl.DateTimeFormat('en-AU', {
      timeZone: timeZone || 'Australia/Melbourne',
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    }).formatToParts(dateObj)
    const get = (t) => parts.find((p) => p.type === t)?.value || ''
    return {
      dateStr: `${get('weekday')} ${get('day')} ${get('month')} ${get('year')}`,
      timeStr: `${get('hour')}:${get('minute')}:${get('second')}`,
      tzStr: get('timeZoneName'),
    }
  } catch {
    return {
      dateStr: dateObj.toDateString(),
      timeStr: dateObj.toTimeString().slice(0, 8),
      tzStr: '',
    }
  }
}

function CctvAurorPieChart({ stats, onSelectFilter }) {
  const [hovered, setHovered] = useState(null)
  const slices = [
    {
      id: 'cctv_review',
      label: 'CCTV Reviews Pending',
      value: Number(stats.reviews_pending || 0),
      color: '#f59e0b',
    },
    {
      id: 'auror_report',
      label: 'Auror Reports Pending',
      value: Number(stats.auror_pending || 0),
      color: '#a855f7',
    },
    {
      id: 'auror_submitted',
      label: 'Auror Created (NFA)',
      value: Number(stats.auror_submitted || 0),
      color: '#10b981',
    },
  ]

  const total = slices.reduce((sum, s) => sum + s.value, 0)
  const radius = 52
  const circumference = 2 * Math.PI * radius
  let cumulative = 0

  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-sm flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <PieChartIcon className="h-4 w-4 text-primary" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            CCTV Review &amp; Auror Split
          </h3>
        </div>
        <span className="font-mono text-[11px] text-muted-foreground">{total} total</span>
      </div>

      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-5">
        <div className="relative h-36 w-36 shrink-0">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="transparent"
              stroke="currentColor"
              strokeOpacity="0.1"
              strokeWidth="20"
            />
            {total > 0 &&
              slices.map((slice) => {
                if (slice.value <= 0) return null
                const fraction = slice.value / total
                const dash = fraction * circumference
                const offset = -cumulative * circumference
                cumulative += fraction
                const isHov = hovered === slice.id
                return (
                  <circle
                    key={slice.id}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="transparent"
                    stroke={slice.color}
                    strokeWidth={isHov ? 24 : 20}
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHovered(slice.id)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelectFilter(slice.id)}
                  />
                )
              })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-bold leading-none">
              {hovered ? slices.find((s) => s.id === hovered)?.value ?? total : total}
            </span>
            <span className="mt-1 text-[10px] text-muted-foreground px-2">
              {hovered
                ? slices.find((s) => s.id === hovered)?.label.split(' ')[0]
                : 'Reviews + Auror'}
            </span>
          </div>
        </div>

        <div className="flex-1 min-w-[170px] space-y-2">
          {slices.map((slice) => {
            const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0
            return (
              <button
                key={slice.id}
                type="button"
                onMouseEnter={() => setHovered(slice.id)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelectFilter(slice.id)}
                className={`w-full flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                  hovered === slice.id
                    ? 'border-primary/60 bg-accent/60'
                    : 'border-border/70 bg-background/40 hover:bg-accent/40'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate font-medium text-foreground">{slice.label}</span>
                </span>
                <span className="font-mono text-xs shrink-0">
                  <strong>{slice.value}</strong>{' '}
                  <span className="text-muted-foreground">({pct}%)</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function AllMetricsGraph({ stats, onSelectFilter, onSelectToday }) {
  const [chartMode, setChartMode] = useState('metrics')

  const metricBars = [
    {
      id: 'today',
      label: 'Observations (Today)',
      value: Number(stats.observations_today || 0),
      color: '#3b82f6',
      onClick: onSelectToday,
    },
    {
      id: 'observation',
      label: '1. Observation (Open)',
      value: Number(stats.observation_pending || 0),
      color: '#60a5fa',
      onClick: () => onSelectFilter('observation'),
    },
    {
      id: 'cctv_review',
      label: '2. CCTV Reviews Pending',
      value: Number(stats.reviews_pending || 0),
      color: '#f59e0b',
      onClick: () => onSelectFilter('cctv_review'),
    },
    {
      id: 'gathering_evidence',
      label: '3. Gathering Evidence',
      value: Number(stats.evidence_pending || 0),
      color: '#f97316',
      onClick: () => onSelectFilter('gathering_evidence'),
    },
    {
      id: 'auror_report',
      label: '4. Auror Reports Pending',
      value: Number(stats.auror_pending || 0),
      color: '#a855f7',
      onClick: () => onSelectFilter('auror_report'),
    },
    {
      id: 'facial_recognition',
      label: '5. FR Report [TBA]',
      value: Number(stats.fr_pending || 0),
      color: '#14b8a6',
      onClick: () => onSelectFilter('facial_recognition'),
    },
    {
      id: 'auror_submitted',
      label: 'Auror Created (NFA)',
      value: Number(stats.auror_submitted || 0),
      color: '#10b981',
      onClick: () => onSelectFilter('auror_submitted'),
    },
    {
      id: 'closed_no_auror',
      label: 'Closed / NFA (No Auror)',
      value: Number(stats.closed_no_auror ?? stats.closed_total ?? 0),
      color: '#64748b',
      onClick: () => onSelectFilter('closed_no_auror'),
    },
  ]

  const maxMetric = Math.max(1, ...metricBars.map((b) => b.value))
  const series = stats.daily_series || []
  const maxDay = Math.max(1, ...series.map((d) => Number(d.observations || 0)))

  return (
    <div className="rounded-lg border border-border bg-card p-4 shadow-sm flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-primary" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {chartMode === 'metrics' ? 'All Pipeline Metrics' : 'Last 7 Active Shifts'}
          </h3>
        </div>
        <div className="inline-flex rounded-md border border-border bg-background p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setChartMode('metrics')}
            className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
              chartMode === 'metrics' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            All Metrics
          </button>
          <button
            type="button"
            onClick={() => setChartMode('trend')}
            className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
              chartMode === 'trend' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Shift Trend
          </button>
        </div>
      </div>

      {chartMode === 'metrics' ? (
        <div className="space-y-1.5">
          {metricBars.map((bar) => {
            const widthPct = bar.value > 0 ? Math.max(4, Math.round((bar.value / maxMetric) * 100)) : 0
            return (
              <button
                key={bar.id}
                type="button"
                onClick={bar.onClick}
                className="w-full grid grid-cols-[155px_1fr_36px] items-center gap-2 text-left text-xs rounded px-1 py-0.5 hover:bg-accent/40 transition cursor-pointer"
              >
                <span className="truncate text-muted-foreground font-medium">{bar.label}</span>
                <div className="h-3.5 w-full rounded-full bg-muted/60 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${widthPct}%`, backgroundColor: bar.color }}
                  />
                </div>
                <span className="font-mono text-right font-semibold text-foreground">{bar.value}</span>
              </button>
            )
          })}
        </div>
      ) : series.length === 0 ? (
        <div className="py-10 text-center text-xs text-muted-foreground">No shift history yet.</div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4 px-1">
            {series.map((d) => {
              const obsH = Math.round((d.observations / maxDay) * 100)
              const aurorH = Math.round((d.auror_submitted / maxDay) * 100)
              const openH = Math.round((d.open_count / maxDay) * 100)
              const shortDate = d.shift_date.slice(5)
              return (
                <div key={d.shift_date} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="font-mono text-[10px] text-muted-foreground">{d.observations}</span>
                  <div className="w-full flex items-end justify-center gap-0.5 h-24">
                    <div
                      className="w-2.5 rounded-t bg-blue-500 transition-all"
                      style={{ height: `${Math.max(d.observations > 0 ? 6 : 0, obsH)}%` }}
                      title={`${d.shift_date}: ${d.observations} observations`}
                    />
                    <div
                      className="w-2.5 rounded-t bg-emerald-500 transition-all"
                      style={{ height: `${Math.max(d.auror_submitted > 0 ? 6 : 0, aurorH)}%` }}
                      title={`${d.shift_date}: ${d.auror_submitted} Auror submitted`}
                    />
                    <div
                      className="w-2.5 rounded-t bg-amber-500 transition-all"
                      style={{ height: `${Math.max(d.open_count > 0 ? 6 : 0, openH)}%` }}
                      title={`${d.shift_date}: ${d.open_count} still open`}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">{shortDate}</span>
                </div>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] text-muted-foreground pt-1 border-t border-border/50">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-blue-500" /> Observations
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Auror Submitted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Still Open
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

function StagePill({ stageId, stages, aurorSubmitted = false }) {
  if (stageId === 'closed' && aurorSubmitted) {
    const st = STAGE_STYLE_FALLBACK.auror_created_nfa
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-tight border"
        style={{
          backgroundColor: st.bg,
          borderColor: st.border,
          color: st.text,
        }}
      >
        <FileCheck2 className="h-3 w-3" />
        Auror Created (NFA)
      </span>
    )
  }
  const meta = stages.find((s) => s.id === stageId)
  const st = STAGE_STYLE_FALLBACK[stageId] || STAGE_STYLE_FALLBACK.observation
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-tight border"
      style={{
        backgroundColor: meta?.badge_bg || st.bg,
        borderColor: meta?.badge_border || st.border,
        color: meta?.badge_text || st.text,
      }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta?.color || st.color }} />
      {meta?.short_label || stageId}
    </span>
  )
}

function IncidentCard({
  inc,
  stages,
  operator,
  onRefresh,
  onAskJeffAbout,
  onPreviewImage,
}) {
  const [expanded, setExpanded] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [aurorInput, setAurorInput] = useState(inc.auror_ref || '')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  const isAurorSubmitted = Boolean(inc.auror_submitted || inc.auror_ref)
  const stageMeta = stages.find((s) => s.id === inc.stage)
  const borderColor =
    inc.stage === 'closed' && isAurorSubmitted
      ? STAGE_STYLE_FALLBACK.auror_created_nfa.color
      : stageMeta?.color || STAGE_STYLE_FALLBACK[inc.stage]?.color || '#3b82f6'
  const nextId = NEXT_STAGE[inc.stage]
  const nextMeta = stages.find((s) => s.id === nextId)

  async function moveStage(targetStage, customNote = '') {
    setBusy(true)
    try {
      const payload = {
        stage: targetStage,
        operator,
        update_note: customNote || undefined,
      }
      if (aurorInput.trim() !== (inc.auror_ref || '')) {
        payload.auror_ref = aurorInput.trim()
      }
      await api.updateIncident(inc.id, payload)
      await onRefresh()
    } finally {
      setBusy(false)
    }
  }

  async function submitAurorCreated() {
    setBusy(true)
    try {
      const ref = aurorInput.trim()
      await api.updateIncident(inc.id, {
        stage: 'closed',
        auror_submitted: true,
        auror_ref: ref || undefined,
        operator,
        update_note: ref ? `Auror report ${ref} created — closed (NFA)` : 'Auror report created — closed (NFA)',
      })
      await onRefresh()
    } finally {
      setBusy(false)
    }
  }

  async function submitNote(e) {
    e.preventDefault()
    if (!noteText.trim() && aurorInput.trim() === (inc.auror_ref || '')) return
    setBusy(true)
    try {
      await api.addNote(inc.id, {
        note: noteText.trim() || `Updated Auror Ref: ${aurorInput.trim()}`,
        auror_ref: aurorInput.trim(),
        operator,
      })
      setNoteText('')
      await onRefresh()
    } finally {
      setBusy(false)
    }
  }

  async function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true)
    try {
      await api.uploadAttachment(inc.id, file, file.name, operator)
      await onRefresh()
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }

  return (
    <div
      className="rounded-lg border border-border bg-card text-card-foreground shadow-sm transition-all"
      style={{ borderLeftWidth: '5px', borderLeftColor: borderColor }}
    >
      <div className="p-4 space-y-3">
        {/* Top Meta Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">#{inc.id}</span>
            <StagePill stageId={inc.stage} stages={stages} aurorSubmitted={isAurorSubmitted} />
            {inc.floor && (
              <span className="inline-flex items-center rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                {inc.floor}
              </span>
            )}
            {inc.area && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground/90">
                <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                {inc.area}
              </span>
            )}
            {inc.auror_ref && (
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-medium border ${
                  inc.stage === 'closed'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-purple-500/15 border-purple-500/40 text-purple-300'
                }`}
              >
                Auror: {inc.auror_ref}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-mono">
              <Clock className="h-3.5 w-3.5" />
              {inc.event_time_display}
              {inc.time_approx ? ' (approx.)' : ''}
            </span>
          </div>
        </div>

        {/* Observation */}
        <div className="text-sm leading-relaxed whitespace-pre-wrap">{inc.observation}</div>

        {/* Item Chips */}
        {inc.item_details?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {inc.item_details.map((item, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/50 px-2.5 py-1.5 text-xs"
              >
                <Tag className="h-3.5 w-3.5 text-primary" />
                <span className="font-medium">{item.name || item.brand || 'Item'}</span>
                {item.dj_style && <span className="font-mono text-muted-foreground">Style {item.dj_style}</span>}
                {item.barcode && <span className="font-mono text-muted-foreground">EAN {item.barcode}</span>}
                {item.price && <span className="font-semibold text-emerald-400">{item.price}</span>}
              </div>
            ))}
          </div>
        )}

        {/* Actions / Outcome / Notes */}
        {(inc.actions_taken || inc.outcome || inc.notes) && (
          <div className="grid gap-1.5 rounded-md bg-muted/35 p-3 text-xs border border-border/60">
            {inc.actions_taken && (
              <div>
                <span className="font-semibold text-muted-foreground">Actions: </span>
                <span className="whitespace-pre-wrap">{inc.actions_taken}</span>
              </div>
            )}
            {inc.outcome && (
              <div>
                <span className="font-semibold text-muted-foreground">Outcome: </span>
                <span className="whitespace-pre-wrap">{inc.outcome}</span>
              </div>
            )}
            {inc.notes && (
              <div>
                <span className="font-semibold text-muted-foreground">Notes: </span>
                <span className="whitespace-pre-wrap">{inc.notes}</span>
              </div>
            )}
          </div>
        )}

        {/* Attachments */}
        {inc.attachments?.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {inc.attachments.map((att, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onPreviewImage(att.url)}
                className="group relative overflow-hidden rounded-md border border-border bg-muted"
                title={att.caption || att.filename}
              >
                <img src={att.url} alt={att.caption || 'attachment'} className="h-16 w-16 object-cover transition group-hover:scale-105" />
              </button>
            ))}
          </div>
        )}

        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {inc.stage !== 'closed' && (
              <div className="inline-flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  value={aurorInput}
                  onChange={(e) => setAurorInput(e.target.value)}
                  placeholder="Auror Ref (optional)"
                  className="w-32 rounded-md border border-input bg-background px-2 py-1 font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitAurorCreated}
                  title="Log Auror report statistics and close incident as NFA"
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  <FileCheck2 className="h-3.5 w-3.5" />
                  Auror Created (NFA)
                </button>
              </div>
            )}

            {nextMeta && inc.stage !== 'closed' && nextId !== 'closed' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => moveStage(nextId)}
                className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                Move to {nextMeta.label}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}

            <select
              disabled={busy}
              value={inc.stage}
              onChange={(e) => moveStage(e.target.value)}
              className="rounded-md border border-input bg-background px-2 py-1.5 text-xs text-foreground"
              aria-label="Change stage"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.short_label}
                </option>
              ))}
            </select>

            {inc.stage !== 'closed' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => moveStage('closed', 'Marked Closed / NFA (no Auror)')}
                title="Close without creating an Auror report"
                className="inline-flex items-center gap-1 rounded-md border border-slate-500/40 bg-slate-500/15 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-500/25 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Close / NFA
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Updated by <strong className="text-foreground">{inc.updated_by}</strong></span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-accent cursor-pointer"
              title="Attach photo"
            >
              <Camera className="h-3.5 w-3.5" />
              Photo
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            <button
              type="button"
              onClick={() => onAskJeffAbout(inc)}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 hover:bg-accent cursor-pointer"
            >
              <Bot className="h-3.5 w-3.5 text-primary" />
              Ask Jeff
            </button>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="rounded-md border border-border px-2 py-1 hover:bg-accent cursor-pointer"
            >
              {expanded ? 'Hide Log' : `Updates (${inc.updates?.length || 0})`}
            </button>
          </div>
        </div>

        {/* Inline Note + Audit Trail */}
        {expanded && (
          <div className="space-y-3 pt-2 border-t border-border/60">
            <form onSubmit={submitNote} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder={`Add follow-up note as ${operator}...`}
                className="flex-1 min-w-[200px] rounded-md border border-input bg-background px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={aurorInput}
                onChange={(e) => setAurorInput(e.target.value)}
                placeholder="Auror Ref (auto-closes NFA)"
                className="w-48 rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground hover:opacity-90 cursor-pointer"
              >
                Save Update
              </button>
            </form>

            {inc.updates?.length > 0 && (
              <div className="space-y-1.5 text-xs">
                {inc.updates.map((u) => (
                  <div key={u.id} className="flex flex-wrap items-baseline gap-2 text-muted-foreground">
                    <span className="font-mono text-[11px]">{u.update_time}</span>
                    <span className="font-semibold text-foreground">{u.operator}</span>
                    {u.from_stage && u.to_stage && u.from_stage !== u.to_stage && (
                      <span className="font-mono text-[11px] text-primary">
                        [{u.from_stage} -&gt; {u.to_stage}]
                      </span>
                    )}
                    <span className="text-foreground/90">{u.note}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function App() {
  const [boot, setBoot] = useState(null)
  const [loading, setLoading] = useState(true)
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')

  const [mode, setMode] = useState(() => localStorage.getItem('lp_theme_mode') || 'dark')
  const [operator, setOperator] = useState(() => localStorage.getItem('lp_operator') || 'Steve')
  const [customOperator, setCustomOperator] = useState('')

  const [tab, setTab] = useState('board')
  const [stageFilter, setStageFilter] = useState('open')
  const [floorFilter, setFloorFilter] = useState('all')
  const [incidents, setIncidents] = useState([])
  const [stageCounts, setStageCounts] = useState({})
  const [stats, setStats] = useState({
    today: '',
    observations_today: 0,
    observation_pending: 0,
    reviews_pending: 0,
    evidence_pending: 0,
    auror_pending: 0,
    fr_pending: 0,
    open_total: 0,
    closed_total: 0,
    closed_no_auror: 0,
    total_incidents: 0,
    auror_submitted: 0,
    auror_submitted_today: 0,
    last_observation: null,
    online_users: [],
    daily_series: [],
  })
  const [clientId] = useState(() => {
    const existing = localStorage.getItem('lp_client_id')
    if (existing) return existing
    const created =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `lp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem('lp_client_id', created)
    return created
  })
  const [showCharts, setShowCharts] = useState(() => localStorage.getItem('lp_show_charts') !== 'false')
  const [nowTick, setNowTick] = useState(() => new Date())
  const [livePopup, setLivePopup] = useState(null)
  const lastSeenObsIdRef = useRef(null)
  const [timelineDate, setTimelineDate] = useState('')
  const [reportableOnly, setReportableOnly] = useState(false)

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])

  const [summaryDate, setSummaryDate] = useState('')
  const [summaryText, setSummaryText] = useState('')
  const [copiedSummary, setCopiedSummary] = useState(false)

  // Manual Quick Entry modal
  const [showNewModal, setShowNewModal] = useState(false)
  const [newForm, setNewForm] = useState({
    floor: '',
    area: '',
    stage: 'observation',
    observation: '',
    actions_taken: '',
    auror_ref: '',
    auror_submitted: false,
  })

  // Ask / Tell Jeff hook
  const [jeffOpen, setJeffOpen] = useState(false)
  const [jeffMessages, setJeffMessages] = useState([])
  const [jeffShowHistory, setJeffShowHistory] = useState(false)
  const [jeffInput, setJeffInput] = useState('')
  const [jeffImage, setJeffImage] = useState(null)
  const [jeffLinkedId, setJeffLinkedId] = useState(null)
  const [jeffBusy, setJeffBusy] = useState(false)
  const jeffFileRef = useRef(null)
  const jeffEndRef = useRef(null)

  // Settings
  const [tweakUrl, setTweakUrl] = useState('')
  const [themeStatus, setThemeStatus] = useState('')
  const [storeForm, setStoreForm] = useState({
    store_name: '',
    store_code: '',
    floors: '',
    operators: '',
    floor_map: '',
  })
  const [storeStatus, setStoreStatus] = useState('')
  const [previewUrl, setPreviewUrl] = useState(null)

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await api.bootstrap()
      setBoot(data)
      if (data.stats) {
        setStats(data.stats)
        if (data.stats.last_observation?.id && lastSeenObsIdRef.current === null) {
          lastSeenObsIdRef.current = data.stats.last_observation.id
        }
      }
      if (data.active_theme) {
        applyTheme(data.active_theme, mode)
      }
      if (!timelineDate) setTimelineDate(data.today)
      if (!summaryDate) setSummaryDate(data.today)
      setStoreForm({
        store_name: data.store_config?.store_name || '',
        store_code: data.store_config?.store_code || '',
        floors: (data.store_config?.floors || []).join(', '),
        operators: (data.store_config?.operators || []).join(', '),
        floor_map: data.store_config?.floor_map || '',
      })
    } finally {
      setLoading(false)
    }
  }, [mode, timelineDate, summaryDate])

  useEffect(() => {
    loadBootstrap()
  }, [loadBootstrap])

  useEffect(() => {
    localStorage.setItem('lp_theme_mode', mode)
    if (boot?.active_theme) applyTheme(boot.active_theme, mode)
  }, [mode, boot?.active_theme])

  useEffect(() => {
    localStorage.setItem('lp_operator', operator)
  }, [operator])

  const loadBoard = useCallback(async () => {
    if (!boot?.authenticated) return
    const params = { floor: floorFilter, limit: 200 }
    if (stageFilter === 'open') {
      params.open_only = true
    } else if (stageFilter === 'auror_submitted') {
      params.auror_submitted = true
    } else if (stageFilter !== 'all') {
      params.stage = stageFilter
    }
    const res = await api.listIncidents(params)
    setIncidents(res.incidents)
    setStageCounts(res.stage_counts || {})
    if (res.stats) {
      const latest = res.stats.last_observation
      if (latest?.id) {
        if (lastSeenObsIdRef.current !== null && latest.id > lastSeenObsIdRef.current) {
          setLivePopup(latest)
        }
        lastSeenObsIdRef.current = latest.id
      }
      setStats(res.stats)
    }
  }, [boot?.authenticated, stageFilter, floorFilter])

  const loadTimeline = useCallback(async () => {
    if (!boot?.authenticated || !timelineDate) return
    const res = await api.listIncidents({
      shift_date: timelineDate,
      reportable_only: reportableOnly,
      limit: 300,
    })
    setIncidents(res.incidents)
    setStageCounts(res.stage_counts || {})
    if (res.stats) {
      const latest = res.stats.last_observation
      if (latest?.id) {
        if (lastSeenObsIdRef.current !== null && latest.id > lastSeenObsIdRef.current) {
          setLivePopup(latest)
        }
        lastSeenObsIdRef.current = latest.id
      }
      setStats(res.stats)
    }
  }, [boot?.authenticated, timelineDate, reportableOnly])

  const loadSummary = useCallback(async () => {
    if (!boot?.authenticated || !summaryDate) return
    const res = await api.getSummary(summaryDate)
    setSummaryText(res.summary)
  }, [boot?.authenticated, summaryDate])

  const loadJeff = useCallback(async (overrideHistory, overrideOperator) => {
    if (!boot?.authenticated) return
    const showHist = typeof overrideHistory === 'boolean' ? overrideHistory : jeffShowHistory
    const activeOp = overrideOperator || operator
    const res = await api.listJeffMessages(showHist, activeOp)
    setJeffMessages(res.messages || [])
  }, [boot?.authenticated, jeffShowHistory, operator])

  async function handleClearJeff() {
    await api.clearJeffMessages(operator)
    setJeffShowHistory(false)
    await loadJeff(false)
  }

  useEffect(() => {
    if (!boot?.authenticated) return
    if (tab === 'board') loadBoard()
    if (tab === 'timeline') loadTimeline()
    if (tab === 'summary') loadSummary()
  }, [boot?.authenticated, tab, loadBoard, loadTimeline, loadSummary])

  useEffect(() => {
    if (boot?.authenticated && jeffOpen) {
      loadJeff()
    }
  }, [boot?.authenticated, jeffOpen, loadJeff])

  useEffect(() => {
    jeffEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [jeffMessages, jeffBusy])

  // 1-second realtime clock tick
  useEffect(() => {
    const t = setInterval(() => setNowTick(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // Auto-dismiss live observation popup after 30s
  useEffect(() => {
    if (!livePopup) return
    const t = setTimeout(() => setLivePopup(null), 30000)
    return () => clearTimeout(t)
  }, [livePopup])

  // Operator presence heartbeat (Who's Online)
  useEffect(() => {
    if (!boot?.authenticated) return
    let cancelled = false

    const beat = async () => {
      try {
        const res = await api.presenceHeartbeat({
          client_id: clientId,
          operator,
          current_tab: tab,
        })
        if (!cancelled && res?.online_users) {
          setStats((prev) => ({ ...prev, online_users: res.online_users }))
        }
      } catch {
        // ignore transient network errors
      }
    }

    beat()
    const timer = setInterval(beat, 15000)

    const onUnload = () => {
      try {
        const blob = new Blob([JSON.stringify({ client_id: clientId })], { type: 'application/json' })
        navigator.sendBeacon('api/presence/offline', blob)
      } catch {
        // ignore
      }
    }
    window.addEventListener('beforeunload', onUnload)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [boot?.authenticated, clientId, operator, tab])

  // Auto-refresh Intelligence Board every 6s so new Telegram/office observations pop up live
  useEffect(() => {
    if (!boot?.authenticated) return
    const id = setInterval(() => {
      if (tab === 'board') loadBoard()
      if (tab === 'timeline') loadTimeline()
    }, 6000)
    return () => clearInterval(id)
  }, [boot?.authenticated, tab, loadBoard, loadTimeline])

  async function handleLogin(e) {
    e.preventDefault()
    setLoginError('')
    try {
      await api.login(password)
      setPassword('')
      await loadBootstrap()
    } catch (err) {
      setLoginError(err.message || 'Login failed')
    }
  }

  async function handleCreateManual(e) {
    e.preventDefault()
    if (!newForm.observation.trim()) return
    await api.createIncident({
      ...newForm,
      operator,
      source: 'web',
    })
    setNewForm({ floor: '', area: '', stage: 'observation', observation: '', actions_taken: '', auror_ref: '', auror_submitted: false })
    setShowNewModal(false)
    if (tab === 'timeline') await loadTimeline()
    else await loadBoard()
  }

  async function handleSendJeff(e) {
    e.preventDefault()
    if (!jeffInput.trim() && !jeffImage) return
    const msg = jeffInput.trim()
    const img = jeffImage
    const linked = jeffLinkedId
    setJeffInput('')
    setJeffImage(null)
    setJeffBusy(true)
    setJeffOpen(true)

    setJeffMessages((prev) => [
      ...prev,
      {
        id: `local-${Date.now()}`,
        operator,
        role: 'user',
        content: msg || '[Image uploaded]',
        linked_incident_id: linked,
        attachments: [],
        created_at: 'sending...',
      },
    ])

    try {
      await api.sendToJeff({
        message: msg,
        operator,
        linkedIncidentId: linked,
        imageFile: img,
      })
      setJeffLinkedId(null)
      await loadJeff()
      if (tab === 'board') await loadBoard()
      if (tab === 'timeline') await loadTimeline()
    } finally {
      setJeffBusy(false)
    }
  }

  async function runSearch(e) {
    e?.preventDefault()
    const res = await api.listIncidents({ q: searchQuery, floor: floorFilter, limit: 150 })
    setSearchResults(res.incidents)
  }

  async function handleThemeImport(e) {
    e.preventDefault()
    setThemeStatus('Fetching tweakcn theme...')
    try {
      const res = await api.importTheme(tweakUrl)
      setBoot((prev) => ({
        ...prev,
        active_theme: res.active_theme,
        theme_presets: res.theme_presets,
      }))
      applyTheme(res.active_theme, mode)
      setTweakUrl('')
      setThemeStatus(`Applied "${res.active_theme.name}"`)
    } catch (err) {
      setThemeStatus(`Error: ${err.message}`)
    }
  }

  async function handleActivatePreset(name) {
    const res = await api.activateTheme(name)
    setBoot((prev) => ({ ...prev, active_theme: res.active_theme }))
    applyTheme(res.active_theme, mode)
    setThemeStatus(`Switched to "${res.active_theme.name}"`)
  }

  async function handleSaveStore(e) {
    e.preventDefault()
    const payload = {
      store_name: storeForm.store_name.trim(),
      store_code: storeForm.store_code.trim(),
      timezone: boot?.store_config?.timezone || 'Australia/Melbourne',
      floors: storeForm.floors.split(',').map((s) => s.trim()).filter(Boolean),
      operators: storeForm.operators.split(',').map((s) => s.trim()).filter(Boolean),
      floor_map: storeForm.floor_map.trim(),
    }
    const res = await api.updateStoreConfig(payload)
    setBoot((prev) => ({ ...prev, store_config: res.store_config }))
    setStoreStatus('Saved store settings')
    setTimeout(() => setStoreStatus(''), 2500)
  }

  const openCount = useMemo(() => {
    return Object.entries(stageCounts)
      .filter(([k]) => k !== 'closed')
      .reduce((acc, [, v]) => acc + Number(v || 0), 0)
  }, [stageCounts])

  if (loading || !boot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="text-sm text-muted-foreground">Loading LP Work Log...</div>
      </div>
    )
  }

  const stages = boot.stages || []
  const storeCfg = boot.store_config || {}
  const operatorsList = storeCfg.operators || ['Steve']
  const floorsList = storeCfg.floors || ['L1', 'G', 'LG']

  if (!boot.authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold">{storeCfg.store_name || 'LP Work Log'}</h1>
              <p className="text-xs text-muted-foreground">
                Store {storeCfg.store_code || '3206'} · Loss Prevention Office
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Who are you?</label>
              <select
                value={operatorsList.includes(operator) ? operator : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') setOperator(e.target.value)
                }}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {operatorsList.map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">Office Password</label>
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter shared office password"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>

            {loginError && <p className="text-xs text-destructive">{loginError}</p>}
          </div>

          <button
            type="submit"
            className="w-full rounded-md bg-primary py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            Sign In to Intelligence Board
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Shield className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm">{storeCfg.store_name}</span>
                <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-secondary-foreground">
                  {storeCfg.store_code}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">LP Intelligence Board &amp; Shift Log</p>
            </div>
          </div>

          {/* Nav Tabs */}
          <nav className="flex flex-wrap items-center gap-1">
            {[
              { id: 'board', label: `Intelligence Board (${openCount})`, icon: Layers },
              { id: 'timeline', label: 'Timeline', icon: History },
              { id: 'summary', label: 'EOD Summary', icon: FileText },
              { id: 'search', label: 'Search', icon: Search },
              { id: 'settings', label: 'Settings', icon: Settings },
            ].map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              )
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs">
              <User className="h-3.5 w-3.5 text-primary" />
              <select
                value={operatorsList.includes(operator) ? operator : '__other__'}
                onChange={(e) => {
                  if (e.target.value !== '__other__') setOperator(e.target.value)
                }}
                className="bg-transparent text-xs font-medium focus:outline-none"
                title="Active Operator"
              >
                {operatorsList.map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
                {!operatorsList.includes(operator) && <option value="__other__">{operator}</option>}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setJeffOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold border cursor-pointer ${
                jeffOpen
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-secondary text-secondary-foreground border-border hover:opacity-90'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              Ask Jeff
            </button>

            <button
              type="button"
              onClick={() => setMode((m) => (m === 'dark' ? 'light' : 'dark'))}
              className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-accent cursor-pointer"
              title="Toggle light/dark"
            >
              {mode === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  await api.presenceOffline(clientId)
                } catch {
                  // ignore
                }
                await api.logout()
                await loadBootstrap()
              }}
              className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-accent cursor-pointer"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content + Jeff Drawer */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-4 px-4 py-5">
        <main className="flex-1 min-w-0 space-y-4">
          {/* Realtime Clock & Last Observation Strip */}
          {(tab === 'board' || tab === 'timeline') && (() => {
            const clock = formatLiveClock(nowTick, storeCfg.timezone)
            const lastObs = stats.last_observation
            return (
              <section
                aria-label="Realtime clock and last observation"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card/90 px-3.5 py-2.5 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="relative flex h-2.5 w-2.5 shrink-0" title="Live polling active">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                  </span>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-base font-bold tracking-tight tabular-nums text-foreground">
                      {clock.timeStr}
                    </span>
                    <span className="font-mono text-xs text-primary font-semibold">{clock.tzStr}</span>
                    <span className="text-xs text-muted-foreground">· {clock.dateStr}</span>
                  </div>
                </div>

                {lastObs ? (
                  <button
                    type="button"
                    onClick={() => setLivePopup(lastObs)}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-border/80 bg-background/60 px-2.5 py-1 text-xs hover:bg-accent/50 transition cursor-pointer max-w-full"
                    title="Click to pop up latest observation"
                  >
                    <BellRing className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span className="text-muted-foreground">Last observation:</span>
                    <span className="font-mono font-semibold text-foreground">{lastObs.event_time_display}</span>
                    <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] text-primary">
                      {formatRelativeAge(lastObs.event_time, nowTick)}
                    </span>
                    {(lastObs.floor || lastObs.area) && (
                      <span className="text-muted-foreground truncate max-w-[180px]">
                        {[lastObs.floor, lastObs.area].filter(Boolean).join(' · ')}
                      </span>
                    )}
                  </button>
                ) : (
                  <span className="text-xs text-muted-foreground">No observations recorded yet.</span>
                )}
              </section>
            )
          })()}

          {/* Who's Online Panel */}
          {(tab === 'board' || tab === 'timeline') && (() => {
            const onlineList = stats.online_users || []
            const tabLabel = {
              board: 'Intelligence Board',
              timeline: 'Timeline',
              summary: 'EOD Summary',
              search: 'Search',
              settings: 'Settings',
            }
            return (
              <section
                aria-label="Who is online"
                className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border bg-card/75 px-3.5 py-2 shadow-sm"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground shrink-0">
                  <Users className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Who&apos;s Online</span>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-400">
                    {onlineList.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 flex-1">
                  {onlineList.length === 0 ? (
                    <span className="text-xs text-muted-foreground">Connecting presence...</span>
                  ) : (
                    onlineList.map((u) => {
                      const isSelf = u.client_id === clientId
                      return (
                        <div
                          key={u.client_id}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                            isSelf
                              ? 'border-primary/45 bg-primary/10 text-foreground'
                              : 'border-border bg-background/70 text-foreground/90'
                          }`}
                          title={`Active on ${tabLabel[u.current_tab] || u.current_tab} · ${u.device} · Last ping ${u.last_seen_display}`}
                        >
                          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                          <span className="font-semibold">
                            {u.operator}
                            {isSelf ? ' (You)' : ''}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            · {tabLabel[u.current_tab] || u.current_tab}
                          </span>
                          <span className="hidden sm:inline text-[11px] text-muted-foreground/80">
                            · {u.device}
                          </span>
                        </div>
                      )
                    })
                  )}
                </div>
              </section>
            )
          })()}

          {/* Quick Input -> Jeff Bar (visible on Board & Timeline) */}
          {(tab === 'board' || tab === 'timeline') && (
            <form
              onSubmit={handleSendJeff}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-2.5 shadow-sm"
            >
              <Bot className="h-4 w-4 text-primary ml-1 shrink-0" />
              <input
                type="text"
                value={jeffInput}
                onChange={(e) => setJeffInput(e.target.value)}
                placeholder={`Tell Jeff a note, ask for a barcode/Auror check, or update an incident (as ${operator})...`}
                className="flex-1 min-w-[220px] bg-transparent px-2 py-1 text-sm focus:outline-none"
              />
              {jeffImage && (
                <span className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-1 text-xs">
                  <Paperclip className="h-3 w-3" />
                  {jeffImage.name}
                  <button type="button" onClick={() => setJeffImage(null)} className="ml-1 hover:text-destructive cursor-pointer">
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
              <input
                ref={jeffFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setJeffImage(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => jeffFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-accent cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                Photo
              </button>
              <button
                type="submit"
                disabled={jeffBusy || (!jeffInput.trim() && !jeffImage)}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {jeffBusy ? 'Sending...' : 'Send to Jeff'}
              </button>
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary/50 px-2.5 py-1.5 text-xs font-medium hover:bg-accent cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Manual Entry
              </button>
            </form>
          )}

          {/* Running Daily Stats Panel */}
          {(tab === 'board' || tab === 'timeline') && (
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Running daily stats">
              <button
                type="button"
                onClick={() => {
                  if (stats.today) setTimelineDate(stats.today)
                  setTab('timeline')
                }}
                className="group rounded-lg border border-border bg-card p-3.5 text-left shadow-sm transition hover:border-blue-500/60 cursor-pointer"
                style={{ borderTopWidth: '3px', borderTopColor: '#3b82f6' }}
              >
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Observations Logged (today)</span>
                  <Eye className="h-4 w-4 text-blue-400" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {stats.observations_today}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {stats.today || boot.today}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('board')
                  setStageFilter('cctv_review')
                }}
                className={`group rounded-lg border bg-card p-3.5 text-left shadow-sm transition hover:border-amber-500/60 cursor-pointer ${
                  tab === 'board' && stageFilter === 'cctv_review' ? 'border-amber-500/70 ring-1 ring-amber-500/30' : 'border-border'
                }`}
                style={{ borderTopWidth: '3px', borderTopColor: '#f59e0b' }}
              >
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Reviews Pending (all)</span>
                  <Video className="h-4 w-4 text-amber-400" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {stats.reviews_pending}
                  </span>
                  <span className="text-[11px] text-amber-400/90">CCTV queue</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('board')
                  setStageFilter('auror_report')
                }}
                className={`group rounded-lg border bg-card p-3.5 text-left shadow-sm transition hover:border-purple-500/60 cursor-pointer ${
                  tab === 'board' && stageFilter === 'auror_report' ? 'border-purple-500/70 ring-1 ring-purple-500/30' : 'border-border'
                }`}
                style={{ borderTopWidth: '3px', borderTopColor: '#a855f7' }}
              >
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Auror Reports Pending (all)</span>
                  <ClipboardList className="h-4 w-4 text-purple-400" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {stats.auror_pending}
                  </span>
                  <span className="text-[11px] text-purple-400/90">Need lodging</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('board')
                  setStageFilter('auror_submitted')
                }}
                className={`group rounded-lg border bg-card p-3.5 text-left shadow-sm transition hover:border-emerald-500/60 cursor-pointer ${
                  tab === 'board' && stageFilter === 'auror_submitted' ? 'border-emerald-500/70 ring-1 ring-emerald-500/30' : 'border-border'
                }`}
                style={{ borderTopWidth: '3px', borderTopColor: '#10b981' }}
              >
                <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                  <span>Auror Created (NFA)</span>
                  <FileCheck2 className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-2xl font-bold tracking-tight text-foreground">
                    {stats.auror_submitted}
                  </span>
                  <span className="text-[11px] text-emerald-400/90">
                    {stats.auror_submitted_today} today · lodged &amp; closed
                  </span>
                </div>
              </button>
            </section>
          )}

          {/* Charts Panel: CCTV/Auror Pie + All Metrics Graph */}
          {(tab === 'board' || tab === 'timeline') && (
            <section className="space-y-2" aria-label="Charts and metrics">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-muted-foreground">
                  Total logged incidents: <strong className="text-foreground">{stats.total_incidents || 0}</strong> ({stats.open_total || 0} open · {stats.closed_total || 0} closed)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !showCharts
                    setShowCharts(next)
                    localStorage.setItem('lp_show_charts', String(next))
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground hover:bg-accent cursor-pointer"
                >
                  {showCharts ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  {showCharts ? 'Hide Charts' : 'Show Charts'}
                </button>
              </div>
              {showCharts && (
                <div className="grid gap-3 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <CctvAurorPieChart
                      stats={stats}
                      onSelectFilter={(filterId) => {
                        setTab('board')
                        setStageFilter(filterId)
                      }}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <AllMetricsGraph
                      stats={stats}
                      onSelectFilter={(filterId) => {
                        setTab('board')
                        setStageFilter(filterId)
                      }}
                      onSelectToday={() => {
                        if (stats.today) setTimelineDate(stats.today)
                        setTab('timeline')
                      }}
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ACTION BOARD */}
          {tab === 'board' && (
            <div className="space-y-4">
              {/* Stage Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStageFilter('open')}
                    className={`rounded-full px-3 py-1 text-xs font-semibold border cursor-pointer ${
                      stageFilter === 'open'
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-card text-muted-foreground border-border hover:bg-accent'
                    }`}
                  >
                    All Open ({openCount})
                  </button>
                  {stages.map((s) => {
                    const cnt = stageCounts[s.id] || 0
                    const active = stageFilter === s.id
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStageFilter(s.id)}
                        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer"
                        style={{
                          backgroundColor: active ? s.color : s.badge_bg,
                          borderColor: active ? s.color : s.badge_border,
                          color: active ? '#ffffff' : s.badge_text,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: active ? '#ffffff' : s.color }}
                        />
                        {s.short_label} ({cnt})
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    onClick={() => setStageFilter('auror_submitted')}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition cursor-pointer"
                    style={{
                      backgroundColor:
                        stageFilter === 'auror_submitted'
                          ? STAGE_STYLE_FALLBACK.auror_created_nfa.color
                          : STAGE_STYLE_FALLBACK.auror_created_nfa.bg,
                      borderColor:
                        stageFilter === 'auror_submitted'
                          ? STAGE_STYLE_FALLBACK.auror_created_nfa.color
                          : STAGE_STYLE_FALLBACK.auror_created_nfa.border,
                      color:
                        stageFilter === 'auror_submitted'
                          ? '#ffffff'
                          : STAGE_STYLE_FALLBACK.auror_created_nfa.text,
                    }}
                  >
                    <FileCheck2 className="h-3 w-3" />
                    Auror Created (NFA) ({stats.auror_submitted})
                  </button>
                  {stageFilter === 'closed_no_auror' && (
                    <button
                      type="button"
                      onClick={() => setStageFilter('open')}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-500/60 bg-slate-500/20 px-3 py-1 text-xs font-semibold text-slate-300 cursor-pointer"
                    >
                      Closed / NFA (No Auror) ({stats.closed_no_auror})
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                  <select
                    value={floorFilter}
                    onChange={(e) => setFloorFilter(e.target.value)}
                    className="rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                  >
                    <option value="all">All Floors</option>
                    {floorsList.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={loadBoard}
                    className="rounded-md border border-border p-1.5 text-muted-foreground hover:bg-accent cursor-pointer"
                    title="Refresh"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {incidents.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  No items in this stage right now.
                </div>
              ) : (
                <div className="space-y-3">
                  {incidents.map((inc) => (
                    <IncidentCard
                      key={inc.id}
                      inc={inc}
                      stages={stages}
                      operator={operator}
                      onRefresh={loadBoard}
                      onAskJeffAbout={(item) => {
                        setJeffLinkedId(item.id)
                        setJeffOpen(true)
                      }}
                      onPreviewImage={(url) => setPreviewUrl(url)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TIMELINE */}
          {tab === 'timeline' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="text-xs font-medium text-muted-foreground">Shift Date:</label>
                  <input
                    type="date"
                    value={timelineDate}
                    onChange={(e) => setTimelineDate(e.target.value)}
                    className="rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reportableOnly}
                      onChange={(e) => setReportableOnly(e.target.checked)}
                    />
                    Reportable incidents only (hide breaks/admin)
                  </label>
                </div>
                <span className="text-xs text-muted-foreground">{incidents.length} entry(s)</span>
              </div>

              {incidents.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  No entries recorded for {timelineDate}.
                </div>
              ) : (
                <div className="space-y-3">
                  {incidents.map((inc) => (
                    <IncidentCard
                      key={inc.id}
                      inc={inc}
                      stages={stages}
                      operator={operator}
                      onRefresh={loadTimeline}
                      onAskJeffAbout={(item) => {
                        setJeffLinkedId(item.id)
                        setJeffOpen(true)
                      }}
                      onPreviewImage={(url) => setPreviewUrl(url)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* EOD SUMMARY */}
          {tab === 'summary' && (
            <div className="space-y-3 rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-medium text-muted-foreground">Report Date:</label>
                  <input
                    type="date"
                    value={summaryDate}
                    onChange={(e) => setSummaryDate(e.target.value)}
                    className="rounded-md border border-input bg-background px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={loadSummary}
                    className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent cursor-pointer"
                  >
                    Regenerate
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(summaryText)
                    setCopiedSummary(true)
                    setTimeout(() => setCopiedSummary(false), 2000)
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
                >
                  {copiedSummary ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                  {copiedSummary ? 'Copied for Email!' : 'Copy Plaintext Report'}
                </button>
              </div>
              <pre className="overflow-x-auto rounded-md border border-border bg-background p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap">
                {summaryText}
              </pre>
            </div>
          )}

          {/* SEARCH */}
          {tab === 'search' && (
            <div className="space-y-4">
              <form onSubmit={runSearch} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search brand, DJ Style #, barcode, Auror ref, area, or description..."
                  className="flex-1 min-w-[240px] rounded-md border border-input bg-card px-3 py-2 text-sm"
                />
                <select
                  value={floorFilter}
                  onChange={(e) => setFloorFilter(e.target.value)}
                  className="rounded-md border border-input bg-card px-3 py-2 text-sm"
                >
                  <option value="all">All Floors</option>
                  {floorsList.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground cursor-pointer"
                >
                  <Search className="h-4 w-4" />
                  Search
                </button>
              </form>

              <div className="space-y-3">
                {searchResults.map((inc) => (
                  <IncidentCard
                    key={inc.id}
                    inc={inc}
                    stages={stages}
                    operator={operator}
                    onRefresh={runSearch}
                    onAskJeffAbout={(item) => {
                      setJeffLinkedId(item.id)
                      setJeffOpen(true)
                    }}
                    onPreviewImage={(url) => setPreviewUrl(url)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {tab === 'settings' && (
            <div className="grid gap-4 md:grid-cols-2">
              {/* Operator Profile */}
              <div className="rounded-lg border border-border bg-card p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-primary" />
                  <h2 className="font-semibold text-sm">Who are you? (This Browser)</h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Every stage change, follow-up note, and manual log entry you make from this browser is stamped with this name.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {operatorsList.map((op) => (
                    <button
                      key={op}
                      type="button"
                      onClick={() => setOperator(op)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                        operator === op
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-foreground border-border hover:bg-accent'
                      }`}
                    >
                      {op}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customOperator}
                    onChange={(e) => setCustomOperator(e.target.value)}
                    placeholder="Or type custom name / initials"
                    className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (customOperator.trim()) {
                        setOperator(customOperator.trim())
                        setCustomOperator('')
                      }
                    }}
                    className="rounded-md bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground cursor-pointer"
                  >
                    Set Name
                  </button>
                </div>
              </div>

              {/* Theme Importer */}
              <div className="rounded-lg border border-border bg-card p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Palette className="h-4 w-4 text-primary" />
                  <h2 className="font-semibold text-sm">Theme Configurator (tweakcn.com)</h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Active theme: <strong className="text-foreground">{boot.active_theme?.name}</strong> ({mode} mode).
                  Paste any <code className="font-mono">tweakcn.com/r/themes/...</code> URL or full shadcn command below.
                </p>
                <form onSubmit={handleThemeImport} className="space-y-2">
                  <input
                    type="text"
                    value={tweakUrl}
                    onChange={(e) => setTweakUrl(e.target.value)}
                    placeholder="https://tweakcn.com/r/themes/... or pnpm dlx shadcn@latest add ..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
                    >
                      Import &amp; Apply Theme
                    </button>
                    {themeStatus && <span className="text-xs text-muted-foreground">{themeStatus}</span>}
                  </div>
                </form>

                {boot.theme_presets?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-muted-foreground">Saved Presets</div>
                    <div className="flex flex-wrap gap-1.5">
                      {boot.theme_presets.map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() => handleActivatePreset(p.name)}
                          className={`rounded-md px-2.5 py-1 text-xs border cursor-pointer ${
                            boot.active_theme?.name === p.name
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-background border-border hover:bg-accent'
                          }`}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Store Configuration */}
              <form onSubmit={handleSaveStore} className="rounded-lg border border-border bg-card p-5 space-y-3 md:col-span-2">
                <h2 className="font-semibold text-sm">Store &amp; Location Configuration (Portable Settings)</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">Store Name</label>
                    <input
                      type="text"
                      value={storeForm.store_name}
                      onChange={(e) => setStoreForm({ ...storeForm, store_name: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">Store Code</label>
                    <input
                      type="text"
                      value={storeForm.store_code}
                      onChange={(e) => setStoreForm({ ...storeForm, store_code: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">Floors (comma-separated)</label>
                    <input
                      type="text"
                      value={storeForm.floors}
                      onChange={(e) => setStoreForm({ ...storeForm, floors: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted-foreground mb-1">Operator Roster (comma-separated)</label>
                    <input
                      type="text"
                      value={storeForm.operators}
                      onChange={(e) => setStoreForm({ ...storeForm, operators: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs text-muted-foreground mb-1">Store Floor Directory / Map (used by Jeff &amp; auto-floor lookup)</label>
                    <textarea
                      rows={3}
                      value={storeForm.floor_map}
                      onChange={(e) => setStoreForm({ ...storeForm, floor_map: e.target.value })}
                      className="w-full rounded-md border border-input bg-background px-3 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="submit"
                    className="rounded-md bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
                  >
                    Save Store Config
                  </button>
                  {storeStatus && <span className="text-xs text-emerald-400">{storeStatus}</span>}
                </div>
              </form>
            </div>
          )}
        </main>

        {/* Jeff Side Drawer */}
        {jeffOpen && (
          <aside className="w-full max-w-sm shrink-0 rounded-lg border border-border bg-card flex flex-col max-h-[calc(100vh-6rem)] sticky top-20 shadow-lg">
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="h-4 w-4 text-primary shrink-0" />
                <span className="font-semibold text-sm truncate">Jeff (LP Assistant)</span>
                <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shrink-0">
                  {operator}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {jeffLinkedId && (
                  <span className="inline-flex items-center gap-1 rounded bg-primary/15 px-2 py-0.5 font-mono text-[11px] text-primary">
                    Re: #{jeffLinkedId}
                    <button type="button" onClick={() => setJeffLinkedId(null)} className="cursor-pointer">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setJeffShowHistory((v) => !v)}
                  title={jeffShowHistory ? 'Return to today-only shift chat' : 'Peek back at previous days & cleared messages'}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                    jeffShowHistory
                      ? 'border-primary/40 bg-primary/15 text-primary'
                      : 'border-border text-muted-foreground hover:text-foreground hover:bg-accent'
                  }`}
                >
                  <History className="h-3 w-3" />
                  {jeffShowHistory ? 'Today' : 'History'}
                </button>
                <button
                  type="button"
                  onClick={handleClearJeff}
                  disabled={jeffBusy}
                  title="Clear current shift chat (history stays archived)"
                  className="inline-flex items-center gap-1 rounded border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
                <button type="button" onClick={() => setJeffOpen(false)} className="text-muted-foreground hover:text-foreground cursor-pointer ml-0.5">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
              {jeffShowHistory && (
                <div className="rounded border border-primary/30 bg-primary/10 px-2.5 py-1.5 text-[11px] text-primary flex items-center justify-between">
                  <span>Peeking back at archived Ask Jeff history</span>
                  <button
                    type="button"
                    onClick={() => setJeffShowHistory(false)}
                    className="underline cursor-pointer"
                  >
                    Today only
                  </button>
                </div>
              )}
              {jeffMessages.length === 0 && (
                <p className="text-muted-foreground text-center py-6">
                  {jeffShowHistory
                    ? 'No Ask Jeff messages recorded yet.'
                    : 'Fresh shift chat for today. Send a shift note, upload a label photo, or ask Jeff to look up a barcode or Auror report.'}
                </p>
              )}
              {jeffMessages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-lg p-2.5 space-y-1 ${
                    m.role === 'user'
                      ? 'bg-primary/15 border border-primary/30 ml-6'
                      : 'bg-muted/60 border border-border mr-4'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {m.role === 'user' ? m.operator : 'Jeff'}
                    </span>
                    <span className="font-mono">{m.created_at}</span>
                  </div>
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                  {m.attachments?.map((att, idx) => (
                    <img
                      key={idx}
                      src={att.url}
                      alt="upload"
                      className="mt-1 max-h-32 rounded border border-border object-cover cursor-pointer"
                      onClick={() => setPreviewUrl(att.url)}
                    />
                  ))}
                </div>
              ))}
              {jeffBusy && (
                <div className="rounded-lg bg-muted/40 border border-border p-2.5 text-xs text-muted-foreground mr-4">
                  Jeff is thinking / updating the board...
                </div>
              )}
              <div ref={jeffEndRef} />
            </div>

            <form onSubmit={handleSendJeff} className="border-t border-border p-2.5 space-y-2">
              <textarea
                rows={2}
                value={jeffInput}
                onChange={(e) => setJeffInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleSendJeff(e)
                  }
                }}
                placeholder="Message Jeff (Enter to send)..."
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs resize-none"
              />
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => jeffFileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-accent cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {jeffImage ? 'Change Photo' : 'Attach Photo'}
                </button>
                <button
                  type="submit"
                  disabled={jeffBusy || (!jeffInput.trim() && !jeffImage)}
                  className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50 cursor-pointer"
                >
                  <Send className="h-3 w-3" />
                  Send
                </button>
              </div>
            </form>
          </aside>
        )}
      </div>

      {/* Manual Entry Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCreateManual}
            className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm">Log Entry ({operator})</h2>
              <button type="button" onClick={() => setShowNewModal(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Floor</label>
                <select
                  value={newForm.floor}
                  onChange={(e) => setNewForm({ ...newForm, floor: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="">Unspecified</option>
                  {floorsList.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Initial Stage</label>
                <select
                  value={newForm.stage}
                  onChange={(e) => setNewForm({ ...newForm, stage: e.target.value })}
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>{s.short_label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Area / Door</label>
                <input
                  type="text"
                  value={newForm.area}
                  onChange={(e) => setNewForm({ ...newForm, area: e.target.value })}
                  placeholder="e.g. LG Carpark Doors / PRL"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-muted-foreground mb-1">Auror Ref (optional)</label>
                <input
                  type="text"
                  value={newForm.auror_ref}
                  onChange={(e) => setNewForm({ ...newForm, auror_ref: e.target.value })}
                  placeholder="e.g. e50444726"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1">Event / Observation</label>
              <textarea
                required
                rows={3}
                value={newForm.observation}
                onChange={(e) => setNewForm({ ...newForm, observation: e.target.value })}
                placeholder="What was observed or reported..."
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-muted-foreground mb-1">Actions Taken (optional)</label>
              <input
                type="text"
                value={newForm.actions_taken}
                onChange={(e) => setNewForm({ ...newForm, actions_taken: e.target.value })}
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={newForm.auror_submitted || Boolean(newForm.auror_ref.trim())}
                onChange={(e) =>
                  setNewForm({
                    ...newForm,
                    auror_submitted: e.target.checked,
                    stage: e.target.checked ? 'closed' : newForm.stage === 'closed' ? 'observation' : newForm.stage,
                  })
                }
              />
              <span>
                <strong className="text-emerald-300">Auror Report Created (NFA)</strong>
                <span className="text-muted-foreground"> — logs Auror stat and closes incident immediately</span>
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="rounded-md border border-border px-3 py-1.5 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground cursor-pointer"
              >
                Save Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Image Lightbox */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <img src={previewUrl} alt="Preview" className="max-h-[90vh] max-w-[90vw] rounded-lg shadow-2xl" />
        </div>
      )}

      {/* Live New Observation Popup Toast */}
      {livePopup && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 w-full max-w-sm rounded-xl border border-primary/50 bg-card p-4 shadow-2xl space-y-2.5"
          style={{ borderLeftWidth: '5px', borderLeftColor: '#3b82f6' }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                Latest Observation #{livePopup.id}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLivePopup(null)}
              className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Dismiss popup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-mono font-semibold text-foreground">
              <Clock className="h-3.5 w-3.5 text-primary" />
              {livePopup.event_time_display}
            </span>
            <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-[11px] text-secondary-foreground">
              {formatRelativeAge(livePopup.event_time, nowTick)}
            </span>
            {livePopup.floor && (
              <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[11px] text-primary">
                {livePopup.floor}
              </span>
            )}
            {livePopup.area && (
              <span className="text-muted-foreground truncate">{livePopup.area}</span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-foreground/95 line-clamp-3 whitespace-pre-wrap">
            {livePopup.observation || livePopup.title}
          </p>

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60 text-[11px] text-muted-foreground">
            <span>Recorded by <strong className="text-foreground">{livePopup.created_by || 'Steve'}</strong></span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTab('board')
                  setStageFilter('open')
                  loadBoard()
                  setLivePopup(null)
                }}
                className="rounded bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
              >
                View Board
              </button>
              <button
                type="button"
                onClick={() => setLivePopup(null)}
                className="rounded border border-border px-2 py-1 text-[11px] hover:bg-accent cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
