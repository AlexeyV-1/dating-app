import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import "./Admin.css";
import ReportCard from "./ReportCard";
import BanDialog from "./BanDialog";
import { logAdmin } from "./logAdmin";

export default function ReportsPage() {
    const [reports, setReports] = useState([]);
    const [closed, setClosed] = useState([]); // недавние решённые/отклонённые
    const [loadError, setLoadError] = useState(null);
    const [banTarget, setBanTarget] = useState(null);

    const load = async () => {
        const { data: reps, error } = await supabase
            .from("reports")
            .select("*")
            .eq("status", "pending")
            .order("created_at", { ascending: true });

        if (error) {
            console.error("Не удалось загрузить жалобы:", error);
            setLoadError(error.message);
            return;
        }

        // Недавно закрытые — для раздела «Вернуть в работу»
        const { data: closedReps } = await supabase
            .from("reports")
            .select("*")
            .in("status", ["resolved", "rejected"])
            .order("resolved_at", { ascending: false })
            .limit(20);

        const ids = [
            ...new Set(
                (reps ?? [])
                    .concat(closedReps ?? [])
                    .flatMap((r) => [r.reporter_id, r.reported_id])
                    .filter(Boolean)
            ),
        ];

        let byUser = {};
        if (ids.length) {
            const { data: profiles, error: profError } = await supabase
                .from("dating_info")
                .select("user_id, name, photo_url")
                .in("user_id", ids);
            if (profError) console.error("Профили:", profError);
            byUser = Object.fromEntries((profiles ?? []).map((p) => [p.user_id, p]));
        }

        const enrich = (r) => ({
            ...r,
            reported: byUser[r.reported_id],
            reporter: byUser[r.reporter_id],
        });
        setReports((reps ?? []).map(enrich));
        setClosed((closedReps ?? []).map(enrich));
    };

    useEffect(() => {
        load();
    }, []);

    const resolve = async (r) => {
        await supabase
            .from("reports")
            .update({ status: "resolved", resolved_at: new Date().toISOString() })
            .eq("id", r.id);
        await logAdmin("resolve", { reportId: r.id, targetUser: r.reported_id });
        load();
    };

    const dismiss = async (r) => {
        await supabase
            .from("reports")
            .update({ status: "rejected", resolved_at: new Date().toISOString() })
            .eq("id", r.id);
        await logAdmin("reject", { reportId: r.id, targetUser: r.reported_id });
        load();
    };

    const reopen = async (r) => {
        await supabase
            .from("reports")
            .update({ status: "pending", resolved_at: null })
            .eq("id", r.id);
        await logAdmin("reopen", { reportId: r.id, targetUser: r.reported_id });
        load();
    };

    return (
        <div>
            <h2>Жалобы ({reports.length})</h2>

            {loadError && <p className="admin-empty">Ошибка загрузки: {loadError}</p>}

            {reports.map((r) => (
                <ReportCard
                    key={r.id}
                    report={r}
                    onBan={() =>
                        setBanTarget({
                            id: r.reported_id,
                            name: r.reported?.name || "Пользователь",
                            reportId: r.id,
                        })
                    }
                    onResolve={() => resolve(r)}
                    onReject={() => dismiss(r)}
                />
            ))}
            {reports.length === 0 && !loadError && (
                <p className="admin-empty">Очередь пуста 🎉</p>
            )}

            {closed.length > 0 && (
                <>
                    <h2>Недавно закрытые</h2>
                    {closed.map((r) => (
                        <div className="admin-row" key={r.id}>
                            <div className="admin-row-info">
                                <b>{r.reported?.name || "Неизвестный"}</b>
                                {" — "}
                                {r.status === "resolved" ? "решено" : "отклонено"}
                                {r.details && (
                                    <div className="admin-row-sub">«{r.details}»</div>
                                )}
                            </div>
                            <button className="admin-btn" onClick={() => reopen(r)}>
                                Вернуть в работу
                            </button>
                        </div>
                    ))}
                </>
            )}

            {banTarget && (
                <BanDialog
                    userId={banTarget.id}
                    name={banTarget.name}
                    onClose={() => setBanTarget(null)}
                    onDone={async (reason) => {
                        await logAdmin("ban", {
                            reportId: banTarget.reportId,
                            targetUser: banTarget.id,
                            details: reason,
                        });
                        setBanTarget(null);
                        if (banTarget.reportId) await resolve({ id: banTarget.reportId });
                    }}
                />
            )}
        </div>
    );
}