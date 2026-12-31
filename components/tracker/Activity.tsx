'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from '@headlessui/react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, Banknote, Check, ChevronDown, Pencil, ChartNoAxesCombined, Clock3, Undo2, X } from 'lucide-react';
import { api } from '@/lib/apiClient';
import { accountRoute, manualBroker, type Movement, type Task } from '@/lib/trackerActions';
import { OrderCashDialog, useOrderCash, type CashReview } from '@/components/investments/OrderCash';
import { reportingDate } from '@/lib/portfolioMetrics';

type Kind = 'pay' | Movement;
type Row = {
    id: number | string; kind: Kind; day: string; amount: number; note?: string | null;
    origin?: string | null; destination?: string | null; editable: boolean;
};
type Banks = {
    accounts: Array<{ name: string; archived: boolean }>;
    history: Array<{ id: string; date: string; kind: string; from_name: string; to_name: string; amount: number }>;
};
type Funding = { day: string; amount: string };
type Sheet = Task | Row;
const money = (n: number) => n.toLocaleString('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: Number.isInteger(Math.round(n * 100) / 100) ? 0 : 2 });
const prettyDate = (s: string) => new Date(s.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });
const titles = { pay: 'Take-home pay', contribution: 'Investment funding', withdrawal: 'Withdrawal', transfer: 'Internal transfer', cash: 'Bank transfer' };
const glyph = { pay: Banknote, contribution: ArrowUpRight, withdrawal: ArrowDownLeft, transfer: ArrowLeftRight, cash: ArrowLeftRight };
const field = 'block w-full min-w-0 max-w-full bg-[#081321] text-[#F2F7FF] border border-white/15 rounded-xl px-3 py-2.5 text-base focus:border-[#62A3FF] font-normal [color-scheme:dark]';
const primary = 'inline-flex justify-center items-center gap-2 text-sm font-semibold bg-[#78B5FF] text-[#081321] hover:bg-[#A0DFFF] rounded-full py-2.5 px-4 transition disabled:opacity-50';
const secondary = 'inline-flex justify-center items-center gap-2 text-sm font-medium bg-[#193553] text-[#CEEAFF] hover:bg-[#21476F] rounded-full py-2.5 px-4 transition disabled:opacity-50';
function Split({ children }: { children: ReactNode }) {
    return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{children}</div>;
}
function Field({ title, children }: { title: string; children: ReactNode }) {
    return <label className="block min-w-0 text-[13px] font-medium text-[#c5d8ed]"><span className="block mb-1.5">{title}</span>{children}</label>;
}
function Values({ amount, day, set, pay = false, dateLabel }: { dateLabel: string; amount: string; day: string; set: (v: Partial<Funding>) => void; pay?: boolean }) {
    return <Split>
        <Field title={pay ? 'Take-home pay (£)' : 'Amount (£)'}>
            <input type="number" inputMode="decimal" min=".01" step=".01" required placeholder="0.00" value={amount} className={field} onChange={e => set({ amount: e.target.value })} />
        </Field>
        <Field title={pay ? 'Date paid' : dateLabel}>
            <input type="date" required value={day} max={reportingDate()} className={field} onChange={e => set({ day: e.target.value })} />
        </Field>
    </Split>;
}
function Choice({ title, value, options, set }: { title: string; value: string; options: string[]; set: (s: string) => void }) {
    return <Field title={title}><select required className={field} value={value} onChange={e => set(e.target.value)}>
        <option disabled value="">Choose account</option>
        {options.map(opt => <option key={opt}>{opt}</option>)}
    </select></Field>;
}

async function correct(row: Row, day: string, amount: number) {
    return api.fetch('/cashflow/activity/' + row.kind + '/' + row.id, { method: 'PATCH', body: JSON.stringify({ day, amount }) });
}

