'use client';

import { useQueryClient } from '@tanstack/react-query';
import { initialReads, prepareDestination } from '@/lib/pageQueries';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { BookOpenText, CalendarDays, ChartPie, House, Landmark, LogOut, PanelsTopLeft, Target } from 'lucide-react';

const sections = [
    {label:'Dashboard', short:'Home', href:'/', icon:House},
    {label:'Portfolio', href:'/portfolio', icon:ChartPie},
    {label:'Tracker', href:'/tracker', icon:CalendarDays},
    {label:'Cash', href:'/cash', icon:Landmark},
    {label:'Goals', href:'/goals', icon:Target},
    {label:'Finance plan', short:'Plan', href:'/tracker/plan', icon:BookOpenText},
];

// Next's default prefetch skips the dynamic page payload. Use the same
// full mode as Link prefetch={true}, including on native-only navigation.
const fullRoute = {kind: 'full'} as Parameters<ReturnType<typeof useRouter>['prefetch']>[1];

function allowBackgroundReads() {
    const connection = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
    return !connection?.saveData && !connection?.effectiveType?.includes('2g');
}

// WorthPhone hides the web links. Warm the same routes for both navigation
// methods, only in an authenticated, visible tab. No repeating data sweep.
function usePreparePages(path: string) {
    const client = useQueryClient();
    const router = useRouter();
    const signedIn = path !== '/sign-in';
    const startingPath = useRef(path);
    useEffect(() => {
        if (!signedIn || !allowBackgroundReads()) return;

        const queue = initialReads(client, startingPath.current);
        let running = 0;
        let disposed = false;
        let prepared = false;
        function prepare() {
            if (disposed || document.hidden || !navigator.onLine) return;
            if (!prepared) {
                prepared = true;
                sections.forEach(({href}) => {
                    if (href !== location.pathname) router.prefetch(href, fullRoute);
                });
            }
            while (running < 2 && queue.length) {
                const read = queue.shift()!;
                running++;
                void read().finally(() => { running--; prepare(); });
            }
        }
        // Leave startup, including the chart and first paint, in front.
        const timer = window.setTimeout(prepare, 180);
        document.addEventListener('visibilitychange', prepare);
        window.addEventListener('online', prepare);
        return () => {
            disposed = true;
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', prepare);
            window.removeEventListener('online', prepare);
        };
    }, [client, router, signedIn]);

    // Keep the route just left available too, especially the Dashboard. The
    // server sends no financial data with internal route transitions.
    const previous = useRef(path);
    useEffect(() => {
        const last = previous.current;
        previous.current = path;
        if (last !== path && signedIn && !document.hidden && navigator.onLine &&
            allowBackgroundReads() && sections.some(s => s.href === last)) router.prefetch(last, fullRoute);
    }, [path, router, signedIn]);
}

type PhoneWindow = Window & {
    webkit?: {messageHandlers?: {worth?: {postMessage: (event: {path: string; modal: boolean}) => void}}};
    worthNavigate?: (path: string) => void;
};

// Keep the native tab bar and Next.js route in sync. The bridge carries
// display state only, never credentials, amounts, or arbitrary destinations.
function usePhoneBar(phone: boolean, path: string) {
    const router = useRouter();
    const client = useQueryClient();
    useEffect(() => {
        if (!phone) return;
        const page = window as PhoneWindow;
        const bridge = page.webkit?.messageHandlers?.worth;
        if (!bridge) return;
        let lastModal: boolean | undefined;
        function send() {
            const modal = !!document.querySelector('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]');
            if (modal !== lastModal) {
                lastModal = modal;
                bridge?.postMessage({path, modal});
            }
        }
        page.worthNavigate = (next) => {
            if (lastModal || path === '/sign-in' || !sections.some(s => s.href === next)) return;
            if (path === next) window.scrollTo({top:0});
            else { prepareDestination(client, next); router.push(next); }
        };
        send();
        const watch = new MutationObserver(send);
        watch.observe(document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['open','role','hidden','aria-modal']});
        return () => { watch.disconnect(); delete page.worthNavigate; };
    }, [client, path, phone, router]);
}

export function Navigation({phone, showSignOut}:{phone: boolean; showSignOut: boolean}) {
    const path = usePathname();
    const client = useQueryClient();
    usePhoneBar(phone, path);
    usePreparePages(path);
    const nav = useRef<HTMLElement>(null);
    useEffect(() => {
        const bar = nav.current;
        const selected = bar?.querySelector<HTMLElement>('[aria-current=page]');
        if (!bar || !selected) return;
        const measure = () => {
            const width = Math.max(...Array.from(selected.querySelectorAll('span'), label => label.offsetWidth));
            bar.style.setProperty('--centre', (selected.offsetLeft + selected.offsetWidth / 2)+'px');
            bar.style.setProperty('--span', width+'px');
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(bar);
        bar.querySelectorAll('a,span').forEach(node => observer.observe(node));
        return () => observer.disconnect();
    }, [path]);

    if (path === '/sign-in') return null;
    return <header className="worth-head">
      <div className="worth-bar">
        <Link prefetch={false} onNavigate={() => prepareDestination(client, '/')} className="worth-name"  aria-label="WORTH home" href="/">
          <svg viewBox="0 0 36 36" aria-hidden="true" width="34" height="34">
            <defs><linearGradient id="worth-arc" x2=".8" y2="1"><stop stopColor="#b9eaff"/><stop offset=".43" stopColor="#78baff"/><stop offset="1" stopColor="#347afe"/></linearGradient></defs>
            <path d="M7 28A14.5 14.5 0 1 1 30.1 26" fill="none" stroke="url(#worth-arc)" strokeWidth="4.4"/>
            <path d="M12 24a8.4 8.4 0 0 1 9.4-13" fill="none" stroke="#a0dfff" strokeWidth="3.8"/>
            <circle cx="23.7" cy="18.6" r="3.4" fill="#a0dfff"/>
          </svg>
          WORTH
        </Link>
        {!phone && <nav className="worth-nav" ref={nav} aria-label="Main">
            {sections.map(({href, label, short, icon: Icon}) => (
                <Link key={href} href={href} prefetch={false} onNavigate={() => prepareDestination(client, href)}
                    aria-label={label} aria-current={path === href ? 'page' : undefined}>
                   <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
                   <span className="nav-long">{label}</span><span className="nav-short">{short ?? label}</span>
                </Link>
            ))}
        </nav>}
        {phone && <a className="worth-widgets" href="worth://widgets" aria-label="Show Home Screen widgets">
            <PanelsTopLeft size={16} aria-hidden="true"/>Widgets
        </a>}
        {showSignOut && <form action="/api/sign-out" method="post">
            <button type="submit" className="worth-signout" aria-label="Sign out">
                <LogOut size={15} aria-hidden="true"/><span>Sign out</span>
            </button>
        </form>}
      </div>
    </header>;
}
