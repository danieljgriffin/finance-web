'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Bell, Check, ChevronDown, Clock3, Landmark, Settings2, Plus, X } from 'lucide-react';
import { api } from '@/lib/apiClient';
import {
  activeBanks as active, bankFields, bankPreview, banksChanged,
  type Bank, type BankChange as Change, type BankFields, type BankState as State,
} from '@/lib/banks';
import s from './cash.module.css';

type Save = (payload: Record<string, unknown>) => Promise<void>;
type Mode = { view: 'transfer' | 'add' | 'edit'; bank?: Bank; source?: Bank };
const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const gbp = (n: number) => money.format(n);
const date = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const pence = (n: number) => Math.round(n * 100);
const fmtDate = (iso: string) => date(iso).replace(/ \d{4}$/, '');
const changeName = (event: Change) => {
  switch (event.kind) {
    case 'balances': return 'Balances confirmed';
    case 'transfer': return event.from_name + ' → ' + event.to_name;
    case 'switch': return 'Switched ' + event.from_name + ' → ' + event.to_name;
    case 'add': return 'Added ' + event.to_name;
    case 'edit': return 'Updated ' + event.to_name;
    case 'archive': return 'Archived ' + event.from_name;
  }
};

function Rate({ ends, today }: { ends: string; today: string }) {
  const remaining = (Date.parse(ends) - Date.parse(today)) / 86400000;
  const remind = new Date(Date.parse(ends) - 30 * 86400000).toISOString().slice(0, 10);
  return <p className={remaining <= 30 ? s.warning : s.note}>
    <Bell size={15} />
    {remaining < 0 ? 'Offer ended ' + date(ends) + '. Check the current rate.' :
      remaining <= 30 ? 'Review rate · Ends ' + date(ends) : 'Review on ' + date(remind)}
  </p>;
}

function AccountIcon({ bank }: { bank: Bank }) {
  return <span className={s.bankIcon} aria-hidden>{bank.name.slice(0, 1).toUpperCase()}</span>;
}

