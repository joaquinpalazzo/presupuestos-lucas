import { useEffect, useState } from "react";
import { api, formatApiErrorDetail } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "../components/ui/dialog";
import { Pencil, Plus, Trash2, Search } from "lucide-react";
import { toast } from "sonner";

const empty = { empresa: "", cuit: "", direccion: "", telefono: "", email: "" };

export default function Clients() {
  const [clients, setClients] = useState([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try { const { data } = await api.get("/clients"); setClients(data); } catch (_) {}
  };
  useEffect(() => { load(); }, []);

  const onOpenCreate = () => { setEditingId(null); setForm(empty); setOpen(true); };
  const onOpenEdit = (c) => { setEditingId(c.id); setForm({ ...empty, ...c }); setOpen(true); };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) await api.put(`/clients/${editingId}`, form);
      else await api.post("/clients", form);
      toast.success(editingId ? "Cliente actualizado" : "Cliente creado");
      setOpen(false); setForm(empty); setEditingId(null);
      load();
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail));
    } finally { setSaving(false); }
  };

  const remove = async (id) => {
    if (!confirm("¿Eliminar cliente? No se podrá recuperar.")) return;
    try { await api.delete(`/clients/${id}`); toast.success("Cliente eliminado"); load(); }
    catch (e) { toast.error(formatApiErrorDetail(e.response?.data?.detail)); }
  };

  const filtered = clients.filter((c) =>
    [c.empresa, c.cuit, c.direccion, c.telefono].join(" ").toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="p-8 md:p-12 max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <p className="text-xs tracking-[0.25em] uppercase text-slate-500">Clientes</p>
          <h1 className="font-display text-3xl md:text-4xl tracking-tight mt-1">Alta y gestión de clientes</h1>
        </div>
        <Button onClick={onOpenCreate} className="bg-blue-600 hover:bg-blue-500" data-testid="new-client-button">
          <Plus size={16} className="mr-2" /> Nuevo cliente
        </Button>
      </div>

      <div className="relative mb-6 max-w-md">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <Input
          value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por empresa, CUIT…"
          className="pl-9 bg-[#131B2F] border-slate-800"
          data-testid="clients-search-input"
        />
      </div>

      <div className="rounded-lg border border-slate-800 bg-[#131B2F] overflow-hidden">
        <table className="w-full text-sm" data-testid="clients-table">
          <thead>
            <tr className="text-[10px] uppercase tracking-[0.2em] text-slate-500 bg-[#0B1120]">
              <th className="text-left py-3 px-4">Empresa</th>
              <th className="text-left py-3 px-4">CUIT</th>
              <th className="text-left py-3 px-4">Dirección</th>
              <th className="text-left py-3 px-4">Teléfono</th>
              <th className="text-right py-3 px-4">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr><td colSpan={5} className="text-center py-10 text-slate-500">Sin clientes cargados</td></tr>
            )}
            {filtered.map((c) => (
              <tr key={c.id} className="border-t border-slate-800 hover:bg-[#1E293B]/50 transition-colors" data-testid={`client-row-${c.id}`}>
                <td className="py-3 px-4 font-medium text-slate-100">{c.empresa}</td>
                <td className="py-3 px-4 text-slate-400">{c.cuit}</td>
                <td className="py-3 px-4 text-slate-400">{c.direccion}</td>
                <td className="py-3 px-4 text-slate-400">{c.telefono}</td>
                <td className="py-3 px-4 text-right">
                  <Button variant="ghost" size="sm" onClick={() => onOpenEdit(c)} className="text-slate-300 hover:text-white" data-testid={`edit-client-${c.id}`}>
                    <Pencil size={14} />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => remove(c.id)} className="text-red-400 hover:text-red-300" data-testid={`delete-client-${c.id}`}>
                    <Trash2 size={14} />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-[#131B2F] border-slate-800 text-slate-100 sm:max-w-lg" data-testid="client-dialog">
          <DialogHeader>
            <DialogTitle className="font-display">{editingId ? "Editar cliente" : "Nuevo cliente"}</DialogTitle>
            <DialogDescription className="text-slate-400 text-xs">Completá los datos de la empresa cliente.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            {[
              { k: "empresa", label: "Nombre de empresa", required: true },
              { k: "cuit", label: "CUIT", required: true },
              { k: "direccion", label: "Dirección", required: true },
              { k: "telefono", label: "Teléfono", required: true },
              { k: "email", label: "Email (opcional)" },
            ].map((f) => (
              <div key={f.k}>
                <Label className="text-xs uppercase tracking-widest text-slate-400">{f.label}</Label>
                <Input
                  required={f.required}
                  value={form[f.k] || ""}
                  onChange={(e) => setForm({ ...form, [f.k]: e.target.value })}
                  className="mt-1.5 bg-[#0B1120] border-slate-700"
                  data-testid={`client-input-${f.k}`}
                />
              </div>
            ))}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="border-slate-700 text-slate-300">Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-500" data-testid="save-client-button">
                {saving ? "Guardando…" : "Guardar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
