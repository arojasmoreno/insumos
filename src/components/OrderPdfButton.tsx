"use client";

export type OrderPdfData = {
  code: string;
  center: string;
  provider: string;
  status: string;
  createdAt: string;
  notes: string;
  lines: { code: string; name: string; unit: string; quantity: number; received: number; destination: string; price: number | null }[];
};

async function logoData(): Promise<string | null> {
  try {
    const res = await fetch("/api/logo");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("logo"));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function imageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = dataUrl;
  });
}

function money(value: number): string {
  return `${value.toFixed(2).replace(".", ",")} €`;
}

export default function OrderPdfButton({ order, companyName }: { order: OrderPdfData; companyName: string }) {
  async function make() {
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const logo = await logoData();
      if (logo) {
        const dims = await imageSize(logo);
        if (dims.w > 0 && dims.h > 0) {
          const scale = Math.min(34 / dims.w, 18 / dims.h);
          doc.addImage(logo, 198 - dims.w * scale, 9, dims.w * scale, dims.h * scale);
        }
      }
      let y = 18;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text((companyName || "Insumos").slice(0, 60), 12, 14);
      doc.setFontSize(18);
      doc.text(`Pedido ${order.code}`.slice(0, 50), 12, y);
      y += 9;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.text(`Proveedor: ${order.provider}`.slice(0, 100), 12, y); y += 6;
      doc.text(`Centro: ${order.center}`.slice(0, 100), 12, y); y += 6;
      doc.text(`Fecha: ${order.createdAt} · Estado: ${order.status}`, 12, y); y += 6;
      if (order.notes) {
        doc.text(`Notas: ${order.notes}`.slice(0, 110), 12, y);
        y += 6;
      }
      y += 4;

      const colX = [12, 34, 108, 138, 166];
      const header = () => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.text("Código", colX[0], y);
        doc.text("Material", colX[1], y);
        doc.text("Cantidad", colX[2], y);
        doc.text("Destino", colX[3], y);
        doc.text("Importe", colX[4], y);
        y += 2;
        doc.line(12, y, 198, y);
        y += 5;
        doc.setFont("helvetica", "normal");
      };
      header();
      let total = 0;
      let anyPrice = false;
      for (const line of order.lines) {
        if (y > 268) { doc.addPage(); y = 18; header(); }
        const amount = line.price !== null ? line.quantity * line.price : null;
        if (amount !== null) { total += amount; anyPrice = true; }
        doc.text(String(line.code).slice(0, 14), colX[0], y);
        doc.text(`${line.name} (${line.unit})`.slice(0, 48), colX[1], y);
        doc.text(String(line.quantity), colX[2], y);
        doc.text(line.destination === "empresa" ? "Empresa" : "Fábrica", colX[3], y);
        doc.text(amount !== null ? money(amount) : "—", colX[4], y);
        y += 6;
      }
      y += 2;
      doc.line(12, y, 198, y);
      y += 6;
      if (anyPrice) {
        doc.setFont("helvetica", "bold");
        doc.text(`Total estimado: ${money(total)}`, 198, y, { align: "right" });
      } else {
        doc.setFontSize(9);
        doc.text("Los materiales no tienen precio. Puedes ponérselo en Materiales.", 12, y);
      }
      doc.save(`pedido-${order.code}.pdf`);
    } catch {
      alert("No se pudo crear el PDF. Prueba imprimir la página con Ctrl + P.");
    }
  }

  return (
    <button type="button" className="btn btn-secondary btn-sm" onClick={make}>
      ⬇ Pedido en PDF
    </button>
  );
}
