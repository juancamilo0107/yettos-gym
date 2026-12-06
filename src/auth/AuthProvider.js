import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
    const [session, setSession] = useState(null);
    const [profile, setProfile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [recovering, setRecovering] = useState(false);
    const loadProfile = useCallback(async (s) => {
        if (!s) {
            setProfile(null);
            return;
        }
        const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle();
        setProfile(data ?? null);
    }, []);
    useEffect(() => {
        let mounted = true;
        supabase.auth.getSession().then(async ({ data }) => {
            if (!mounted)
                return;
            setSession(data.session);
            await loadProfile(data.session);
            setLoading(false);
            // Limpia el ?code= que deja el enlace de recuperación de contraseña.
            if (window.location.search.includes('code=')) {
                window.history.replaceState(null, '', window.location.pathname + window.location.hash);
            }
        });
        const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
            if (event === 'PASSWORD_RECOVERY')
                setRecovering(true);
            setSession(s);
            // Se difiere para no llamar a Supabase dentro del callback.
            setTimeout(() => loadProfile(s), 0);
        });
        return () => {
            mounted = false;
            sub.subscription.unsubscribe();
        };
    }, [loadProfile]);
    const value = {
        session,
        profile,
        loading,
        recovering,
        refreshProfile: () => loadProfile(session),
        signOut: async () => {
            await supabase.auth.signOut();
            setProfile(null);
        },
        clearRecovery: () => setRecovering(false),
    };
    return _jsx(AuthContext.Provider, { value: value, children: children });
}
export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx)
        throw new Error('useAuth debe usarse dentro de AuthProvider');
    return ctx;
}
