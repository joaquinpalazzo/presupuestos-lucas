import { Link } from "react-router-dom";
import { FilePlus2, Files, UsersRound, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { api, formatARS } from "../lib/api";
import { useAuth } from "../contexts/AuthContext";

const Card = ({ to, title, description, icon: Icon, testid }) => (
  <Link
    to={to}
    data-testid={testid}
    className="group relative p-7 rounded-lg border border-slate-800 bg-[#131B2F] hover:border-blue-500/50 hover:bg-[#1E293B] transition-colors"
  >
    <div className="flex items-start justify-between mb-6">
      <div className="p-3 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20">
        <Icon size={22} />
      </div>
      <ArrowRight size={18} className="text-slate-600 group-hover:text-blue-400 group-hover:translate-x-1 transition-all" />
    </div>
    <h3 className="font-display text-xl mb-1.5">{title}</h3>
    <p className="text-sm text-slate-400 leading-relaxed">{description}</p>
  </Link>
);

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ total: 0, pendientes: 0, aceptados: 0, monto: 0 });

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/quotes");
        const pendientes = data.filter((q) => q.status === "pendiente").length;
        const aceptados = data.filter((q) => q.status === "aceptado").length;
        const monto = data
          .filter((q) => q.status === "aceptado")
          .reduce((s, q) => s + (q.total || 0), 0);
        setStats({ total: data.length, pendientes, aceptados, monto });
      } catch (_) {}
    })();
  }, []);

  return (
    <div className="p-8 md:p-12 max-w-6xl">
      <div className="mb-10">
        <p className="text-xs tracking-[0.25em] uppercase text-slate-500">Bienvenido, {user?.name}</p>
        <h1 className="font-display text-4xl md:text-5xl tracking-tight mt-2">Panel principal</h1>
        <p className="text-slate-400 mt-3 max-w-xl text-sm">
          Gestioná presupuestos, clientes y tu equipo desde un solo lugar.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        {[
          { label: "Total", value: stats.total },
          { label: "Pendientes", value: stats.pendientes },
          { label: "Aceptados", value: stats.aceptados },
          { label: "Facturado", value: formatARS(stats.monto), small: true },
        ].map((s) => (
          <div key={s.label} className="p-5 rounded-lg border border-slate-800 bg-[#131B2F]" data-testid={`stat-${s.label.toLowerCase()}`}>
            <div className="text-[10px] uppercase tracking-[0.25em] text-slate-500">{s.label}</div>
            <div className={`font-display mt-1 ${s.small ? "text-lg" : "text-3xl"}`}>{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card
          to="/presupuestos/nuevo"
          title="Crear nuevo presupuesto"
          description="Generá un presupuesto con items, descuentos y vista previa para PDF."
          icon={FilePlus2}
          testid="dashboard-card-new-quote"
        />
        <Card
          to="/presupuestos"
          title="Ver presupuestos realizados"
          description="Revisá el historial, cambiá estados y editá presupuestos existentes."
          icon={Files}
          testid="dashboard-card-list-quotes"
        />
        <Card
          to="/clientes"
          title="Alta de cliente"
          description="Administrá tu cartera de clientes con CUIT, dirección y contacto."
          icon={UsersRound}
          testid="dashboard-card-clients"
        />
      </div>
    </div>
  );
}
