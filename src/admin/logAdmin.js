import { supabase } from "../lib/supabaseClient";

export async function logAdmin(action, { reportId = null, targetUser = null, details = null } = {}) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from("admin_logs").insert({
        admin_id: user.id,
        action,
        report_id: reportId,
        target_user: targetUser,
        details,
    });
    if (error) console.error("Не удалось записать в лог:", error.message);
}