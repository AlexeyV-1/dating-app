import { useEffect, useState } from 'react';
import { supabase } from "../lib/supabaseClient";

export function useBanStatus() {
  const [ban, setBan] = useState(null); // null = не забанен

  useEffect(() => {
    let cancelled = false;

    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || cancelled) return;
      const { data: rows } = await supabase
        .from('dating_info')
        .select('banned_until, ban_reason')
        .eq('user_id', data.user.id)
        .not('banned_until', 'is', null)
        .order('banned_until', { ascending: false })
        .limit(1);
      if (cancelled) return;
      const p = rows?.[0];
      setBan(
        p?.banned_until && new Date(p.banned_until) > new Date()
          ? { until: p.banned_until, reason: p.ban_reason }
          : null
      );
    });

    return () => { cancelled = true; };
  }, []);

  return ban;
}

export function BanScreen({ ban }) {
  const until = new Date(ban.until).toLocaleString('ru-RU');
  return (
    <div style={{ maxWidth: 420, margin: '80px auto', textAlign: 'center' }}>
      <h2>Аккаунт заблокирован</h2>
      <p>Причина: {ban.reason || 'нарушение правил'}</p>
      <p>До: {until}</p>
      <button onClick={() => supabase.auth.signOut()}>Выйти</button>
    </div>
  );
}

export function BanGuard({ children }) {
  const ban = useBanStatus();
  if (ban) return <BanScreen ban={ban} />;
  return children;
}