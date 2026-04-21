import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, formatApiErrorDetail, formatARS } from "../lib/api";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Textarea } from "../components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "../components/ui/select";
import { Plus, Trash2, Eye, Save } from "lucide-react";
import { toast } from "sonner";

const emptyItem = () => ({ description: "", quantity: 1, unit_price: 0 });

export default function QuoteForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState("");
  const [items, setItems] = useState([emptyItem()]);
  const [discount, setDiscount] = useState({ percentage: 0, reason: "" });
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!isEdit);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/clients");
        setClients(data);
      } catch (_) {}
      if (isEdit) {
        try {
          const { data } = await api.get(`/quotes/${id}`);
          setClientId(data.client_id);
          setItems(data.items.length ? data.items : [emptyItem()]);
          setDiscount(data.discount || { percentage: 0, reason: "" });
          setNotes(data.notes || "");
        } catch (e) {
          toast.error("No se pudo cargar el presupuesto");
        } finally { setLoaded(true); }
      }
    })();
  }, [id, isEdit]);

  const subtotal = useMemo(
    () => items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0),
    [items]
  );
  const discountAmount = useMemo(
    () => (subtotal * Number(discount.percentage || 0)) / 100,
    [subtotal, discount.percentage]
  );
  const total = useMemo(() => subtotal - discountAmount, [subtotal, discountAmount]);

  const updateItem = (idx, field, value) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  };
  const addItem = () => setItems((p) => [...p, emptyItem()]);
  const removeItem = (idx) => setItems((p) => (p.length === 1 ? p : p.filter((_, i) => i !== idx)));

  const payload = () => ({
    client_id: clientId,
    items: items.map((i) => ({
      description: i.description,
      quantity: Number(i.quantity) || 0,
      unit_price: Number(i.unit_price) || 0,
    })),
    discount: {
      percentage: Number(discount.percentage) || 0,
      reason: discount.reason || "",
    },
    notes,
  });

  const validate = () => {
    if (!clientId) { toast.error("Seleccioná un cliente"); return false; }
    if (items.some((i) => !i.description.trim())) { toast.error("Todos los items deben tener descripción"); return false; }
    if (items.some((i) => Number(i.quantity) <= 0)) { toast.error("La cantidad debe ser mayor a 0"); return false; }
    return true;
  };

  const save = async (thenPreview = false) => {
    if (!validate()) return;
    setSaving(true);
    try {
      const body = payload();
      const res = isEdit
        ? await api.put(`/quotes/${id}`, body)
        : await api.post("/quotes", body);
      toast.success(isEdit ? "Presupuesto actualizado" : "Presupuesto creado");
      if (thenPreview) navigate(`/presupuestos/${res.data.id}/preview`);
      else navigate("/presupuestos");
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail));
    } finally { setSaving(false); }
  };

  if (!loaded) return <div className="p-12 text-slate-400">Cargando…</div>;

  return (
    <div className="p-8 md:p-12 max-w-5xl">
      <div className="mb-8">
        <p className="text-xs tracking-[0.25em] uppercase text-slate-500">
          {isEdit ? "Editar" : "Nuevo"} presupuesto
        </p>
        <h1 className="font-display text-3xl md:text-4xl tracking-tight mt-1">
          {isEdit ? "Modificar presupuesto" : "Crear nuevo presupuesto"}
        </h1>
      </div>

      {/* Cliente */}
      <section className="rounded-lg border border-slate-800 bg-[#131B2F] p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Cliente</h2>
        <Label className="text-xs uppercase tracking-widest text-slate-400">Seleccionar cliente</Label>
        <Select value={clientId} onValueChange={setClientId}>
          <SelectTrigger className="mt-1.5 bg-[#0B1120] border-slate-700" data-testid="quote-client-selector">
            <SelectValue placeholder="Elegí un cliente cargado" />
          </SelectTrigger>
          <SelectContent className="bg-[#131B2F] border-slate-700 text-slate-100">
            {clients.length === 0 && (
              <div className="p-3 text-sm text-slate-500">Sin clientes. Cargá uno primero.</div>
            )}
            {clients.map((c) => (
              <SelectItem key={c.id} value={c.id} data-testid={`client-option-${c.id}`}>
                {c.empresa} · {c.cuit}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      {/* Items */}
      <section className="rounded-lg border border-slate-800 bg-[#131B2F] p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold">Items</h2>
          <Button onClick={addItem} variant="outline" size="sm" className="border-slate-700 text-slate-200 hover:bg-slate-800" data-testid="add-item-button">
            <Plus size={14} className="mr-1" /> Agregar item
          </Button>
        </div>
        <div className="space-y-3">
          <div className="hidden md:grid grid-cols-12 gap-3 text-[10px] uppercase tracking-[0.2em] text-slate-500 px-1">
            <div className="col-span-6">Descripción</div>
            <div className="col-span-2">Cantidad</div>
            <div className="col-span-2">P. unit.</div>
            <div className="col-span-2 text-right">Total</div>
          </div>
          {items.map((it, idx) => {
            const line = Number(it.quantity || 0) * Number(it.unit_price || 0);
            return (
              <div key={idx} className="grid grid-cols-12 gap-3 items-center" data-testid={`quote-item-row-${idx}`}>
                <Input
                  className="col-span-12 md:col-span-6 bg-[#0B1120] border-slate-700"
                  placeholder="Descripción del item"
                  value={it.description}
                  onChange={(e) => updateItem(idx, "description", e.target.value)}
                  data-testid={`item-description-${idx}`}
                />
                <Input
                  type="number" min="0" step="0.01"
                  className="col-span-4 md:col-span-2 bg-[#0B1120] border-slate-700"
                  value={it.quantity}
                  onChange={(e) => updateItem(idx, "quantity", e.target.value)}
                  data-testid={`item-quantity-${idx}`}
                />
                <Input
                  type="number" min="0" step="0.01"
                  className="col-span-4 md:col-span-2 bg-[#0B1120] border-slate-700"
                  value={it.unit_price}
                  onChange={(e) => updateItem(idx, "unit_price", e.target.value)}
                  data-testid={`item-price-${idx}`}
                />
                <div className="col-span-3 md:col-span-2 text-right font-medium text-slate-200 text-sm" data-testid={`item-total-${idx}`}>
                  {formatARS(line)}
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="col-span-1 text-red-400 hover:text-red-300 justify-self-end"
                  data-testid={`remove-item-${idx}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Descuento y totales */}
      <section className="rounded-lg border border-slate-800 bg-[#131B2F] p-6 mb-6">
        <h2 className="text-lg font-semibold mb-4">Descuento y totales</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="md:col-span-2">
            <Label className="text-xs uppercase tracking-widest text-slate-400">Motivo del descuento</Label>
            <Input
              value={discount.reason}
              onChange={(e) => setDiscount({ ...discount, reason: e.target.value })}
              placeholder="Ej: Cliente fidelizado, pronto pago…"
              className="mt-1.5 bg-[#0B1120] border-slate-700"
              data-testid="discount-reason-input"
            />
          </div>
          <div>
            <Label className="text-xs uppercase tracking-widest text-slate-400">Descuento %</Label>
            <Input
              type="number" min="0" max="100" step="0.01"
              value={discount.percentage}
              onChange={(e) => setDiscount({ ...discount, percentage: e.target.value })}
              className="mt-1.5 bg-[#0B1120] border-slate-700"
              data-testid="discount-percentage-input"
            />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 border-t border-slate-800 pt-4">
          <div className="text-sm text-slate-400">Subtotal: <span className="text-slate-200 font-medium ml-2" data-testid="subtotal-value">{formatARS(subtotal)}</span></div>
          <div className="text-sm text-slate-400">Descuento: <span className="text-slate-200 ml-2" data-testid="discount-value">- {formatARS(discountAmount)}</span></div>
          <div className="font-display text-3xl mt-2" data-testid="total-value">{formatARS(total)}</div>
          <div className="text-[10px] uppercase tracking-[0.25em] text-slate-500">Total del presupuesto</div>
        </div>
      </section>

      {/* Notas */}
      <section className="rounded-lg border border-slate-800 bg-[#131B2F] p-6 mb-6">
        <Label className="text-xs uppercase tracking-widest text-slate-400">Notas (opcional)</Label>
        <Textarea
          value={notes} onChange={(e) => setNotes(e.target.value)}
          className="mt-1.5 bg-[#0B1120] border-slate-700"
          placeholder="Condiciones, validez, forma de pago…"
          data-testid="quote-notes-input"
        />
      </section>

      <div className="flex flex-wrap gap-3 justify-end">
        <Button variant="outline" onClick={() => navigate(-1)} className="border-slate-700 text-slate-300">Cancelar</Button>
        <Button disabled={saving} onClick={() => save(false)} className="bg-slate-700 hover:bg-slate-600 text-white" data-testid="save-quote-button">
          <Save size={15} className="mr-2" /> Guardar
        </Button>
        <Button disabled={saving} onClick={() => save(true)} className="bg-blue-600 hover:bg-blue-500" data-testid="save-and-preview-button">
          <Eye size={15} className="mr-2" /> Guardar y ver vista previa
        </Button>
      </div>
    </div>
  );
}
