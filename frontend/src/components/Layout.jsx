import { Link, NavLink, useNavigate } from "react-router-dom";
import { FilePlus2, Files, UsersRound, UserCog, LogOut, LayoutGrid, KeyRound } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { LUVA_LOGO } from "../lib/api";
import { Button } from "./ui/button";
import ChangePasswordDialog from "./ChangePasswordDialog";

const navBase =
  "flex items-center gap-3 px-4 py-2.5 rounded-md text-sm transition-colors";

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [pwOpen, setPwOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const links = [
    { to: "/", label: "Panel", icon: LayoutGrid },
    { to: "/presupuestos/nuevo", label: "Nuevo presupuesto", icon: FilePlus2 },
    { to: "/presupuestos", label: "Presupuestos", icon: Files },
    { to: "/clientes", label: "Clientes", icon: UsersRound },
  ];
  if (user?.role === "admin") {
    links.push({ to: "/usuarios", label: "Usuarios", icon: UserCog });
  }

  return (
    <div className="min-h-screen flex luva-grid-bg">
      <aside className="hidden md:flex md:w-64 flex-col border-r border-slate-800 bg-[#0B1120]/90 backdrop-blur-sm">
        <div className="px-6 py-6 border-b border-slate-800">
          <Link to="/" className="flex items-center gap-3" data-testid="sidebar-logo-link">
            <img src={LUVA_LOGO} alt="LUVA" className="h-10 w-10 object-contain" />
            <div>
              <div className="font-display text-lg tracking-tight">LUVA</div>
              <div className="text-[10px] uppercase tracking-[0.25em] text-slate-500">Presupuestos</div>
            </div>
          </Link>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              data-testid={`nav-${to.replace(/\//g, "-") || "home"}`}
              className={({ isActive }) =>
                `${navBase} ${
                  isActive
                    ? "bg-blue-600/15 text-blue-300 border-l-2 border-blue-500 pl-[14px]"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50"
                }`
              }
            >
              <Icon size={16} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t border-slate-800">
          <div className="text-xs text-slate-500 mb-2">Sesión</div>
          <div className="text-sm text-slate-200 truncate">{user?.name}</div>
          <div className="text-xs text-slate-500 truncate mb-3">{user?.email}</div>
          <Button
            variant="outline"
            size="sm"
            className="w-full border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 mb-2"
            onClick={() => setPwOpen(true)}
            data-testid="change-password-button"
          >
            <KeyRound size={14} className="mr-2" /> Cambiar contraseña
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="w-full border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={handleLogout}
            data-testid="logout-button"
          >
            <LogOut size={14} className="mr-2" /> Cerrar sesión
          </Button>
        </div>
      </aside>
      <main className="flex-1 min-w-0">{children}</main>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  );
}
