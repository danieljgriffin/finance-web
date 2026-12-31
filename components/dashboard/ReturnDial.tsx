'use client';

import { useId, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, type PortfolioPerformancePeriod } from '@/lib/apiClient';
import { DEFAULT_TARGET, REDLINE_BARS, returnScale } from '@/lib/worth';
import s from './Dashboard.module.css';

const targetKey = ['goals', 'return-target'];
type Target = { percent: number };

function useTarget() {
    return useQuery({
        queryKey: targetKey,
        queryFn: () => api.fetch<Target>('/goals/return-target'),
        staleTime: 30000,
        refetchInterval: 60000,
    });
}

export function TargetSettings() {
    const target = useTarget();
    const cache = useQueryClient();
    const [editing, setEditing] = useState(false);
    const save = useMutation({
        mutationFn: (percent: number) => api.fetch<Target>('/goals/return-target', {
            method: 'PUT', body: JSON.stringify({percent}),
        }),
        onSuccess: async next => {
            await cache.cancelQueries({queryKey:targetKey});
            cache.setQueryData(targetKey, next);
            setEditing(false);
        },
    });

    return (
        <div className={s.settings}>
            <h2>Annual portfolio return</h2>
            <p>Investment performance after recorded deposits and withdrawals. Bank cash is excluded.</p>
            <p>The dial lights up in blue to your target, then red for every additional gain.</p>
            {editing ? (
                <form onSubmit={event => {
                    event.preventDefault();
                    if (!save.isPending) save.mutate(Number(new FormData(event.currentTarget).get('rate')));
                }}>
                    <label>Target (%)
                        <input type="number" name="rate" autoFocus required min="0.1" max="100" step="0.01" defaultValue={target.data?.percent}/>
                    </label>
                    <button disabled={save.isPending} type="submit">{save.isPending ? 'Saving…' : 'Save target'}</button>
                    <button disabled={save.isPending} type="button" onClick={() => { setEditing(false); save.reset(); }}>Cancel</button>
                    {save.isError && <span role="alert">Couldn’t save your return target. Please try again.</span>}
                </form>
            ) : target.data ? (
                <button className={s.editTarget} onClick={() => setEditing(true)}>Edit {target.data.percent}% target</button>
            ) : target.isError ? (
                <button className={s.editTarget} onClick={() => void target.refetch()}>Retry loading target</button>
            ) : null}
        </div>
    );
}

function GaugeFace({ value, target, caption, hidden, hasTarget }: {
    value: number | null; target: number; caption: string; hidden: boolean; hasTarget: boolean;
}) {
    const id = useId().replaceAll(':','');
    const { rate, blue, red, ceiling } = returnScale(value, target);
    const label = hidden ? '••••' : rate == null ? '—' : rate.toFixed(2) + '%';
    const angle = (i: number) => -139 + 278 * i / REDLINE_BARS;

    return (
        <div className={s.face}>
            <svg viewBox="0 0 200 200" aria-hidden="true">
                <defs>
                    <linearGradient id={id+'rim'} x1="0" y1="0" x2=".8" y2="1">
                        <stop stopColor="#EEF9FF" stopOpacity=".38"/>
                        <stop offset=".32" stopColor="#DFEEFF" stopOpacity=".04"/>
                        <stop offset=".76" stopColor="#DFEEFF" stopOpacity=".27"/>
                        <stop offset="1" stopColor="#DFEEFF" stopOpacity=".09"/>
                    </linearGradient>
                    <radialGradient id={id+'core'}>
                        <stop offset=".56" stopColor="#142940"/>
                        <stop offset="1" stopColor="#081321"/>
                    </radialGradient>
                </defs>
                <circle cx="100" cy="100" r="92" fill="#06101E"/>
                <circle cx="100" cy="100" r="91" stroke={'url(#'+id+'rim)'} fill="none" strokeWidth="1.4"/>
                <circle cx="100" cy="100" r="68" fill={'url(#'+id+'core)'} stroke={'url(#'+id+'rim)'} strokeWidth="1.4"/>
                {Array.from({ length: 11 }, (_, i) => (
                    <path key={i} d="M100 36v6" stroke="#8FA9C5" strokeWidth="1.2"
                        transform={'rotate('+angle(i*REDLINE_BARS/10)+' 100 100)'} />
                ))}
                {Array.from({ length: REDLINE_BARS }, (_, i) => {
                    const engaged = hasTarget && i < blue + red;
                    const excess = engaged && i >= ceiling;
                    const blueStroke = 'hsl('+(216 - 17*i/ceiling)+' 100% '+(68+13*i/ceiling)+'%)';
                    return (
                        <line key={i} x1="100" y1="15" x2="100" y2="25" strokeLinecap="round"
                            strokeWidth={excess ? 3.2 : 2.85}
                            stroke={excess ? '#FF424B' : engaged ? blueStroke : '#263447'}
                            className={excess ? s.hot : undefined}
                            style={{ transitionDelay: (engaged ? i : REDLINE_BARS - i)*3+'ms' }}
                            transform={'rotate('+angle(i+.5)+' 100 100)'} />
                    );
                })}
                {hasTarget && <path d="M100 7l4 5-4 5-4-5Z" fill="#A0DFFF"
                    transform={'rotate('+angle(ceiling)+' 100 100)'}/>}
                {hasTarget && rate != null && rate >= 0 &&
                    <g className={s.needle} style={{ transform: 'rotate('+angle(blue + red)+'deg)' }}>
                        <circle cx="100" cy="20" r="4" fill="#F2F7FF"/>
                    </g>}
            </svg>
            <div className={s.faceText} aria-live="polite">
                <b className={label.length > 7 ? s.smallDial : ''}>{label}</b>
                <span>{caption}</span>
            </div>
        </div>
    );
}

export function ReturnDial({ year, privateMode = false }: {
    year?: PortfolioPerformancePeriod; privateMode?: boolean;
}) {
    const target = useTarget();
    const value = privateMode || year?.status === 'unavailable' ? null : year?.percent ?? null;
    const caption = privateMode ? 'Hidden' : value == null ? 'Unavailable'
        : year?.status === 'estimated' ? 'YTD · est.' : 'Year to date';

    return (
        <section className={s.instrument} aria-label="Annual investment return">
            <div className={s.dialTitle}>Annual return</div>
            <GaugeFace value={value} caption={caption} hidden={privateMode} target={target.data?.percent ?? DEFAULT_TARGET}
                hasTarget={!!target.data} />
            <span className={s.threshold}>{target.data ? <><i/> {target.data.percent}% target</>
                : target.isError ? 'Target unavailable' : 'Loading target…'}</span>
        </section>
    );
}
