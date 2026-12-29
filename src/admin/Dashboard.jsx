import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import "./Admin.css";

export default function Dashboard() {
    const [stats, setStats] = useState(null);

    useEffect(() => {
        Promise.all([
            supabase.from("dating_info").select("*", { count: "exact", head: true }),
            supabase.from("reports").select("*", { count: "exact", head: true })
                .eq("status", "pending"),
            supabase.from("dating_info").select("*", { count: "exact", head: true })
                .gt("banned_until", new Date().toISOString()),
        ]).then(([users, pending, banned]) => {
            setStats({
                users: users.count,
                pendingReports: pending.count,
                banned: banned.count,
            });
        });
    }, []);

    if (!stats) return <p>Загрузка…</p>;

    return (
        <div className="admin-stats">
            {[
                ["Анкет всего", stats.users],
                ["Жалоб в очереди", stats.pendingReports],
                ["Сейчас забанено", stats.banned],
            ].map(([label, value]) => (
                <div className="admin-stat" key={label}>
                    <div className="admin-stat-value">{value ?? 0}</div>
                    <div className="admin-stat-label">{label}</div>
                </div>
            ))}
        </div>
    );
}