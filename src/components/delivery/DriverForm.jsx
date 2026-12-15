import { useState } from 'react'
import { VEHICLES, vehicleLabel } from '../../lib/delivery'
import { nameError, phoneError, normPhone, firstError } from '../../lib/validate'
import Alert from '../Alert'

const blank = { full_name: '', phone: '', vehicle_type: 'loader', vehicle_no: '' }

// a seller's driver: name, mobile number and vehicle. drivers have no account; they get a link for each delivery.
export default function DriverForm({ driver, onSave, onCancel, saveLabel = 'Save driver', id = 'driver-form', footer = true }) {
  const [f, setF] = useState(() => ({ ...blank, ...(driver ?? {}), vehicle_no: driver?.vehicle_no ?? '' }))
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    const no = f.vehicle_no.trim()
    const bad = firstError(nameError(f.full_name, 'driver’s name'), phoneError(f.phone, { required: true }),
      no && !/^[A-Za-z0-9 -]{2,20}$/.test(no) ? 'The number plate can have letters, numbers and dashes only.' : '')
    if (bad) return setErr(bad)
    setErr(''); setBusy(true)
    try { await onSave({ ...f, phone: normPhone(f.phone), vehicle_no: no }) } catch (ex) { setErr(ex.message) }
    setBusy(false)
  }
  return (
    <form id={id} onSubmit={submit} className="grid gap-4">
      <Alert>{err}</Alert>
      <div className="field">
        <label htmlFor={`${id}-name`}>Driver’s name</label>
        <input id={`${id}-name`} className="input" maxLength={60} value={f.full_name} onChange={set('full_name')} placeholder="Imran Khan" autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor={`${id}-phone`}>Mobile number</label>
        <input id={`${id}-phone`} className="input num" inputMode="tel" maxLength={16} value={f.phone} onChange={set('phone')} placeholder="0300 1234567" />
        <span className="hint">The delivery link is sent to this number on WhatsApp.</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label htmlFor={`${id}-type`}>Vehicle</label>
          <select id={`${id}-type`} className="input" value={f.vehicle_type} onChange={set('vehicle_type')}>
            {VEHICLES.map((v) => <option key={v} value={v}>{vehicleLabel[v]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-no`}>Number plate <span className="font-normal text-muted">(optional)</span></label>
          <input id={`${id}-no`} className="input num uppercase" maxLength={20} value={f.vehicle_no} onChange={set('vehicle_no')} placeholder="LEA-4821" />
        </div>
      </div>
      {footer && (
        <div className="flex justify-end gap-2">
          {onCancel && <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>}
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : saveLabel}</button>
        </div>
      )}
    </form>
  )
}
