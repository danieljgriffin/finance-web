'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { HistoricalDataPoint, NetWorthDashboardSummary } from '@/lib/apiClient';
import { dashboardPeriod, reportingDate } from '@/lib/portfolioMetrics';
import { pounds, amount, percent, type Period } from '@/lib/worth';
import { tint } from './Attribution';
import s from './Dashboard.module.css';

const ranges = ['24H','1W','1M','3M','6M','1Y','YTD','Max'];
const periods = ['month','year'] as const;

function Chart({ data, message, range, hidden, current }: {
    data: HistoricalDataPoint[]; message: string; range: string; hidden: boolean; current: number;
}) {
    if (hidden) return <div className={s.blank}>History hidden</div>;
    const points = data.map(({date,value}) => {
        // Intraday snapshots are stored as naive UTC in the API.
        const utc = date.includes('T') && !/(Z|[+-]\d\d:\d\d)$/i.test(date) ? date+'Z' : date;
        return { date, value, time:Date.parse(utc) };
    }).filter(p => Number.isFinite(p.value) && Number.isFinite(p.time));
    if (!points.length) return <div role="status" className={s.blank}>{message}</div>;
    // On daily and monthly ranges, end at the same observed balance shown in the header.
    if (['YTD','6M','1Y','Max'].includes(range)) {
        const date = reportingDate();
        if (points[points.length-1].date === date) points[points.length-1].value = current;
        else if (date > points[points.length-1].date) points.push({ date, value:current, time:Date.parse(date) });
    }
    const dateLabel = (value: number, full = false) => {
        const style: Intl.DateTimeFormatOptions = full
            ? { day: 'numeric', month:'short', year:'numeric', ...(['24H','1W'].includes(range) ? {hour:'2-digit',minute:'2-digit'} : {}) }
            : range === '24H' ? {hour:'2-digit',minute:'2-digit'}
            : range === '1W' ? {weekday:'short'}
            : range === '1M' || range === '3M' ? {day:'numeric',month:'short'}
            : range === 'Max' ? {month:'short',year:'2-digit'}
            : {month:'short'};
        return new Date(value).toLocaleString('en-GB', { timeZone:'Europe/London', ...style });
    };
    return (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={points} margin={{top:10, left:5, bottom:0, right:4}}>
                <defs>
                    <linearGradient id="worthArea" x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor="#62A3FF" stopOpacity=".36" />
                        <stop offset="1" stopColor="#62A3FF" stopOpacity="0" />
                    </linearGradient>
                    <linearGradient id="worthTrace">
                        <stop stopColor="#62A3FF"/><stop offset="1" stopColor="#A0DFFF"/>
                    </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#A0DFFF1C"/>
                <XAxis dataKey="time" type="number" domain={['dataMin','dataMax']}
                    tickFormatter={(value:number) => dateLabel(value)}
                    minTickGap={22} height={26} tickMargin={11} stroke="#97B0CE" fontSize={11}
                    axisLine={false} tickLine={false} />
                <YAxis orientation="right" domain={['auto','auto']} width={57} tickCount={4}
                    tickFormatter={(n:number) => range==='24H' || Math.abs(n)<1000 ? pounds(n) : '£'+(n/1000).toFixed(1)+'k'}
                    tickMargin={6} stroke="#97B0CE" fontSize={11} axisLine={false} tickLine={false}/>
                <Tooltip cursor={{stroke:'#A0DFFF50'}} isAnimationActive={false}
                    contentStyle={{background:'#13253C',borderColor:'#355476',borderRadius:12,fontSize:12}}
                    itemStyle={{color:'#A0DFFF'}} formatter={(value) => [pounds(Number(value),true),'Net worth']}
                    labelFormatter={v => dateLabel(Number(v),true)} />
                <Area type="linear" dataKey="value" fill="url(#worthArea)" fillOpacity={1} strokeWidth={2.4}
                    stroke="url(#worthTrace)" isAnimationActive={false}
                    activeDot={{r:4,stroke:'#081321',fill:'#A0DFFF'}}
                    dot={props => <circle key={props.index} cx={props.cx} cy={props.cy}
                        fill="#A0DFFF" r={props.index === points.length - 1 ? 3.6 : 0}/>} />
            </AreaChart>
        </ResponsiveContainer>
    );
}

interface NetWorthCardProps {
    summary: NetWorthDashboardSummary;
    chartData: HistoricalDataPoint[];
    chartMessage: string;
    range: string;
    setRange: (range:string) => void;
    period: Period;
    setPeriod: (period:Period) => void;
    hidden: boolean;
    toggleHidden: () => void;
}

export function NetWorthCard({ summary, chartData, chartMessage, range, setRange, period, setPeriod,
    hidden, toggleHidden }: NetWorthCardProps) {
    const [returns, setReturns] = useState(false);

    return (
        <section className={s.main} aria-label="Net worth and investment returns">
            <div className={s.top}>
                <div>
                    <div className={s.kicker}>
                        Net worth
                        <button type="button" onClick={toggleHidden} aria-label={hidden ? 'Show dashboard values' : 'Hide dashboard values'}>
                            {hidden ? <EyeOff size={17}/> : <Eye size={17}/>}
                        </button>
                    </div>
                    <h1>{hidden ? '••••••' : pounds(summary.total_networth)}</h1>
                </div>
                <div className={s.switch} role="group" aria-label="Comparison" data-return={returns}>
                    <button type="button" aria-pressed={!returns} onClick={() => setReturns(false)}>Change</button>
                    <button type="button" aria-pressed={returns} onClick={() => setReturns(true)}>Return</button>
                </div>
            </div>
            {summary.sync_warning && !hidden && <div className={s.warning} role="status">{summary.sync_warning}</div>}
            <div className={s.numbers} role="group" aria-label="What changed period">
                {periods.map(which => {
                    const metric = dashboardPeriod(summary,which,returns ? 'performance' : 'net_worth');
                    const money = metric?.amount ?? null;
                    const rate = metric?.percent ?? null;
                    return (
                        <button type="button" key={which} onClick={() => setPeriod(which)} aria-pressed={period === which}>
                            <span>This {which}{metric?.estimated && ' · est.'}</span>
                            <div className={s.metrics} key={String(returns)}>
                                {hidden ? <b>••••</b> : <>
                                    <b className={tint(returns ? rate : money)}>{returns ? percent(rate) : amount(money)}</b>
                                    <small className={tint(returns ? money : rate)}>{!metric ? 'Unavailable' : returns ? amount(money) : percent(rate)}</small>
                                </>}
                            </div>
                        </button>
                    );
                })}
            </div>
            <div className={s.graph}>
                <Chart data={chartData} range={range} hidden={hidden} message={chartMessage} current={summary.total_networth} />
            </div>
            <div className={s.history}>
                <h2>Net worth · GBP</h2>
                <div role="group" aria-label="Chart range">
                    {ranges.map(label => (
                        <button type="button" key={label} aria-pressed={range===label} onClick={() => setRange(label)}>{label}</button>
                    ))}
                </div>
            </div>
        </section>
    );
}
