'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, ArrowRight, Bell, Check, ChevronDown, Clock3, Landmark, Pencil, Plus, X } from 'lucide-react';
import { api } from '@/lib/apiClient';
import s from './cash.module.css';

type Bank = {
  id: string; name: string; balance: number | null; confirmed: string | null; archived: boolean;
  rate: number | null; ends: string | null; monthly: number;
};
type Change = {
  id: string; date: string; kind: 'transfer' | 'switch' | 'add' | 'edit' | 'archive' | 'balances';
  amount: number; from_name: string; to_name: string; accounts: Bank[]; total: number;
};
type State = {
  today: string; revision: number; ready: boolean; mismatch: boolean;
  accounts: Bank[]; total: number; history: Change[];
};
type Save = (payload: Record<string, unknown>) => Promise<void>;
type Mode = { view: 'balances' | 'transfer' | 'add' | 'edit'; bank?: Bank; source?: Bank };
const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const gbp = (n: number) => money.format(n);
const date = (iso: string) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const pence = (n: number) => Math.round(n * 100);
const active = (state: State) => state.accounts.filter(b => !b.archived);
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

function Balances({ state, save, busy, beforeTransfer }: { state: State; save: Save; busy: boolean; beforeTransfer: boolean }) {
  const banks = active(state);
  const [fields, setFields] = useState<Record<string, string>>(() => Object.fromEntries(
    banks.map(b => [b.id, b.balance == null ? '' : b.balance.toFixed(2)])
  ));
  const [confirmed, setConfirmed] = useState(false);
  const filled = banks.filter(b => fields[b.id] !== '');
  const entered = filled.reduce((sum, b) => sum + pence(Number(fields[b.id])), 0);
  const diff = entered - pence(state.total);
  const complete = filled.length === banks.length;
  const reconcile = diff !== 0 && !state.ready;
  function update(id: string, amount: string) {
    setConfirmed(false);
    setFields({ ...fields, [id]: amount });
  }
  return <form className={s.stack} onSubmit={e => {
    e.preventDefault();
    void save({ kind: 'balances', balances: fields, accept_difference: confirmed || state.ready });
  }}>
    <div className={s.row}><span className={s.hint}>Saved cash</span><strong>{gbp(state.total)}</strong></div>
    <p className={s.hint}>{beforeTransfer ?
      'First confirm your bank balances. If the transfer is already included, no further entry is needed.' :
      'Enter current balances including any interest already credited.'}</p>
    <div className={s.pair}>
      {banks.map(b => <label key={b.id}>{b.name} (£)
        <input type="number" inputMode="decimal" step="0.01" min="0" required placeholder="0.00"
          value={fields[b.id]} onChange={e => update(b.id, e.target.value)} />
        {fields[b.id] === '' && filled.length === banks.length - 1 && diff <= 0 &&
          <button type="button" className={s.link} onClick={() => update(b.id, (-diff / 100).toFixed(2))}>
            Use remaining {gbp(-diff / 100)}
          </button>}
      </label>)}
    </div>
    {complete && <div className={s.preview} aria-live="polite">
      <div className={s.row}><span>Combined cash</span><strong>{gbp(entered / 100)}</strong></div>
      <div className={s.row}><span>Net worth change</span><b>{diff > 0 ? '+' : ''}{gbp(diff / 100)}</b></div>
      {reconcile && <label className={s.confirm}>
        <input type="checkbox" checked={confirmed} required onChange={e => setConfirmed(e.target.checked)} />
        Replace the current {gbp(state.total)} with this new total.
      </label>}
    </div>}
    <button className={s.primary} disabled={busy || !complete || (reconcile && !confirmed)}><Check size={17} />Confirm balances</button>
  </form>;
}

