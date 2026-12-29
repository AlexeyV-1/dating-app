import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import BanDialog from "./BanDialog";
import { logAdmin } from "./logAdmin";
import "./Admin.css";

export default function UsersPage() {
    const [users, setUsers] = useState([]);
    const [search, setSearch] = useState("");
    const [banTarget, setBanTarget] = useState(null);
    const [busyId, setBusyId] = useState(null);

    const load = async () => {
        const { data, error } = await supabase
            .from("dating_info")
            .select("user_id, name, age, photo_url, role")
            .order("name", { ascending: true });

        if (error) {
            console.error("Не удалось загрузить пользователей:", error);
            return;
        }
        setUsers(data ?? []);
    };

    useEffect(() => {
        load();
    }, []);

    const setRole = async (u, newRole, action, details) => {
        setBusyId(u.user_id);
        const { error } = await supabase
            .from("dating_info")
            .update({ role: newRole })
            .eq("user_id", u.user_id);
        if (error) {
            console.error("Не удалось изменить роль:", error);
        } else {
            await logAdmin(action, { targetUser: u.user_id, details });
        }
        setBusyId(null);
        load();
    };

    const filtered = users.filter((u) =>
        (u.name ?? "").toLowerCase().includes(search.trim().toLowerCase())
    );

    return (
        <div>
            <h2>Пользователи</h2>

            <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по имени..."
                style={{
                    width: "100%",
                    maxWidth: 320,
                    padding: "10px 14px",
                    borderRadius: 10,
                    border: "1px solid #ddd",
                    marginBottom: 16,
                }}
            />

            {filtered.map((u) => {
                const isBanned = u.role === "banned";
                const isAdmin = u.role === "admin";

                return (
                    <div className="admin-row" key={u.user_id}>
                        <div className="admin-row-info" style={{ display: "flex", gap: 12, alignItems: "center" }}>
                            {u.photo_url && (
                                <img
                                    src={u.photo_url}
                                    alt=""
                                    style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover" }}
                                />
                            )}
                            <div>
                                <b>{u.name || "Без имени"}</b>
                                {u.age ? `, ${u.age}` : ""}
                                {isAdmin && <span style={{ color: "#e5484d", fontWeight: 600 }}> — админ</span>}
                                {isBanned && (
                                    <span
                                        style={{
                                            marginLeft: 8,
                                            fontSize: 12,
                                            color: "#fff",
                                            background: "#e5484d",
                                            padding: "2px 10px",
                                            borderRadius: 999,
                                        }}
                                    >
                                        Забанен
                                    </span>
                                )}
                            </div>
                        </div>

                        <div style={{ display: "flex", gap: 8 }}>
                            {isBanned ? (
                                <button
                                    className="admin-btn"
                                    disabled={busyId === u.user_id}
                                    onClick={() => setRole(u, "user", "unban")}
                                    style={{ borderColor: "#2e7d32", color: "#2e7d32" }}
                                >
                                    Разбан
                                </button>
                            ) : (
                                <button
                                    className="admin-btn"
                                    disabled={busyId === u.user_id || isAdmin}
                                    onClick={() =>
                                        setBanTarget({ id: u.user_id, name: u.name || "Пользователь" })
                                    }
                                >
                                    Бан
                                </button>
                            )}
                            <button
                                className="admin-btn"
                                disabled={busyId === u.user_id}
                                onClick={() =>
                                    isAdmin
                                        ? setRole(u, "user", "remove_admin")
                                        : setRole(u, "admin", "make_admin")
                                }
                            >
                                {isAdmin ? "Снять админа" : "Сделать админом"}
                            </button>
                        </div>
                    </div>
                );
            })}

            {filtered.length === 0 && <p className="admin-empty">Никого не найдено.</p>}

            {banTarget && (
                <BanDialog
                    userId={banTarget.id}
                    name={banTarget.name}
                    onClose={() => setBanTarget(null)}
                    onDone={() => {
                        setBanTarget(null);
                        load();
                    }}
                />
            )}
        </div>
    );
}