import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Check, X, CheckCircle2, XCircle } from "lucide-react";
import { formatARS } from "../lib/api";
import { useLogoDataUrl } from "../hooks/useLogoDataUrl";
import { toast } from "sonner";

const PUBLIC_API = `${process.env.REACT_APP_BACKEND_URL}/api/public`;

export default function PublicQuote() {
  const { token } = useParams();
  const logoSrc = useLogoDataUrl();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [responderName, setResponderName] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    try {
      const { data } = await axios.get(`${PUBLIC_API}/quotes/${token}`);
      setData(data);
    } catch (e) {
      setError(e.response?.status === 404
        ? "Presupuesto no encontrado o el link es inválido."
        : "No se pudo cargar el presupuesto.");
    }
  };

  useEffect(() => { load(); }, [token]);

  const respond = async (action) => {
    if (!confirm(action === "accept" ? "¿Aceptar este presupuesto?" : "¿Rechazar este presupuesto?")) return;
    setSubmitting(true);
    try {
      const { data: res } = await axios.post(`${PUBLIC_API}/quotes/${token}/respond`, {
        action,
        responder_name: responderName,
      });
      setData(res);
      toast.success(action === "accept" ? "¡Gracias! Presupuesto aceptado" : "Presupuesto rechazado");
    } catch (e) {
      toast.error(e.response?.data?.detail || "No se pudo registrar la respuesta");
    } finally { setSubmitting(false); }
  };

  if (error) return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B1120] text-slate-300 p-6">
      <div className="text-center">
        <div className="text-5xl mb-4">🔒</div>
        <div className="text-xl font-display">{error}</div>
      </div>
    </div>
  );
  if (!data) return <div className="min-h-screen flex items-center justify-center bg-[#0B1120] text-slate-400">Cargando presupuesto…</div>;

  const { quote, company } = data;
  const fecha = new Date(quote.created_at).toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric" });
  const responded = !!quote.public_response;
  const respondedAction = quote.public_response?.action;

  return (
    <div className="min-h-screen bg-[#0B1120] py-8 px-4" data-testid="public-quote-page">
      <div className="max-w-[860px] mx-auto">
        {/* Banner de estado */}
        {responded && (
          <div className={`mb-6 p-4 rounded-lg border flex items-center gap-3 ${
            respondedAction === "accept"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`} data-testid="public-responded-banner">
            {respondedAction === "accept" ? <CheckCircle2 size={22} /> : <XCircle size={22} />}
            <div>
              <div className="font-semibold">
                {respondedAction === "accept" ? "Presupuesto aceptado" : "Presupuesto rechazado"}
              </div>
              <div className="text-xs opacity-80">
                {new Date(quote.public_response.responded_at).toLocaleString("es-AR")}
                {quote.public_response.responder_name && ` · por ${quote.public_response.responder_name}`}
              </div>
            </div>
          </div>
        )}

        {/* Hoja */}
        <div className="quote-paper rounded-md p-10">
          <div className="flex items-start justify-between border-b-2 border-[#0B1120] pb-6">
            <div className="flex items-center gap-4">
              <div className="bg-black p-2 rounded">
                <img src={logoSrc} alt="LUVA" className="h-16 w-16 object-contain" crossOrigin="anonymous" />
              </div>
              <div>
                <div className="text-2xl font-bold tracking-tight">{company.name}</div>
                <div className="text-xs text-gray-600">CUIT: {company.cuit}</div>
                <div className="text-xs text-gray-600">{company.address}</div>
                <div className="text-xs text-gray-600">Tel: {company.phone} · {company.email}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.2em] text-gray-500">Presupuesto</div>
              <div className="text-2xl font-bold">{quote.number}</div>
              <div className="text-xs text-gray-600 mt-1">Fecha: {fecha}</div>
              <div className="mt-3 inline-block px-2.5 py-1 border border-red-600 text-red-700 text-[10px] font-bold uppercase tracking-widest rounded">
                No es apto como factura
              </div>
            </div>
          </div>

          <div className="mt-8">
            <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500 mb-1">Cliente</div>
            <div className="text-base font-semibold">{quote.client?.empresa}</div>
            <div className="text-xs text-gray-700">CUIT: {quote.client?.cuit} · {quote.client?.direccion} · {quote.client?.telefono}</div>
          </div>

          <table className="w-full mt-8 text-sm">
            <thead>
              <tr className="border-y-2 border-[#0B1120]">
                <th className="text-left py-2 text-[11px] uppercase tracking-wider">Descripción</th>
                <th className="text-right py-2 text-[11px] uppercase tracking-wider w-20">Cant.</th>
                <th className="text-right py-2 text-[11px] uppercase tracking-wider w-32">P. Unit.</th>
                <th className="text-right py-2 text-[11px] uppercase tracking-wider w-32">Total</th>
              </tr>
            </thead>
            <tbody>
              {quote.items.map((it, i) => (
                <tr key={i} className="border-b border-gray-200">
                  <td className="py-2.5 pr-2">{it.description}</td>
                  <td className="py-2.5 text-right">{it.quantity}</td>
                  <td className="py-2.5 text-right">{formatARS(it.unit_price)}</td>
                  <td className="py-2.5 text-right font-medium">{formatARS(it.quantity * it.unit_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-6 flex justify-end">
            <div className="w-full max-w-xs text-sm">
              <div className="flex justify-between py-1.5">
                <span className="text-gray-600">Subtotal</span>
                <span>{formatARS(quote.subtotal)}</span>
              </div>
              {quote.discount?.percentage > 0 && (
                <>
                  <div className="flex justify-between py-1.5 text-gray-600">
                    <span>Descuento ({quote.discount.percentage}%)</span>
                    <span>- {formatARS(quote.discount_amount)}</span>
                  </div>
                  {quote.discount?.reason && (
                    <div className="text-[11px] text-gray-500 italic -mt-1 mb-1">· {quote.discount.reason}</div>
                  )}
                </>
              )}
              <div className="flex justify-between py-3 border-t-2 border-[#0B1120] mt-2">
                <span className="font-bold">TOTAL</span>
                <span className="font-bold text-lg">{formatARS(quote.total)}</span>
              </div>
            </div>
          </div>

          {quote.notes && (
            <div className="mt-10 p-4 bg-gray-100 rounded text-xs text-gray-700">
              <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500 mb-1">Notas</div>
              {quote.notes}
            </div>
          )}

          <div className="mt-14 pt-4 border-t border-gray-300 text-[10px] text-gray-500 text-center">
            <div className="font-bold text-red-700 tracking-widest uppercase mb-1">
              Este documento no es apto como factura
            </div>
            Presupuesto válido por 15 días desde la fecha de emisión · {company.name} · {company.email}
          </div>
        </div>

        {/* CTA */}
        {!responded && (
          <div className="mt-6 p-6 rounded-lg border border-slate-800 bg-[#131B2F] text-slate-200" data-testid="public-respond-cta">
            <div className="font-display text-xl mb-1">¿Qué querés hacer con este presupuesto?</div>
            <div className="text-sm text-slate-400 mb-5">Tu respuesta se registra con fecha y hora.</div>
            <div className="mb-4 max-w-sm">
              <Label className="text-xs uppercase tracking-widest text-slate-400">Tu nombre (opcional)</Label>
              <Input
                value={responderName}
                onChange={(e) => setResponderName(e.target.value)}
                placeholder="Para dejar registrado quién aprueba"
                className="mt-1.5 bg-[#0B1120] border-slate-700"
                data-testid="public-responder-name"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => respond("accept")} disabled={submitting} className="bg-emerald-600 hover:bg-emerald-500 text-white" data-testid="public-accept-button">
                <Check size={16} className="mr-2" /> Aceptar presupuesto
              </Button>
              <Button onClick={() => respond("reject")} disabled={submitting} variant="outline" className="border-red-500/40 text-red-300 hover:bg-red-500/10 hover:text-red-200" data-testid="public-reject-button">
                <X size={16} className="mr-2" /> Rechazar
              </Button>
            </div>
          </div>
        )}

        <div className="mt-6 text-center text-[11px] text-slate-600">
          {company.name} · {company.email}
        </div>
      </div>
    </div>
  );
}