function Transfer({ state, save, busy, bank, origin }: { state: State; save: Save; busy: boolean; bank?: Bank; origin?: Bank }) {
  const banks = active(state);
  const [target, setTarget] = useState(bank?.id ?? banks[1].id);
  const [source, setSource] = useState(origin && origin.id !== target ? origin.id : banks.find(b => b.id !== target)!.id);
  const src = banks.find(b => b.id === source)!;
  const dst = banks.find(b => b.id === target)!;
  const [amount, setAmount] = useState(dst.monthly ? String(dst.monthly) : '');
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

function Details({ state, bank, save, busy }: { state: State; bank?: Bank; save: Save; busy: boolean }) {
  const banks = active(state);
  const [origin, setOrigin] = useState('');
  const previous = banks.find(b => b.id === origin);
  const [name, setName] = useState(bank?.name ?? '');
  const [ends, setEnds] = useState(bank?.ends ?? '');
  const [rate, setRate] = useState(String(bank?.rate ?? ''));
  const [monthly, setMonthly] = useState(String(bank?.monthly || ''));
  const [archive, setArchive] = useState(false);
  if (bank && archive) return <div className={s.stack}>
    <p>Archive {bank.name}? Its history will still be available.</p>
    <button type="button" className={s.primary} disabled={busy} onClick={() => void save({ kind: 'archive', account_id: bank.id })}>Archive account</button>
    <button type="button" className={s.secondary} onClick={() => setArchive(false)}>Go back</button>
  </div>;
  return <form className={s.stack} onSubmit={e => {
    e.preventDefault();
    void save({
      name: name.trim(), rate: rate || null, ends: ends || null, monthly: monthly || 0,
      ...(bank ? { kind: 'edit', account_id: bank.id } : { kind: 'add', switch_from: origin || null }),
    });
  }}>
    <label>Account name<input required value={name} maxLength={50} placeholder="Savings account" onChange={e => setName(e.target.value)} /></label>
    {!bank && <label>Opening funds<select value={origin} onChange={e => {
      setOrigin(e.target.value);
      setMonthly(String(banks.find(b => b.id === e.target.value)?.monthly || ''));
    }}><option value="">Start at £0</option>
      {state.ready && banks.map(b => <option key={b.id} value={b.id}>Move all from {b.name} · {gbp(b.balance!)}</option>)}
    </select></label>}
    <div className={s.pair}>
      <label>Interest rate (%)<input type="number" inputMode="decimal" placeholder="Optional" step="0.001" min="0" max="100" value={rate} onChange={e => setRate(e.target.value)} /></label>
      <label>Promotional rate ends<input type="date" value={ends} onChange={e => setEnds(e.target.value)} /></label>
    </div>
    {ends && /^\d{4}-\d{2}-\d{2}$/.test(ends) && <Rate ends={ends} today={state.today} />}
    <label>Planned monthly deposit (£)<input type="number" inputMode="decimal" min="0" step="0.01" value={monthly}
      placeholder="Optional" onChange={e => setMonthly(e.target.value)} /></label>
    {previous ? <p className={s.preview}>Record the move of {gbp(previous.balance!)} and archive {previous.name}. Combined cash stays at {gbp(state.total)}.</p> :
      <p className={s.hint}>Rates and plans are reminders only. Confirm balances separately.</p>}
    <button className={s.primary} disabled={busy || !name.trim()}>{bank ? 'Save details' : previous ? 'Record switch' : 'Add account'}</button>
    {bank?.balance === 0 && banks.length > 1 &&
      <button type="button" className={s.link} onClick={() => setArchive(true)}>Archive empty account</button>}
  </form>;
}

function Editor({ state, mode, close, done }: { state: State; mode: Mode; close: () => void; done: (v: State) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const save: Save = async payload => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await fetch('/api/proxy/banks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: state.revision, expected_total: state.total, ...payload }),
      });
      const body = await result.json();
      if (!result.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'Check the values and try again.');
      done(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save changes.');
      setBusy(false);
    }
  };
  const labels = { balances: state.ready ? 'Update balances' : 'Split cash', edit: 'Account details', add: 'Add or switch account', transfer: 'Move money' };
  const beforeTransfer = mode.view === 'transfer' && !state.ready;
  return <dialog className={s.dialog} ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) close(); }} aria-labelledby="bank-title">
    <div className={s.row}><h2 id="bank-title">{labels[mode.view]}</h2><button type="button" disabled={busy} className={s.iconBtn} aria-label="Close" onClick={close}><X size={18} /></button></div>
    {mode.view === 'balances' || beforeTransfer ? <Balances {...{ state, save, busy, beforeTransfer }} /> :
      mode.view === 'transfer' ? <Transfer {...{ state, save, busy, bank: mode.bank, origin: mode.source }} /> :
      <Details {...{ state, save, busy, bank: mode.bank }} />}
    {error && <p role="alert" className={s.warning}>{error}</p>}
  </dialog>;
}

export default function Cash() {
  return <Suspense fallback={<p>Loading cash…</p>}><CashScreen /></Suspense>;
}

function CashScreen() {
  const query = useQueryClient();
  const params = useSearchParams();
  const fromMove = params.get('move') === '1';
  const from = Number(params.get('from') ?? -1);
  const to = Number(params.get('to') ?? -1);
  const { data, isError, refetch, isFetching } = useQuery({
    queryKey: ['banks'], queryFn: () => api.fetch<State>('/banks'), refetchOnMount: 'always',
  });
  if (isError) return <div role="alert">Cash is unavailable. <button type="button" onClick={() => refetch()}>Retry</button></div>;
  if (!data || (fromMove && isFetching)) return <div className={s.shell}>Loading cash…</div>;
  return <CashPanel data={data} fromMove={fromMove} from={from} to={to} refetch={() => void refetch()} done={result => {
    query.setQueryData(['banks'], result);
    void query.invalidateQueries({ predicate: q => q.queryKey[0] !== 'banks' });
  }} />;
}