function RecordSheet({ sheet, platforms, banks, rows, cancel, saved }: {
    sheet: Sheet; platforms: string[]; banks: string[]; rows: Row[];
    cancel: () => void; saved: (message: string, undo?: Row, review?: CashReview) => void;
}) {
    const edit = typeof sheet === 'object' ? sheet : undefined;
    const payday = sheet === 'pay';
    const [value, setValue] = useState({ amount: edit ? String(edit.amount) : '', day: edit?.day ?? reportingDate() });
    const [bank, setBank] = useState(banks.find(n => n.toLowerCase().includes('barclay')) ?? banks[0]);
    const [employer, setEmployer] = useState('Tesco');
    const [note, setNote] = useState('');
    const [kind, setKind] = useState<Movement>(sheet === 'move' ? 'transfer' : 'contribution');
    const [investment, setInvestment] = useState('');
    const [other, setOther] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [key] = useState(() => crypto.randomUUID());
    const lock = useRef(false);
    const { origin, destination } = accountRoute(kind, bank, investment, other);
    const intent = edit?.kind ?? (payday ? 'pay' : kind);
    const title = edit ? 'Edit ' + titles[edit.kind].toLowerCase() : payday ? 'Payday' : sheet === 'invest' ? 'Investments' : 'Move money';
    const label = intent === 'contribution' ? 'Date credited by broker' : intent === 'withdrawal' ? 'Date money left broker' : 'Transfer date';
    const choose = (mode: Movement) => {
        if (mode === kind) return;
        setKind(mode);
        setOther('');
        setError('');
    };
    const matches = rows.some(row => row !== edit && row.kind === intent && row.day === value.day &&
        Number(row.amount) === Number(value.amount) && (!row.destination || row.destination === (edit?.destination ?? destination)) &&
        (!row.origin || row.origin === (edit?.origin ?? origin)));
    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (lock.current || (!edit && !payday && (kind === 'cash' || !origin || !destination || origin === destination))) return;
        setError('');
        lock.current = true;
        setBusy(true);
        try {
            const amount = Number(value.amount);
            if (edit) {
                await correct(edit, value.day, amount);
                saved('Activity updated. Check any balances you entered separately.', edit);
            } else if (payday) {
                await api.fetch('/cashflow/payday', { method: 'POST', body: JSON.stringify([{
                    entry_key: key, income_amount: amount, income_date: value.day,
                    note: [employer.trim() + ' → ' + bank, note.trim()].filter(Boolean).join(' · ')
                }]) });
                saved('Pay recorded. Confirm your bank balances in Cash.');
            } else {
                if (kind === 'contribution') {
                    await api.fetch('/cashflow/tracker-entries', {
                        method: 'POST', body: JSON.stringify({
                            entry_key: key, investment_amount: amount, investment_date: value.day,
                            destination_platform: destination, source_platform: origin, note: note.trim() || null,
                        })
                    });
                } else if (kind !== 'cash') {
                    await api.createCashflowMovement({
                        event_key: key, amount, effective_date: value.day, flow_type: kind,
                        source_platform: origin, destination_platform: destination, note: note.trim() || undefined
                    });
                }
                const message = kind === 'contribution' ? 'Deposit recorded.' : kind === 'withdrawal' ? 'Withdrawal recorded.' : 'Transfer recorded.';
                const review = manualBroker(destination) ? { platform: destination, deposit: amount, saved: message } : undefined;
                saved(message + ' Check both account balances.', undefined, review);
            }
        } catch (failure) {
            setError(String(failure).includes('409') ? 'This conflicts with a saved entry. Check Activity before retrying.' : 'Unable to save. Check your amounts and dates, then try again.');
        } finally { lock.current = false; setBusy(false); }
    };
    const modes: [Movement, string][] = sheet === 'invest' ?
        [['contribution', 'Deposit'], ['withdrawal', 'Withdraw']] : [['transfer', 'Investments'], ['cash', 'Bank accounts']];
    const first = kind === 'contribution' || kind === 'cash' ? banks : platforms;
    const second = kind === 'withdrawal' || kind === 'cash' ? banks : platforms;
    const selectFrom = (v: string) => {
        if (kind === 'contribution' || kind === 'cash') setBank(v);
        else setInvestment(v);
        if (other === v) setOther('');
    };
    const selectTo = kind === 'contribution' ? setInvestment : kind === 'withdrawal' ? setBank : setOther;
    return <Dialog open onClose={() => { if (!busy) cancel() }} className="relative z-[110]">
        <DialogBackdrop className="fixed inset-0 bg-[#030a15]/75 backdrop-blur-md" />
        <div className="fixed inset-0 overflow-auto flex items-start py-6 px-3 sm:p-8">
            <DialogPanel transition className="m-auto w-full max-w-lg min-w-0 rounded-3xl p-5 sm:p-6 border border-white/10 bg-[#10223a] text-[#F2F7FF] motion-safe:transition motion-safe:data-[closed]:scale-95 motion-safe:data-[closed]:opacity-0">
                <header className="flex items-center justify-between mb-4">
                    <DialogTitle className="text-2xl tracking-tight font-semibold">{title}</DialogTitle>
                    <button type="button" aria-label="Close" onClick={cancel} className="p-2 rounded-full hover:bg-white/10" disabled={busy}><X size={18} /></button>
                </header>
                <form onSubmit={submit} className="space-y-4">
                    {edit ? <p className="text-sm text-[#A0DFFF]">{description(edit)}</p> : payday ? <>
                        <p className="text-slate-300 text-sm">Enter what reached your bank. Record any deposits separately in Investments.</p>
                        <Split>
                            <Field title="Paid by"><input className={field} value={employer} maxLength={50} required pattern=".*\S.*" onChange={e => setEmployer(e.target.value)} /></Field>
                            <Choice title="Paid into" value={bank} options={banks} set={setBank} />
                        </Split>
                    </> : <>
                        <div role="group" aria-label={sheet==='move' ? 'Between accounts' : 'Direction'} className="grid grid-cols-2 p-1 bg-[#081321] rounded-xl gap-1">
                            {modes.map(([mode,name]) => <button type="button" key={mode} onClick={()=>choose(mode)}
                                aria-pressed={kind===mode} className="py-2.5 text-sm font-medium text-slate-400 rounded-lg aria-pressed:text-[#CEE6FF] aria-pressed:bg-[#1d3959]">{name}</button>)}
                        </div>
                        <p className="text-sm text-slate-300">{kind === 'contribution' ? 'New money from your bank. Use the day it reached the investment account, even if the order is still pending.' :
                            kind === 'withdrawal' ? 'Money taken out to your bank. If you sold shares and kept the proceeds at the broker, just update Portfolio.' :
                            kind === 'transfer' ? 'For direct transfers between investment accounts. This keeps your total funding and investment return unchanged once both balances match.' :
                            'Move money between two banks. Confirm the transfer in Cash to update both balances together.'}</p>
                        <Split>
                            <Choice title="From" value={origin} options={first} set={selectFrom}/>
                            <Choice title="To" value={destination} options={second.filter(n=>n!==origin)} set={selectTo}/>
                        </Split>
                    </>}
                    {sheet === 'move' && kind === 'cash' ?
                        destination ? <Link href={'/cash?move=1&from=' + banks.indexOf(origin) + '&to=' + banks.indexOf(destination)} className={primary}>Continue in Cash <ArrowRight size={16} /></Link>
                            : banks.length < 2 ? <Link className={secondary} href="/cash">Add a bank account in Cash</Link> : null
                    : <>
                        <Values {...value} set={part=>setValue({...value,...part})} pay={intent === 'pay'} dateLabel={label}/>
                        {!edit && <Field title="Note (optional)"><input className={field} value={note} maxLength={275} onChange={e => setNote(e.target.value)} /></Field>}
                        <p className="text-[13px] leading-relaxed rounded-xl bg-[#081321]/60 p-3 text-slate-300">
                            {edit ? 'This changes the dated entry and linked totals. Check balances separately.' :
                            payday ? 'Payday updates your income. Confirm the actual bank balance in Cash.' :
                            manualBroker(destination) ? 'Next, check broker cash including money awaiting shares. Update the sending balance separately.' :
                            'This records the movement only. Check the actual balances in Cash or Portfolio.'}
                        </p>
                        {matches && <label key={JSON.stringify([intent,value,origin,destination])} className="flex items-start gap-3 rounded-xl p-3 text-sm bg-amber-300/10 text-amber-100">
                            <input type="checkbox" required className="size-4 mt-0.5 shrink-0"/>
                            <span>There’s already a matching {money(Number(value.amount))} entry. I’ve checked this is a separate payment.</span>
                        </label>}
                        {error && <p role="alert" className="text-[#ffa5a1] text-sm">{error}</p>}
                        <div className="flex gap-3 justify-end pt-1">
                            <button type="button" onClick={cancel} className={secondary} disabled={busy}>Cancel</button>
                            <button type="submit" className={primary} disabled={busy}>{busy ? 'Saving…' : edit ? 'Save changes' : payday ? 'Save payday' :
                                kind === 'contribution' ? 'Record deposit' : kind === 'withdrawal' ? 'Record withdrawal' : 'Record transfer'}</button>
                        </div>
                    </>}
                </form>
            </DialogPanel>
        </div>
    </Dialog>;
}
function description(row: Row) {
    if (row.kind === 'pay') return row.note || 'Income received';
    const route = [row.origin, row.destination].filter(Boolean).join(' → ');
    return [route, row.note].filter(Boolean).join(' · ') || 'Investment account';
}
export function Activity({ platforms }: { platforms: string[] }) {
    const cache = useQueryClient();
    const [sheet, setSheet] = useState<Sheet | null>(null);
    const [review, setReview] = useState<CashReview>();
    const orders = useOrderCash();
    const [visible, setVisible] = useState(4);
    const [notice, setNotice] = useState('');
    const [undo, setUndo] = useState<Row>();
    const [undoing, setUndoing] = useState(false);
    const today = reportingDate(), y = today.slice(0, 4), m = today.slice(0, 7);
    const activities = useQuery({ queryKey: ['worthActivity'], queryFn: () => api.fetch<Row[]>('/cashflow/activity') });
    const income = useQuery({ queryKey: ['worthIncome'], queryFn: () => api.getIncomeData() });
    const accounts = useQuery({ queryKey: ['banks'], queryFn: () => api.fetch<Banks>('/banks') });
    const banks = accounts.data?.accounts.filter(a => !a.archived).map(a => a.name) ?? [];
    const cash: Row[] = (accounts.data?.history ?? []).filter(e => ['transfer', 'switch'].includes(e.kind)).map(e => ({
        kind: 'cash', day: e.date.slice(0, 10), id: e.id, amount: e.amount, origin: e.from_name, destination: e.to_name, editable: false
    }));
    const rows = [...(activities.data ?? []), ...cash].sort((a, b) => b.day.localeCompare(a.day));
    const payments = rows.filter(r => r.kind === 'pay' && r.day.startsWith(m));
    const pay = payments.reduce((a, r) => a + r.amount, 0);
    const payDetail = payments.length === 0 ? 'No pay recorded this month' :
        payments.length === 1 ? 'Paid ' + prettyDate(payments[0].day) :
        payments.length + ' payments · Latest ' + money(payments[0].amount) + ' on ' + prettyDate(payments[0].day);
    const year = income.data?.find(item => item.year === y);
    const withdrawals = rows.filter(r => r.kind === 'withdrawal' && r.day.startsWith(y)).reduce((a, r) => a + r.amount, 0);
    const net = Number(year?.investment ?? 0) - withdrawals;
    const ready = !!activities.data && !!year;
    const cards = [
        { label: new Date(today + 'T12:00:00Z').toLocaleString('en-GB', { month: 'long' }) + ' pay', value: pay, detail: payDetail },
        { label: y + ' take-home pay', value: year?.income, detail: money(income.data?.reduce((s, item) => s + Number(item.income), 0) ?? 0) + ' all time' },
        { label: 'Investment funding', value: net, detail: y + ' net · ' + money(Number(year?.investment ?? 0)) + ' in · ' + money(withdrawals) + ' out' }
    ];
    const open = (mode: Sheet) => { setSheet(mode); setNotice(''); setUndo(undefined) };
    useEffect(() => {
        const action = new URLSearchParams(window.location.search).get('action');
        if (action === 'payday' || action === 'move' || action === 'invest') {
            const requested: Task = action === 'payday' ? 'pay' : action;
            const timer = window.setTimeout(() => setSheet(requested), 0);
            return () => window.clearTimeout(timer);
        }
    }, []);
    const refresh = (message: string, previous?: Row, cashReview?: CashReview) => {
        setReview(cashReview);
        setSheet(null); setNotice(message); setUndo(previous);
        void cache.invalidateQueries();
    };
    const revert = async () => {
        if (!undo || undoing) return;
        setUndoing(true);
        try { await correct(undo, undo.day, undo.amount); refresh('Original entry restored.') }
        catch { setNotice('Could not undo the change. Please check Activity.') }
        finally { setUndoing(false) }
    };
    return <section aria-label="Pay and funding" className="space-y-4 text-[#F2F7FF]">
        <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline flex-wrap gap-y-1 gap-x-5">
                <h1 className="text-3xl font-semibold tracking-[-0.045em]">Tracker</h1>
                <div className="flex gap-4 text-[13px] text-[#a0dfff]">
                    <a href="#yearly" className="flex items-center gap-1 hover:underline">Monthly table <ChevronDown size={13} /></a>
                    <a href="#income" className="flex items-center gap-1 hover:underline">Income vs investments <ChevronDown size={13} /></a>
                </div>
            </div>
            <div id="record-activity" tabIndex={-1} className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full lg:w-auto">
                {([
                    ['pay', Banknote, 'Payday', 'Take-home pay'],
                    ['invest', ChartNoAxesCombined, 'Investments', 'Deposit or withdraw'],
                    ['move', ArrowLeftRight, 'Move money', 'Between accounts'],
                ] as const).map(([mode, Icon, label, detail]) =>
                    <button key={mode} aria-label={label} disabled={!accounts.data || !activities.data}
                        onClick={() => open(mode)}
                        className="py-3 px-1 sm:px-4 rounded-2xl bg-[#132b46] border border-[#89c3ff]/15 hover:bg-[#1b3b60] hover:border-[#89c3ff]/40 transition flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3 text-center sm:text-left disabled:opacity-50">
                        <Icon size={19} className="text-[#9ed6ff] shrink-0"/>
                        <span><span className="block font-semibold text-[clamp(11px,3.3vw,14px)]">{label}</span>
                        <span className="block mt-0.5 text-[11px] sm:text-xs text-[#aec5df] leading-tight text-balance">{detail}</span></span>
                    </button>)}
            </div>
        </header>
        <div className="grid overflow-hidden rounded-3xl bg-gradient-to-br from-[#172e4c] to-[#0e2036] border border-white/[.09] sm:grid-cols-3">
            {cards.map((card, i) => <div key={card.label} className="flex items-center justify-between gap-x-3 flex-wrap sm:block py-4 sm:py-5 px-5 border-white/10 border-b last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
                <div className="text-[13px] text-[#B9CDE2] font-medium">{card.label}</div>
                <div className={'text-xl sm:text-[clamp(18px,2.2vw,30px)] leading-tight tracking-[-0.04em] tabular-nums font-semibold sm:my-2 ' + (i === 2 ? 'text-[#A0DFFF]' : '')}>{ready ? money(Number(card.value)) : '—'}</div>
                <div className="mt-1 text-xs text-[#a6bed6] w-full">{ready ? card.detail : 'Loading activity…'}</div>
            </div>)}
        </div>
        {orders.data?.filter(r => r.waiting > 0).map(r =>
            <div key={r.platform} className="flex items-center justify-between gap-3 flex-wrap py-3 px-4 text-sm rounded-2xl bg-[#123052] border border-[#78b5ff]/25">
                <div className="flex items-start gap-3">
                    <Clock3 className="text-[#a0dfff] mt-0.5 shrink-0" size={18}/>
                    <div><p className="font-semibold">{money(r.waiting)} awaiting shares · {r.platform}</p>
                    <p className="text-xs text-slate-300 mt-1">Already counted in broker cash. When filled, update the shares and reduce the waiting amount.</p></div>
                </div>
                <Link href={'/portfolio#account-' + encodeURIComponent(r.platform)} className="inline-flex gap-1 items-center text-[#a0dfff] hover:underline">Open Portfolio <ArrowRight size={15}/></Link>
            </div>
        )}
        <div className="rounded-3xl border border-white/[.09] bg-[#0e1e33] px-4 sm:px-6">
            <div className="py-4 flex items-center justify-between gap-2 flex-wrap">
                <h2 className="font-semibold tracking-tight text-lg">Activity</h2>
                <Link href="/cash" className="text-[#a0dfff] hover:underline text-[13px] inline-flex items-center gap-1">Review cash balances <ArrowRight size={14} /></Link>
            </div>
            {notice && <div role="status" className="flex items-center justify-between gap-2 mb-3 text-sm rounded-xl bg-[#62A3FF]/10 text-[#C6E4FF] py-2 px-3"><span className="flex gap-2 items-center"><Check size={16} className="shrink-0"/>{notice}</span>{undo && <button disabled={undoing} className="inline-flex items-center gap-1.5 py-1" onClick={revert}><Undo2 size={15} /> Undo</button>}</div>}
            {(activities.isError || income.isError || accounts.isError) && <p role="alert" className="text-[#ff958e] pb-4">Unable to load Tracker. Please refresh.</p>}
            {ready && !rows.length && <p className="pb-4 text-sm text-[#a6bed6]">No dated activity yet.</p>}
            {rows.slice(0, visible).map(row => {
                const Icon = glyph[row.kind];
                const date = prettyDate(row.day);
                return <div key={row.kind + '-' + row.id} className="border-t border-white/[.08] flex items-center gap-2 sm:gap-4 py-3 text-sm">
                    <div className={'hidden sm:grid place-items-center size-9 rounded-full flex-none ' + (row.kind === 'pay' ? 'bg-[#67E1B4]/10 text-[#67E1B4]' : 'bg-[#62A3FF]/10 text-[#a0dfff]')}><Icon size={17} /></div>
                    <div className="flex-1 min-w-0">
                        <p className="font-medium">{titles[row.kind]}</p>
                        <p className="text-xs text-[#abc1d9] break-words mt-0.5">{description(row)}<span className="sm:hidden"> · {date}</span></p>
                        {row.destination && manualBroker(row.destination) && (row.kind === 'contribution' || row.kind === 'transfer') &&
                            <button className="text-xs py-1.5 text-[#a0dfff] hover:underline inline-flex items-center gap-1"
                                onClick={()=>setReview({platform: row.destination!, deposit: row.day === today ? row.amount : undefined})}>
                                Check cash <ArrowRight size={13}/>
                            </button>}
                    </div>
                    <time className="hidden sm:block text-[13px] text-[#abc1d9]" dateTime={row.day}>{date}</time>
                    <span className="tabular-nums text-right font-medium sm:min-w-[110px]">{money(row.amount)}</span>
                    {row.editable ? <button type="button" aria-label={'Edit ' + titles[row.kind] + ' ' + date + ' ' + money(row.amount)} onClick={() => open(row)} className="grid place-items-center rounded-full size-9 shrink-0 text-[#A0DFFF] hover:bg-white/10"><Pencil size={15} /></button> : <span className="size-9" />}
                </div>
            })}
            {rows.length > 4 && <button className="w-full py-3 text-[13px] border-t border-white/[.08] text-[#A0DFFF] flex justify-center items-center gap-1.5 hover:text-white" onClick={() => setVisible(visible >= rows.length ? 4 : rows.length)}>{visible >= rows.length ? 'Show less' : 'View all activity (' + rows.length + ')'}<ChevronDown size={15} className={visible >= rows.length ? 'rotate-180' : ''} /></button>}
        </div>
        {sheet && accounts.data && <RecordSheet sheet={sheet} platforms={platforms} rows={rows} banks={banks.length ? banks : ['Cash']} cancel={() => setSheet(null)} saved={refresh} />}
        {review && <OrderCashDialog review={review} close={(saved)=>{
            setReview(undefined);
            if (saved) {
                setNotice('Broker cash confirmed. Check both accounts against their actual balances.');
                setUndo(undefined);
            }
        }}/>}
    </section>
}
