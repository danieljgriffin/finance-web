import { isSignInConfigured } from "@/lib/webAccess";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ invalid?: string }> }) {
    const { invalid } = await searchParams;
    return (
        <section className="grid min-h-[80svh] place-items-center">
            <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-linear-to-br from-[#152e4e] to-[#0a192b] p-7 shadow-xl">
                <h1 className="worth-name">
                    <svg viewBox="0 0 36 36" aria-hidden="true" width="34" height="34">
                        <path d="M7 28A14.5 14.5 0 1 1 30.1 26" fill="none" stroke="#78baff" strokeWidth="4.4"/>
                        <path d="M12 24a8.4 8.4 0 0 1 9.4-13" fill="none" stroke="#a0dfff" strokeWidth="3.8"/>
                        <circle cx="23.7" cy="18.6" r="3.4" fill="#a0dfff"/>
                    </svg>
                    WORTH
                </h1>
                {isSignInConfigured() ? (
                    <form action="/api/sign-in" method="post" className="mt-8 space-y-5">
                        <label className="grid gap-2 text-sm font-medium">
                            Password
                            <input type="password" name="password" autoComplete="current-password" required
                                maxLength={1024} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-base" />
                        </label>
                        {invalid && <p role="alert" className="text-sm text-rose-300">That password didn’t match. Try again.</p>}
                        <button type="submit" className="w-full rounded-full bg-blue-600 px-3 py-3 font-semibold">
                            Sign in
                        </button>
                    </form>
                ) : <p className="mt-4 text-sm text-slate-400">Sign-in is unavailable.</p>}
            </div>
        </section>
    );
}
