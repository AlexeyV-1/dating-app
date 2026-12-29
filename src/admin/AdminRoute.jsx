import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from "../lib/supabaseClient";

export default function AdminRoute({ children }) {
    const [state, setState] = useState({ loading: true, ok: false });

    useEffect(() => {
        supabase.auth.getUser().then(async ({ data }) => {
            if (!data.user) return setState({ loading: false, ok: false });
            const { data: rows } = await supabase
                .from('dating_info')
                .select('role')
                .eq('user_id', data.user.id)
                .order('banned_until', { ascending: false, nullsFirst: false })
                .limit(1);
            setState({ loading: false, ok: rows?.[0]?.role === 'admin' });
        });
    }, []);

    if (state.loading) return <p>Проверяем права…</p>;
    if (!state.ok) return <Navigate to="/" replace />;
    return children;
}