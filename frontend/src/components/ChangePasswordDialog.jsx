import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { api, formatApiErrorDetail } from "../lib/api";
import { toast } from "sonner";

export default function ChangePasswordDialog({ open, onOpenChange }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const reset = () => { setCurrent(""); setNext(""); setConfirm(""); };

  const submit = async (e) => {
    e.preventDefault();
    if (next.length < 6) { toast.error("La nueva contraseña debe tener al menos 6 caracteres"); return; }
    if (next !== confirm) { toast.error("Las contraseñas no coinciden"); return; }
    setSaving(true);
    try {
      await api.post("/auth/change-password", { current_password: current, new_password: next });
      toast.success("Contraseña actualizada");
      reset();
      onOpenChange(false);
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail));
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="bg-[#131B2F] border-slate-800 text-slate-100 sm:max-w-md" data-testid="change-password-dialog">
        <DialogHeader>
          <DialogTitle className="font-display">Cambiar contraseña</DialogTitle>
          <DialogDescription className="text-slate-400 text-xs">
            Ingresá tu contraseña actual y la nueva dos veces.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label className="text-xs uppercase tracking-widest text-slate-400">Contraseña actual</Label>
            <Input type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="change-pw-current" />
          </div>
          <div>
            <Label className="text-xs uppercase tracking-widest text-slate-400">Nueva contraseña</Label>
            <Input type="password" required minLength={6} value={next} onChange={(e) => setNext(e.target.value)} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="change-pw-new" />
          </div>
          <div>
            <Label className="text-xs uppercase tracking-widest text-slate-400">Confirmar nueva</Label>
            <Input type="password" required minLength={6} value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="change-pw-confirm" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="border-slate-700 text-slate-300">Cancelar</Button>
            <Button type="submit" disabled={saving} className="bg-blue-600 hover:bg-blue-500" data-testid="change-pw-submit">
              {saving ? "Guardando…" : "Actualizar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
