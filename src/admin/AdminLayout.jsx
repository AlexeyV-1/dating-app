import { NavLink, Outlet } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import "./Admin.css";

export default function AdminLayout() {
    return (
        <div className="admin">
            <h1>Админка</h1>
            <nav className="admin-tabs">
                <NavLink to="/admin" end>Обзор</NavLink>
                <NavLink to="/admin/reports">Жалобы</NavLink>
                <NavLink to="/admin/users">Пользователи</NavLink>
                <NavLink to="log" end>Лог</NavLink>
            </nav>
            <Outlet />
        </div>
    );
}