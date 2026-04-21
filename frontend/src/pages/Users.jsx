import { useEffect, useState } from "react";
import { api, formatApiErrorDetail } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "../components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "../components/ui/dialog";
import { Plus, Trash2, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../contexts/AuthContext";

const empty = { email: "", name: "", password: "", role: "user" };

export default function Users() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [resetTarget, setResetTarget] = useState(null); // user object to reset
  const [newPassword, setNewPassword] = useState("");
  const [resetSaving, setResetSaving] = useState(false);

  const load = async () => {
    try { const { data } = await api.get("/users"); setUsers(data); } catch (_) {}
  };
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post("/users", form);
      toast.success("Usuario creado");
      setOpen(false); setForm(empty);
      load();
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail));
    } finally { setSaving(false); }
  };

  const remove = async (id) => {
    if (!confirm("¿Eliminar usuario?")) return;
    try { await api.delete(`/users/${id}`); toast.success("Usuario eliminado"); load(); }
    catch (e) { toast.error(formatApiErrorDetail(e.response?.data?.detail)); }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) { toast.error("Mínimo 6 caracteres"); return; }
    setResetSaving(true);
    try {
      await api.post(`/users/${resetTarget.id}/reset-password`, { new_password: newPassword });
      toast.success(`Contraseña de ${resetTarget.name} actualizada`);
      setResetTarget(null);
      setNewPassword("");
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail));
    } finally { setResetSaving(false); }
  };

  return (
    <div className="p-8 md:p-12 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <p className="text-xs tracking-[0.25em] uppercase text-slate-500">Equipo</p>
          <h1 className="font-display text-3xl md:text-4xl tracking-tight mt-1">Usuarios del sistema</h1>
        </div>
        <Button onClick={() => setOpen(true)} className="bg-blue-600 hover:bg-blue-500" data-testid="new-user-button">
          <Plus size={16} className="mr-2" /> Nuevo usuario
        </Button>
      </div>

      <div className="rounded-lg border border-slate-800 bg-[#131B2F] overflow-hidden">
        <table className="w-full text-sm" data-testid="users-table">
          <thead>
            <tr className="text-[10px] uppercase tracking-[0.2em] text-slate-500 bg-[#0B1120]">
              <th className="text-left py-3 px-4">Nombre</th>
              <th className="text-left py-3 px-4">Email</th>
              <th className="text-left py-3 px-4">Rol</th>
              <th className="text-right py-3 px-4">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-slate-800 hover:bg-[#1E293B]/50 transition-colors" data-testid={`user-row-${u.id}`}>
                <td className="py-3 px-4 font-medium text-slate-100">{u.name}</td>
                <td className="py-3 px-4 text-slate-400">{u.email}</td>
                <td className="py-3 px-4">
                  <span className={`text-[11px] uppercase tracking-wider px-2 py-0.5 rounded border ${u.role === "admin" ? "bg-blue-500/10 text-blue-400 border-blue-500/30" : "bg-slate-500/10 text-slate-400 border-slate-500/30"}`}>
                    {u.role}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  {u.id !== user.id && (
                    <>
                      <Button variant="ghost" size="sm" onClick={() => { setResetTarget(u); setNewPassword(""); }} className="text-slate-300 hover:text-white" data-testid={`reset-password-${u.id}`} title="Resetear contraseña">
                        <KeyRound size={14} />
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => remove(u.id)} className="text-red-400 hover:text-red-300" data-testid={`delete-user-${u.id}`}>
                        <Trash2 size={14} />
                      </Button>
                    </>
                  )}
                  {u.id === user.id && (
                    <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500" data-testid={`current-user-label-${u.id}`}>Vos</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-[#131B2F] border-slate-800 text-slate-100 sm:max-w-md" data-testid="user-dialog">
          <DialogHeader>
            <DialogTitle className="font-display">Nuevo usuario</DialogTitle>
            <DialogDescription className="text-slate-400 text-xs">Creá una cuenta para un nuevo integrante del equipo.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <Label className="text-xs uppercase tracking-widest text-slate-400">Nombre</Label>
              <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="user-name-input" />
            </div>
            <div>
              <Label className="text-xs uppercase tracking-widest text-slate-400">Email</Label>
              <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="user-email-input" />
            </div>
            <div>
              <Label className="text-xs uppercase tracking-widest text-slate-400">Contraseña</Label>
              <Input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="user-password-input" />
            </div>
            <div>
              <Label className="text-xs uppercase tracking-widest text-slate-400">Rol</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                <SelectTrigger className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="user-role-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-[#131B2F] border-slate-700 text-slate-100">
                  <SelectItem value="user">Usuario</SelectItem>
                  <SelectItem value="admin">Administrador</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="border-slate-700 text-slate-300">Cancelar</Button>
              <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-500" data-testid="save-user-button">
                {saving ? "Guardando…" : "Crear"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetTarget} onOpenChange={(v) => !v && setResetTarget(null)}>
        <DialogContent className="bg-[#131B2F] border-slate-800 text-slate-100 sm:max-w-md" data-testid="reset-password-dialog">
          <DialogHeader>
            <DialogTitle className="font-display">Resetear contraseña</DialogTitle>
            <DialogDescription className="text-slate-400 text-xs">
              Vas a asignarle una nueva contraseña a <span className="text-slate-200">{resetTarget?.name}</span>. Avisale al usuario para que la cambie desde su sesión.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={resetPassword} className="space-y-4">
            <div>
              <Label className="text-xs uppercase tracking-widest text-slate-400">Nueva contraseña</Label>
              <Input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="reset-password-input" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResetTarget(null)} className="border-slate-700 text-slate-300">Cancelar</Button>
              <Button type="submit" disabled={resetSaving} className="bg-blue-600 hover:bg-blue-500" data-testid="reset-password-submit">
                {resetSaving ? "Guardando…" : "Resetear"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