function Transfer({ state, save, busy, bank, origin }: { state: State; save: Save; busy: boolean; bank?: Bank; origin?: Bank }) {
  const banks = active(state);
  const [target, setTarget] = useState(bank?.id ?? banks[1].id);
  const [source, setSource] = useState(origin && origin.id !== target ? origin.id : banks.find(b => b.id !== target)!.id);
  const src = banks.find(b => b.id === source)!;
  const dst = banks.find(b => b.id === target)!;
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(state.today);
  const enough = pence(Number(amount)) <= pence(src.balance!);
  const earliest = [src.confirmed!, dst.confirmed!].sort().at(-1);
  return <form className={s.stack} onSubmit={e => {
    e.preventDefault();
    void save({ kind: 'transfer', source, destination: target, amount, effective_date: day });
  }}>
    <p className={s.hint}>Record a completed bank transfer only if your saved balances still need adjusting.</p>
    <div className={s.pair}>
      <label>From<select value={source} onChange={e => {
        if (e.target.value === target) setTarget(source);
        setSource(e.target.value);
      }}>{banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>To<select value={target} onChange={e => {
        if (e.target.value === source) setSource(target);
        setTarget(e.target.value);
      }}>{banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
      <label>Amount (£)<input type="number" inputMode="decimal" min="0.01" max={src.balance!}
        step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required /></label>
      <label>Date<input type="date" max={state.today} min={earliest} value={day} required onChange={e => setDay(e.target.value)} /></label>
    </div>
    {!enough && <p className={s.warning}>Only {gbp(src.balance!)} is available in {src.name}.</p>}
    {enough && Number(amount) > 0 && <div className={s.preview} aria-live="polite">
      <div className={s.row}><span>{src.name} after</span><b>{gbp(src.balance! - Number(amount))}</b></div>
      <div className={s.row}><span>{dst.name} after</span><b>{gbp(dst.balance! + Number(amount))}</b></div>
      <div className={s.row}><span>Combined cash</span><strong>{gbp(state.total)}</strong></div>
    </div>}
    <button className={s.primary} disabled={busy || !enough || Number(amount) <= 0}>Record transfer</button>
    <p className={s.hint}>This updates your records in WORTH. No money moves between banks.</p>
  </form>;
}

function Details({ state, bank, save, busy, editingBalances }: { state: State; bank?: Bank; save: Save; busy: boolean; editingBalances: boolean }) {
  const banks = active(state);
  const [origin, setOrigin] = useState('');
  const previous = banks.find(b => b.id === origin);
  const [name, setName] = useState(bank?.name ?? '');
  const [ends, setEnds] = useState(bank?.ends ?? '');
  const [rate, setRate] = useState(String(bank?.rate ?? ''));
  const [archive, setArchive] = useState(false);
  if (bank && archive) return <div className={s.stack}>
    <p>Archive {bank.name}? Its history will still be available.</p>
    <button type="button" className={s.primary} disabled={busy} onClick={() => void save({ kind: 'archive', account_id: bank.id })}>Archive account</button>
    <button type="button" className={s.secondary} onClick={() => setArchive(false)}>Go back</button>
  </div>;
  return <form className={s.stack} onSubmit={e => {
    e.preventDefault();
    // Preserve legacy metadata on edits. Balances and transfers never use the old plan.
    void save({
      name: name.trim(), rate: rate || null, ends: ends || null, monthly: bank?.monthly ?? 0,
      ...(bank ? { kind: 'edit', account_id: bank.id } : { kind: 'add', switch_from: origin || null }),
    });
  }}>
    <label>Account name<input required value={name} maxLength={50} placeholder="Savings account" onChange={e => setName(e.target.value)} /></label>
    {!bank && state.ready && !editingBalances &&
      <label>Account setup<select value={origin} onChange={e => setOrigin(e.target.value)}>
        <option value="">Add a separate account</option>
        {banks.map(b => <option key={b.id} value={b.id}>Replace {b.name} · {gbp(b.balance!)}</option>)}
      </select></label>}
    <p className={s.hint}>{bank ? 'Change your balance on the Cash page. Only include interest once the bank pays it.' :
      previous ? 'This moves the saved balance and archives the old account.' :
      'Enter the balance in the new row on the Cash page after you add the account.'}</p>
    <details className={s.rateOptions} open={bank?.rate != null || !!bank?.ends}>
      <summary>Interest rate and offer dates (optional)</summary>
      <div className={s.pair}>
        <label>Interest rate (%)<input type="number" inputMode="decimal" placeholder="Optional" step="0.001" min="0" max="100" value={rate} onChange={e => setRate(e.target.value)} /></label>
        <label>Promotional rate ends<input type="date" value={ends} onChange={e => setEnds(e.target.value)} /></label>
      </div>
      {ends && /^\d{4}-\d{2}-\d{2}$/.test(ends) && <Rate ends={ends} today={state.today} />}
    </details>
    {previous && <p className={s.preview}>Move {gbp(previous.balance!)} from {previous.name}. Total cash stays at {gbp(state.total)}.</p>}
    <button className={s.primary} disabled={busy || !name.trim()}>{bank ? 'Save details' : previous ? 'Record switch' : 'Add account'}</button>
    {!editingBalances && bank?.balance === 0 && banks.length > 1 &&
      <button type="button" className={s.link} onClick={() => setArchive(true)}>Archive empty account</button>}
  </form>;
}

function Editor({ state, mode, close, save, busy, saving, error, editingBalances }: {
  state: State; mode: Mode; close: () => void; save: Save; busy: boolean; saving: boolean; error: string; editingBalances: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const labels = { edit: 'Account settings', add: 'Add account', transfer: 'Move money' };
  return <dialog className={s.dialog} ref={dialog} onCancel={e => { e.preventDefault(); if (!saving) close(); }} aria-labelledby="bank-title">
    <div className={s.row}><h2 id="bank-title">{labels[mode.view]}</h2><button type="button" disabled={saving} className={s.iconBtn} aria-label="Close" onClick={close}><X size={18} /></button></div>
    {mode.view === 'transfer' ? <Transfer {...{ state, save, busy, bank: mode.bank, origin: mode.source }} /> :
      <Details {...{ state, save, busy, editingBalances, bank: mode.bank }} />}
    {error && <p role="alert" className={s.warning}>{error}</p>}
  </dialog>;
}

function History({ data }: { data: State }) {
  const [showAll, setShowAll] = useState(false);
  return <section className={s.card}>
    <div className={s.row}><h2>Cash activity</h2><Clock3 size={18} /></div>
    {!data.history.length && <p className={s.hint}>Your saved balances and bank transfers will appear here.</p>}
    <div>{data.history.slice(0, showAll ? undefined : 5).map(event => <details key={event.id} className={s.history}>
      <summary><span>{changeName(event)}<small>{date(event.date)}</small></span>
        <b>{event.kind === 'balances' ? gbp(event.total) : event.amount ? gbp(event.amount) : ''}</b><ChevronDown size={16} /></summary>
      {event.accounts.map(a => <div key={a.id} className={s.row}>
        <span>{a.name}{a.rate !== null && ' · ' + a.rate + '%'}</span><span>{a.balance !== null ? gbp(a.balance) : '—'}</span>
      </div>)}
    </details>)}</div>
    {data.history.length > 5 && <button className={s.link} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : 'Show all activity'}</button>}
  </section>;
}

export default function Cash() {
  return <Suspense fallback={<p>Loading cash…</p>}><CashScreen /></Suspense>;
}

function CashScreen() {
  const params = useSearchParams();
  const move = params.get('move') === '1';
  const from = Number(params.get('from') ?? -1);
  const to = Number(params.get('to') ?? -1);
  const { data, isError, refetch, isFetching } = useQuery({
    queryKey: ['banks'], queryFn: ({signal}) => api.fetch<State>('/banks', {signal}), refetchOnMount: 'always',
  });
  if (!data && isError) return <div role="alert">Cash is unavailable. <button type="button" onClick={() => refetch()}>Retry</button></div>;
  if (!data || (move && isFetching && !isError)) return <div className={s.shell}>Loading cash…</div>;
  return <CashPanel latest={data} move={move} from={from} to={to} failed={isError}
    reload={async () => (await refetch()).isSuccess} />;
}

type Draft = { base: State; fields: BankFields; confirmed: boolean };

function CashPanel({ latest, move, from, to, reload, failed }: {
  latest: State; move: boolean; from: number; to: number; reload: () => Promise<boolean>; failed: boolean;
}) {
  const query = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editor, setEditor] = useState<{ mode: Mode; state: State } | null>(() => {
    if (!move) return null;
    const banks = active(latest);
    if (banks.length < 2) return { mode: { view: 'add' }, state: latest };
    return latest.ready ? {mode: {view: 'transfer', bank: banks[to], source: banks[from]}, state: latest} : null;
  });
  const [notice, setNotice] = useState(move && !latest.ready ?
    'Enter your current balances first. If they already include the transfer, you’re done.' : '');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);
  const state = draft?.base ?? latest;
  const banks = active(state);
  const fields = draft?.fields ?? bankFields(state);
  const preview = bankPreview(state, fields);
  const changed = conflict || banksChanged(editor?.state ?? state, latest);
  const locked = busy || changed || failed;
  const proposed = draft !== null && preview.complete;
  const remaining = preview.missing.length === 1 && !preview.invalid.length && preview.difference <= 0;
  const needsCheck = preview.needsConfirmation && !draft?.confirmed;

  useEffect(() => {
    if (move) window.history.replaceState(window.history.state, '', '/cash');
  }, [move]);

  function update(id: string, value: string) {
    setError(''); setNotice('');
    setDraft({base: state, fields: {...fields, [id]: value}, confirmed: false});
  }
  function open(view: Mode['view'], bank?: Bank) {
    setError(''); setNotice('');
    setEditor({mode:{view, bank}, state});
  }
  function close() {
    setEditor(null);
    setError('');
  }
  async function discard() {
    if ((changed || failed) && !await reload()) {
      setError('Could not refresh bank balances. Please try again.'); return;
    }
    setConflict(false); setDraft(null); setError(''); setNotice('');
  }

  const save: Save = async payload => {
    if (locked || inflight.current) return;
    inflight.current = true;
    setBusy(true); setError(''); setNotice('');
    const base = editor?.state ?? state;
    try {
      const result = await fetch('/api/proxy/banks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: base.revision, expected_total: base.total, ...payload }),
      });
      if (result.status === 401) { window.location.replace('/sign-in'); return; }
      if (result.status === 409) { setConflict(true); close(); return; }
      const body = await result.json();
      if (!result.ok) {
        setError(typeof body.detail === 'string' ? body.detail : 'Check the values and try again.');
        return;
      }
      const saved: State = body;
      const event = saved.history[0];
      await query.cancelQueries({queryKey:['banks']});
      query.setQueryData(['banks'], saved);
      void query.invalidateQueries({ predicate: q => q.queryKey[0] !== 'banks' });
      close();
      // Adding a bank creates a zero-balance row. Keep unsaved typing local
      // until all balances can be saved in one request against the new revision.
      if (event.kind === 'add') {
        const added = active(saved).find(bank => !base.accounts.some(previous => previous.id === bank.id));
        if (added) {
          setDraft({base:saved, fields:{...fields, [added.id]:''}, confirmed:false});
          setNotice(added.name + ' added. Enter its current balance.');
          requestAnimationFrame(() => document.getElementById('balance-' + added.id)?.focus());
          return;
        }
      }
      setDraft(event.kind === 'edit' && draft ? {...draft, base:saved} : null);
      setNotice(event.kind === 'balances' ? 'Balances saved' : changeName(event));
    } catch {
      setError('Could not confirm the save. Check Cash activity before trying again.');
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  };
  const warning = changed ? 'Cash changed elsewhere. Reload the saved balances before editing.' :
    failed ? 'Couldn’t refresh your balances. Check your connection.' : error;
  return <div className={s.shell}>
    <header className={s.row}>
      <h1>Cash</h1>
      <button className={s.secondary} disabled={locked} onClick={() => open('add')}><Plus size={17} />Add account</button>
    </header>
    <div className={s.grid}>
      <form className={s.hero} onSubmit={e => {
        e.preventDefault();
        if (!preview.complete || needsCheck || !draft) return;
        void save({kind:'balances', balances:preview.balances, accept_difference:state.ready || draft.confirmed});
      }}>
        <div className={s.row}>
          <span className={s.kicker}>{proposed ? 'New total cash' : 'Total cash'}</span>
          <span className={s.manual}><Landmark size={15} />{banks.length} {banks.length === 1 ? 'account' : 'accounts'}</span>
        </div>
        <p className={s.total} aria-live="polite">{gbp(proposed ? preview.entered / 100 : state.total)}</p>
        {state.mismatch ? <p className={s.warning}>The saved balances no longer match total cash. Check each bank before saving.</p> :
          <p className={s.hint}>Enter the current balance shown by each bank, including any interest already paid.</p>}
        {preview.complete && preview.entered > 0 && <div className={s.meter} aria-hidden>
          {banks.map(bank => <i key={bank.id} style={{flexGrow:Number(preview.balances[bank.id])}} />)}
        </div>}
        <div className={s.rows}>
          {banks.map(bank => {
            const invalid = preview.invalid.includes(bank.id);
            const id = 'balance-' + bank.id;
            return <div key={bank.id} className={s.bankRow}>
              <div className={s.account}>
                <AccountIcon bank={bank}/>
                <label htmlFor={id} className={s.bankName}>{bank.name}
                  <small>{[bank.rate != null ? bank.rate + '% interest' : '', bank.confirmed ? 'Checked ' + fmtDate(bank.confirmed) : ''].filter(Boolean).join(' · ')}</small>
                </label>
                <div className={s.field}>
                  <span aria-hidden>£</span>
                  <input id={id} aria-label={bank.name + ' balance (£)'} placeholder="Balance" type="text" inputMode="decimal"
                    autoComplete="off" required value={fields[bank.id]} disabled={busy}
                    aria-invalid={invalid} aria-describedby={invalid ? id+'-error' : undefined}
                    onFocus={e => e.currentTarget.select()} onChange={e => update(bank.id, e.target.value)}/>
                </div>
                <button type="button" disabled={locked} className={s.iconBtn} aria-label={bank.name + ' settings'} onClick={() => open('edit',bank)}>
                  <Settings2 size={17}/>
                </button>
              </div>
              {invalid && <p id={id+'-error'} className={s.warning}>Enter a positive balance or zero, with up to two decimal places.</p>}
              {remaining && preview.missing[0] === bank.id &&
                <button type="button" className={s.link} disabled={locked} onClick={() => update(bank.id, (-preview.difference / 100).toFixed(2))}>
                  Use remaining {gbp(-preview.difference / 100)}
                </button>}
              {bank.ends && <Rate ends={bank.ends} today={latest.today}/>}
            </div>;
          })}
        </div>
        {proposed && <div className={s.preview}>
          <div className={s.row}><span>Saved cash</span><b>{gbp(state.total)}</b></div>
          <div className={s.row}><span>Net worth change</span><strong>{preview.difference > 0 ? '+' : ''}{gbp(preview.difference / 100)}</strong></div>
          {preview.needsConfirmation && <label className={s.confirm}>
            <input type="checkbox" required disabled={locked} checked={!!draft?.confirmed}
              onChange={e => setDraft({...draft, confirmed:e.target.checked})}/>
            Replace the saved total with {gbp(preview.entered / 100)}.
          </label>}
        </div>}
        {!editor && warning && <p role="alert" className={s.warning}>{warning}</p>}
        {notice && <p className={s.note} role="status"><Check size={17}/>{notice}</p>}
        <div className={s.buttons}>
          <button className={s.primary} disabled={locked || !proposed || needsCheck}><Check size={17}/>{busy && !editor ? 'Saving…' : 'Save balances'}</button>
          {(draft || changed || failed) ?
            <button type="button" className={s.secondary} disabled={busy} onClick={discard}>{changed || failed ? 'Reload saved balances' : 'Cancel'}</button> :
            state.ready && banks.length > 1 && <button type="button" className={s.secondary} disabled={locked} onClick={() => open('transfer')}><ArrowLeftRight size={16}/>Move money</button>}
        </div>
      </form>
      <History data={latest} />
    </div>
    {editor && <Editor {...editor} close={close} save={save} busy={locked} saving={busy} error={warning} editingBalances={!!draft}/>}
  </div>;
}
