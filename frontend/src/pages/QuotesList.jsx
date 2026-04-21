import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatApiErrorDetail, formatARS } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "../components/ui/select";
import { Eye, Pencil, Plus, Search, Trash2, Copy, FileDown } from "lucide-react";
import { toast } from "sonner";

const STATUS_META = {
  pendiente: { label: "Pendiente", cls: "bg-amber-500/10 text-amber-400 border-amber-500/30" },
  aceptado: { label: "Aceptado", cls: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" },
  rechazado: { label: "Rechazado", cls: "bg-red-500/10 text-red-400 border-red-500/30" },
  no_realizado: { label: "No realizado", cls: "bg-slate-500/10 text-slate-400 border-slate-500/30" },
};

export default function QuotesList() {
  const [quotes, setQuotes] = useState([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");

  const load = async () => {
    try { const { data } = await api.get("/quotes"); setQuotes(data); } catch (_) {}
  };
  useEffect(() => { load(); }, []);

  const changeStatus = async (id, status) => {
    try { await api.patch(`/quotes/${id}/status`, { status }); toast.success("Estado actualizado"); load(); }
    catch (e) { toast.error(formatApiErrorDetail(e.response?.data?.detail)); }
  };

  const remove = async (id) => {
    if (!confirm("¿Eliminar presupuesto?")) return;
    try { await api.delete(`/quotes/${id}`); toast.success("Presupuesto eliminado"); load(); }
    catch (e) { toast.error(formatApiErrorDetail(e.response?.data?.detail)); }
  };

  const duplicate = async (id) => {
    try {
      const { data } = await api.post(`/quotes/${id}/duplicate`);
      toast.success(`Presupuesto duplicado como ${data.number}`);
      load();
    } catch (e) { toast.error(formatApiErrorDetail(e.response?.data?.detail)); }
  };

  const exportCSV = () => {
    if (filtered.length === 0) { toast.error("No hay datos para exportar"); return; }
    const headers = ["Número", "Fecha", "Cliente", "CUIT", "Subtotal", "Descuento %", "Descuento $", "Total", "Estado", "Creado por"];
    const rows = filtered.map((q) => [
      q.number,
      new Date(q.created_at).toLocaleDateString("es-AR"),
      q.client?.empresa || "",
      q.client?.cuit || "",
      q.subtotal,
      q.discount?.percentage || 0,
      q.discount_amount || 0,
      q.total,
      STATUS_META[q.status]?.label || q.status,
      q.created_by?.name || "",
    ]);
    const esc = (v) => {
      const s = String(v ?? "");
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = "\uFEFF" + [headers, ...rows].map((r) => r.map(esc).join(";")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `presupuestos_luva_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exportado");
  };

  const filtered = quotes.filter((qt) => {
    if (filter !== "all" && qt.status !== filter) return false;
    if (!q.trim()) return true;
    const hay = `${qt.number} ${qt.client?.empresa || ""} ${qt.client?.cuit || ""}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  return (
    <div className="p-8 md:p-12 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <p className="text-xs tracking-[0.25em] uppercase text-slate-500">Presupuestos</p>
          <h1 className="font-display text-3xl md:text-4xl tracking-tight mt-1">Historial de presupuestos</h1>
        </div>
        <Link to="/presupuestos/nuevo">
          <Button className="bg-blue-600 hover:bg-blue-500" data-testid="new-quote-button">
            <Plus size={16} className="mr-2" /> Nuevo presupuesto
          </Button>
        </Link>
        <Button onClick={exportCSV} variant="outline" className="border-slate-700 text-slate-200 hover:bg-slate-800" data-testid="export-csv-button">
          <FileDown size={16} className="mr-2" /> Exportar CSV
        </Button>
      </div>

      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-[260px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <Input
            value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por N°, cliente o CUIT…"
            className="pl-9 bg-[#131B2F] border-slate-800"
            data-testid="quotes-search-input"
          />
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-[200px] bg-[#131B2F] border-slate-800" data-testid="quotes-status-filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="bg-[#131B2F] border-slate-700 text-slate-100">
            <SelectItem value="all">Todos los estados</SelectItem>
            <SelectItem value="pendiente">Pendiente</SelectItem>
            <SelectItem value="aceptado">Aceptado</SelectItem>
            <SelectItem value="rechazado">Rechazado</SelectItem>
            <SelectItem value="no_realizado">No realizado</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border border-slate-800 bg-[#131B2F] overflow-x-auto">
        <table className="w-full text-sm" data-testid="quotes-table">
          <thead>
            <tr className="text-[10px] uppercase tracking-[0.2em] text-slate-500 bg-[#0B1120]">
              <th className="text-left py-3 px-4">Número</th>
              <th className="text-left py-3 px-4">Fecha</th>
              <th className="text-left py-3 px-4">Cliente</th>
              <th className="text-right py-3 px-4">Total</th>
              <th className="text-left py-3 px-4">Estado</th>
              <th className="text-right py-3 px-4">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="text-center py-10 text-slate-500">Sin presupuestos</td></tr>
            )}
            {filtered.map((qt) => {
              const meta = STATUS_META[qt.status] || STATUS_META.pendiente;
              return (
                <tr key={qt.id} className="border-t border-slate-800 hover:bg-[#1E293B]/50 transition-colors" data-testid={`quote-row-${qt.id}`}>
                  <td className="py-3 px-4 font-medium text-slate-100">{qt.number}</td>
                  <td className="py-3 px-4 text-slate-400">{new Date(qt.created_at).toLocaleDateString("es-AR")}</td>
                  <td className="py-3 px-4 text-slate-300">{qt.client?.empresa || "—"}</td>
                  <td className="py-3 px-4 text-right text-slate-100 font-medium">{formatARS(qt.total)}</td>
                  <td className="py-3 px-4">
                    <Select value={qt.status} onValueChange={(v) => changeStatus(qt.id, v)}>
                      <SelectTrigger className={`h-7 w-[140px] text-xs border ${meta.cls}`} data-testid={`quote-status-${qt.id}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-[#131B2F] border-slate-700 text-slate-100">
                        <SelectItem value="pendiente">Pendiente</SelectItem>
                        <SelectItem value="aceptado">Aceptado</SelectItem>
                        <SelectItem value="rechazado">Rechazado</SelectItem>
                        <SelectItem value="no_realizado">No realizado</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Link to={`/presupuestos/${qt.id}/preview`}>
                      <Button variant="ghost" size="sm" className="text-slate-300 hover:text-white" data-testid={`view-quote-${qt.id}`}>
                        <Eye size={14} />
                      </Button>
                    </Link>
                    <Link to={`/presupuestos/${qt.id}/editar`}>
                      <Button variant="ghost" size="sm" className="text-slate-300 hover:text-white" data-testid={`edit-quote-${qt.id}`}>
                        <Pencil size={14} />
                      </Button>
                    </Link>
                    <Button variant="ghost" size="sm" onClick={() => duplicate(qt.id)} className="text-slate-300 hover:text-white" data-testid={`duplicate-quote-${qt.id}`}>
                      <Copy size={14} />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => remove(qt.id)} className="text-red-400 hover:text-red-300" data-testid={`delete-quote-${qt.id}`}>
                      <Trash2 size={14} />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
