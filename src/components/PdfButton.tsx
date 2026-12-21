"use client";
type Report = { center: string; month: string; orders: string[][]; movements: string[][]; loans: string[][]; hygiene: string[][]; trainings: string[][]; equipment: string[][] };
export default function PdfButton({ data, title, filename }: { data: Report; title: string; filename: string }) {
  async function make() {
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      let y = 16;
      // Company logo at the top right, if the company uploaded one.
      try {
        const res = await fetch("/api/logo");
        if (res.ok) {
          const blob = await res.blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error("logo"));
            reader.readAsDataURL(blob);
          });
          const dims = await new Promise<{ w: number; h: number }>((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = () => resolve({ w: 0, h: 0 });
            img.src = dataUrl;
          });
          if (dims.w > 0 && dims.h > 0) {
            const scale = Math.min(34 / dims.w, 18 / dims.h);
            const w = dims.w * scale;
            const h = dims.h * scale;
            doc.addImage(dataUrl, 198 - w, 9, w, h);
          }
        }
      } catch {}
      const line = (t: string, size = 12, bold = false) => {
        if (y > 280) { doc.addPage(); y = 16; }
        doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); doc.text(t.slice(0, 110), 12, y); y += size * 0.55 + 2;
      };
      line(title, 18, true); line(`Centro: ${data.center}`, 12); line(`Mes: ${data.month}`, 12); y += 4;
      const section = (name: string, head: string[], rows: string[][]) => { line(name, 14, true); line(head.join("   "), 9); rows.slice(0, 120).forEach((r) => line(r.join("   "), 9)); if (rows.length > 120) line(`... y ${rows.length - 120} filas más`, 9); y += 4; };
      section("Pedidos", ["Codigo", "Proveedor", "Estado", "Fecha", "Lineas", "Cantidad"], data.orders);
      section("Movimientos de stock", ["Fecha", "Material", "Tipo", "Cantidad", "Destino", "Quien"], data.movements);
      section("Prestamos de maquinas", ["Maquina", "Cogido", "Devuelto", "Usuario"], data.loans);
      section("Limpieza hecha", ["Dia", "Tarea", "Quien"], data.hygiene);
      section("Formaciones hechas", ["Operario", "Formacion", "Fecha"], data.trainings);
      section("Entregas de equipacion", ["Fecha", "Operario", "Material", "Tipo", "Talla", "Cantidad"], data.equipment);
      doc.save(filename);
    } catch { alert("No pude crear el PDF. Prueba imprimir la página con Ctrl + P."); }
  }
  return <button className="btn btn-secondary" type="button" onClick={make} style={{ minHeight: 48 }}>⬇ Bajar PDF</button>;
}
