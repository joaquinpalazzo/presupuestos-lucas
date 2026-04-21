import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, formatARS } from "../lib/api";
import { useLogoDataUrl } from "../hooks/useLogoDataUrl";
import { Button } from "../components/ui/button";
import { ArrowLeft, Download, Printer, Link2 } from "lucide-react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { toast } from "sonner";

export default function QuotePreview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const logoSrc = useLogoDataUrl();
  const [quote, setQuote] = useState(null);
  const [company, setCompany] = useState({});
  const [downloading, setDownloading] = useState(false);
  const paperRef = useRef(null);

  const downloadPDF = async () => {
    if (!paperRef.current || !quote) return;
    setDownloading(true);
    try {
      // Give the data-URI logo a moment to be decoded by the browser
      await new Promise((r) => setTimeout(r, 150));
      const canvas = await html2canvas(paperRef.current, {
        scale: 2,
        backgroundColor: "#ffffff",
        useCORS: true,
        allowTaint: false,
        logging: false,
        imageTimeout: 15000,
      });
      const imgData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const imgW = pageW;
      const imgH = (canvas.height * imgW) / canvas.width;
      let heightLeft = imgH;
      let position = 0;
      pdf.addImage(imgData, "PNG", 0, position, imgW, imgH);
      heightLeft -= pageH;
      while (heightLeft > 0) {
        position = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, imgW, imgH);
        heightLeft -= pageH;
      }
      const clientName = (quote.client?.empresa || "cliente").replace(/[^\w\-]+/g, "_");
      pdf.save(`${quote.number}_${clientName}.pdf`);
    } catch (e) {
      toast.error("No se pudo generar el PDF");
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const [q, c] = await Promise.all([api.get(`/quotes/${id}`), api.get("/company")]);
        setQuote(q.data);
        setCompany(c.data);
      } catch (_) {}
    })();
  }, [id]);

  if (!quote) return <div className="p-12 text-slate-400">Cargando presupuesto…</div>;

  const fecha = new Date(quote.created_at).toLocaleDateString("es-AR", {
    day: "2-digit", month: "long", year: "numeric",
  });

  return (
    <div className="min-h-screen bg-[#0B1120]">
      <div className="no-print sticky top-0 z-10 bg-[#0B1120]/95 backdrop-blur border-b border-slate-800 p-4 flex justify-between items-center">
        <Button variant="ghost" onClick={() => navigate(-1)} className="text-slate-300" data-testid="preview-back-button">
          <ArrowLeft size={15} className="mr-2" /> Volver
        </Button>
        <div className="flex gap-3">
          <Button onClick={() => navigate(`/presupuestos/${id}/editar`)} variant="outline" className="border-slate-700 text-slate-200 hover:bg-slate-800" data-testid="preview-edit-button">
            Editar
          </Button>
          <Button
            onClick={() => {
              const url = `${window.location.origin}/p/${quote.public_token}`;
              navigator.clipboard.writeText(url);
              toast.success("Link público copiado al portapapeles");
            }}
            variant="outline"
            className="border-slate-700 text-slate-200 hover:bg-slate-800"
            data-testid="copy-public-link-button"
          >
            <Link2 size={15} className="mr-2" /> Copiar link cliente
          </Button>
          <Button onClick={() => window.print()} variant="outline" className="border-slate-700 text-slate-200 hover:bg-slate-800" data-testid="print-button">
            <Printer size={15} className="mr-2" /> Imprimir
          </Button>
          <Button onClick={downloadPDF} disabled={downloading} className="bg-blue-600 hover:bg-blue-500" data-testid="download-pdf-button">
            <Download size={15} className="mr-2" /> {downloading ? "Generando…" : "Descargar PDF"}
          </Button>
        </div>
      </div>

      <div ref={paperRef} className="max-w-[850px] mx-auto my-8 quote-paper rounded-md" data-testid="quote-paper">
        <div className="p-10">
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-[#0B1120] pb-6">
            <div className="flex items-center gap-4">
              <div className="bg-black p-2 rounded">
                <img src={logoSrc} alt="LUVA" className="h-16 w-16 object-contain" crossOrigin="anonymous" />
              </div>
              <div>
                <div className="text-2xl font-bold tracking-tight">{company.name || "LUVA"}</div>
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

          {/* Cliente */}
          <div className="mt-8 grid grid-cols-2 gap-6">
            <div>
              <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500 mb-1">Cliente</div>
              <div className="text-base font-semibold">{quote.client?.empresa}</div>
              <div className="text-xs text-gray-700">CUIT: {quote.client?.cuit}</div>
              <div className="text-xs text-gray-700">{quote.client?.direccion}</div>
              <div className="text-xs text-gray-700">Tel: {quote.client?.telefono}</div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.22em] text-gray-500 mb-1">Emitido por</div>
              <div className="text-base font-medium">{quote.created_by?.name}</div>
              <div className="text-xs text-gray-600">Estado: <span className="uppercase">{quote.status.replace("_", " ")}</span></div>
            </div>
          </div>

          {/* Items */}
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

          {/* Totales */}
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
      </div>
    </div>
  );
}
