import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import "./Admin.css";

const ACTION_LABELS = {
    ban: "Бан",
    unban: "Разбан",
    resolve: "Жалоба решена",
    reject: "Жалоба отклонена",
    reopen: "Жалоба возвращена в работу",
    make_admin: "Назначен админом",
    remove_admin: "Снят с админки",
};

export default function LogPage() {
    const [logs, setLogs] = useState([]);

    useEffect(() => {
        (async () => {
            const { data: logsData } = await supabase
                .from("admin_logs")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(100);
            if (!logsData) return setLogs([]);

            const ids = [
                ...new Set(logsData.flatMap((l) => [l.admin_id, l.target_user]).filter(Boolean)),
            ];
            const { data: profiles } = await supabase
                .from("dating_info")
                .select("user_id, name")
                .in("user_id", ids);
            const byUser = Object.fromEntries((profiles ?? []).map((p) => [p.user_id, p]));

            setLogs(logsData.map((l) => ({ ...l, admin: byUser[l.admin_id], target: byUser[l.target_user] })));
        })();
    }, []);

    return (
        <div>
            <h2>Лог действий</h2>
            {logs.map((l) => (
                <div className="admin-row" key={l.id}>
                    <div className="admin-row-info">
                        <b>{ACTION_LABELS[l.action] ?? l.action}</b>
                        {l.target && <> — {l.target.name}</>}
                        {l.details && (
                            <div className="admin-row-sub">«{l.details}»</div>
                        )}
                    </div>
                    <div className="admin-row-sub">
                        {l.admin?.name ?? "—"},{" "}
                        {new Date(l.created_at).toLocaleString("ru-RU", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                        })}
                    </div>
                </div>
            ))}
            {logs.length === 0 && <p className="admin-empty">Пока пусто.</p>}
        </div>
    );
}
