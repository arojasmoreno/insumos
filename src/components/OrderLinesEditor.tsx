"use client";

import { useState } from "react";
import SearchSelect, { type SearchOption } from "./SearchSelect";

export type OrderMaterialOption = {
  id: number;
  code: string;
  name: string;
  unit: string;
  provider_id: number | null;
  provider_name: string | null;
  product_id?: number | null;
  stock_fabrica?: number;
  stock_empresa?: number;
  min_stock?: number;
};

export type LineProviderOption = { id: number; name: string; price?: number | null };

export type OrderLineInput = {
  material_id: string;
  quantity: string;
  destination: string;
  provider_id?: string;
};

const emptyLine: OrderLineInput = { material_id: "", quantity: "", destination: "fabrica" };

export default function OrderLinesEditor({
  materials,
  initialLines,
  pending = {},
  fixedProviderId,
  fixedProviderName,
  remoteUrl
}: {
  materials: OrderMaterialOption[];
  initialLines?: OrderLineInput[];
  /** Pending order code per "materialId:providerId". */
  pending?: Record<string, string>;
  /** Provider of the order. Every line uses this provider. */
  fixedProviderId: number;
  fixedProviderName?: string;
  /** Search products on the server. Keeps the page small with big catalogs. */
  remoteUrl?: string;
}) {
  const [pickedLabels, setPickedLabels] = useState<Record<string, string>>({});

  const [lines, setLines] = useState<OrderLineInput[]>(
    (initialLines && initialLines.length > 0 ? initialLines : [emptyLine]).map((line) => ({
      ...line,
      provider_id: String(fixedProviderId)
    }))
  );

  function update(index: number, patch: Partial<OrderLineInput>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function pickMaterial(index: number, materialId: string) {
    update(index, { material_id: materialId, provider_id: String(fixedProviderId) });
  }

  function pickRemoteOption(index: number, option: SearchOption) {
    setPickedLabels((prev) => ({ ...prev, [option.value]: option.label }));
    pickMaterial(index, option.value);
  }

  function addLine() {
    setLines((prev) => [...prev, { ...emptyLine, provider_id: String(fixedProviderId) }]);
  }

  function removeLine(index: number) {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));
  }

  function labelFor(materialId: string): string {
    const material = materials.find((item) => String(item.id) === materialId);
    if (material) return `${material.code} · ${material.name}`;
    return pickedLabels[materialId] ?? `Material ${materialId}`;
  }

  const searchOptions = materials.map((material) => {
    const total = (material.stock_fabrica ?? 0) + (material.stock_empresa ?? 0);
    const tags: string[] = [];
    if (material.min_stock && material.min_stock > 0 && total <= material.min_stock) tags.push("Bajo mínimo");
    if (total <= 0) tags.push("Sin stock");
    return {
      value: String(material.id),
      label: `${material.code} · ${material.name}`,
      hint: `${material.unit} · stock ${total}`,
      tags,
      search: `${material.name} ${material.code}`
    };
  });

  return (
    <div className="stack">
      {lines.map((line, index) => {
        const duplicate = line.material_id ? pending[`${line.material_id}:${fixedProviderId}`] : undefined;
        return (
          <div className="order-line" key={index}>
            <div className="field">
              <label htmlFor={`material_id_${index}`}>Producto</label>
              {remoteUrl ? (
                <SearchSelect
                  id={`material_id_${index}`}
                  name="material_id"
                  options={line.material_id ? [{ value: line.material_id, label: labelFor(line.material_id) }] : []}
                  value={line.material_id}
                  onChange={(value) => {
                    if (!value) pickMaterial(index, "");
                  }}
                  onPickOption={(option) => pickRemoteOption(index, option)}
                  remoteUrl={remoteUrl}
                  placeholder="Escribe para buscar un producto…"
                  emptyText="Ningún producto coincide. Revisa que el proveedor venda este producto en este centro."
                />
              ) : (
                <SearchSelect
                  id={`material_id_${index}`}
                  name="material_id"
                  options={searchOptions}
                  value={line.material_id}
                  onChange={(value) => pickMaterial(index, value)}
                  placeholder="Escribe para buscar un producto…"
                  emptyText="Ningún producto coincide. Revisa que el proveedor venda este producto en este centro."
                  maxVisible={60}
                />
              )}
            </div>

            <div className="field">
              <label>Proveedor</label>
              <input type="hidden" name="line_provider" value={fixedProviderId} />
              <span className="order-line-fixed">{fixedProviderName ?? `Proveedor ${fixedProviderId}`}</span>
            </div>

            <div className="field">
              <label htmlFor={`quantity_${index}`}>Cantidad</label>
              <input
                id={`quantity_${index}`}
                name="quantity"
                type="number"
                min="0"
                step="1"
                value={line.quantity}
                onChange={(e) => update(index, { quantity: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor={`destination_${index}`}>Destino al recibir</label>
              <select
                id={`destination_${index}`}
                name="destination"
                value={line.destination}
                onChange={(e) => update(index, { destination: e.target.value })}
              >
                <option value="fabrica">Fábrica</option>
                <option value="empresa">Empresa</option>
              </select>
            </div>

            <div className="field">
              <label>&nbsp;</label>
              <button className="btn btn-danger btn-sm" type="button" onClick={() => removeLine(index)}>
                Quitar
              </button>
            </div>

            {duplicate ? (
              <p className="order-line-warn" role="status">
                ⚠ Este producto ya está en el pedido pendiente <strong>{duplicate}</strong> con este proveedor. Puedes pedirlo igualmente o quitarlo de aquí.
              </p>
            ) : null}
          </div>
        );
      })}

      <div>
        <button className="btn btn-secondary btn-sm" type="button" onClick={addLine}>
          + Añadir línea
        </button>
        <span className="hint" style={{ marginLeft: 10 }}>
          Escribe en el buscador para encontrar un producto de este proveedor. El pedido solo lleva productos de este proveedor.
        </span>
      </div>
    </div>
  );
}
