'use client';

import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { amount, pounds } from '@/lib/worth';

export default function InteractiveChart({points, range, hidden}: {
    points: {time:number; value:number}[]; range:string; hidden:boolean;
}) {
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
            <AreaChart key={hidden ? 'changes' : 'balances'} data={points} margin={{top:10, left:5, bottom:0, right:4}}>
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
                <YAxis orientation="right" domain={['auto','auto']} width={hidden ? 68 : 57} tickCount={4}
                    tickFormatter={(n:number) => hidden ? amount(n) : range==='24H' || Math.abs(n)<1000 ? pounds(n) : '£'+(n/1000).toFixed(1)+'k'}
                    tickMargin={6} stroke="#97B0CE" fontSize={11} axisLine={false} tickLine={false}/>
                <Tooltip cursor={{stroke:'#A0DFFF50'}} isAnimationActive={false}
                    contentStyle={{background:'#13253C',borderColor:'#355476',borderRadius:12,fontSize:12}}
                    itemStyle={{color:'#A0DFFF'}} formatter={(value) => hidden
                        ? [amount(Number(value),true),'Change from start'] : [pounds(Number(value),true),'Net worth']}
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