function CashPanel({ data, fromMove, from, to, refetch, done }: {
  data: State; fromMove: boolean; from: number; to: number; refetch: () => void; done: (value: State) => void;
}) {
  const banks = active(data);
  const [editor, setEditor] = useState<{ mode: Mode; state: State } | null>(() =>
    fromMove ? {
      mode: banks.length < 2 ? { view: 'add' } : { view: 'transfer', bank: banks[to], source: banks[from] },
      state: data,
    } : null
  );
  const [notice, setNotice] = useState('');
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    if (fromMove) window.history.replaceState(null, '', '/cash');
  }, [fromMove]);
  const plans = banks.filter(b => b.monthly || b.ends || b.rate !== null);
  function open(view: Mode['view'], bank?: Bank) {
    setNotice('');
    setEditor({ mode: { view, bank }, state: data });
  }
  function finish(result: State) {
    done(result);
    setEditor(null);
    setNotice(changeName(result.history[0]) + ' · Saved');
  }
  return <div className={s.shell}>
    <header className={s.row}>
      <h1>Cash</h1>
      <button className={s.secondary} onClick={() => open('add')}><Plus size={17} />Add or switch account</button>
    </header>
    {notice && <p className={s.note} role="status"><Check size={17} />{notice}</p>}
    <div className={s.grid}>
      <section className={s.hero}>
        <div className={s.row}><span className={s.kicker}>Bank balances</span><span className={s.manual}><Landmark size={15} /> Manual</span></div>
        <p className={s.total}>{gbp(data.total)}</p>
        {data.mismatch ? <p className={s.warning}>Cash changed in Portfolio. Confirm the split again to reconcile these balances.</p>
          : !data.ready ? <p className={s.hint}>Your saved total covers all banks. Split it once to track each account.</p> :
            <div className={s.meter} aria-hidden>{banks.map(b => <i key={b.id} style={{ flexGrow: b.balance! }} />)}</div>}
        <div className={s.rows}>
          {banks.map(b => <button key={b.id} className={s.account} onClick={() => open('edit', b)} aria-label={'Edit ' + b.name + ' details'}>
            <AccountIcon bank={b} /><span className={s.bankName}>{b.name}
              <small>{b.confirmed ? 'Checked ' + fmtDate(b.confirmed) : 'Awaiting split'}</small>
            </span>
            <b>{b.balance === null ? '—' : gbp(b.balance)}</b><Pencil size={15} />
          </button>)}
        </div>
        <div className={s.buttons}>
          <button className={s.primary} onClick={() => open('balances')}>{data.ready ? 'Update balances' : data.mismatch ? 'Reconcile balances' : 'Split cash'}<ArrowRight size={17} /></button>
          {banks.length > 1 && <button className={s.secondary} onClick={() => open('transfer')}><ArrowLeftRight size={16} />Move money</button>}
        </div>
      </section>
      <div className={s.plans}>
        {plans.length === 0 && <section className={s.card}><h2>Savings</h2><p className={s.hint}>Choose a bank to set a rate or monthly savings plan.</p></section>}
        {plans.map(b => <section key={b.id} className={s.card}>
          <div className={s.row}><h2>{/savings/i.test(b.name) ? b.name : b.name + ' savings'}</h2><button className={s.iconBtn} aria-label={'Edit ' + b.name + ' savings details'} onClick={() => open('edit', b)}><Pencil size={16} /></button></div>
          <div className={s.stats}>
            <div><span>Interest rate</span><b>{b.rate === null ? '—' : b.rate + '%'}</b></div>
            <div><span>Monthly plan</span><b>{b.monthly ? gbp(b.monthly) : '—'}</b></div>
          </div>
          {b.ends && <Rate today={data.today} ends={b.ends} />}
          <button className={s.link} onClick={() => open('edit', b)}>
            <Bell size={15} />{b.ends ? 'Offer ends ' + date(b.ends) : 'Set promotional end date'}
          </button>
          <p className={s.hint}>Rates never increase the balance automatically. Confirm interest once it lands.</p>
          {data.ready && !!b.monthly && banks.length > 1 &&
            <button className={s.secondary} onClick={() => open('transfer', b)}>Record {gbp(b.monthly)} transfer</button>}
        </section>)}
      </div>
    </div>
    <section className={s.card}>
      <div className={s.row}><h2>Cash activity</h2><Clock3 size={18} /></div>
      {!data.history.length && <p className={s.hint}>Balance checks, transfers and account switches will appear here.</p>}
      <div>{data.history.slice(0, showAll ? undefined : 5).map(event => <details key={event.id} className={s.history}>
        <summary><span>{changeName(event)}<small>{date(event.date)}</small></span>
          <b>{event.kind === 'balances' ? gbp(event.total) : event.amount ? gbp(event.amount) : ''}</b><ChevronDown size={16} /></summary>
        {event.accounts.map(a => <div key={a.id} className={s.row}>
          <span>{a.name}{a.rate !== null && ' · ' + a.rate + '%'}</span><span>{a.balance !== null ? gbp(a.balance) : '—'}</span>
        </div>)}
      </details>)}</div>
      {data.history.length > 5 && <button className={s.link} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show less' : 'Show all activity'}</button>}
    </section>
    {editor && <Editor {...editor} close={() => {setEditor(null); void refetch();}} done={finish} />}
  </div>;
}
