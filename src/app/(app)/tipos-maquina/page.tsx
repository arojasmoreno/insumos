import { redirect } from "next/navigation";

/** Machine types now live in the "Tipos de máquina" tab of Control de maquinaria. */
export default async function MachineTypesRedirectPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const search = new URLSearchParams({ tab: "tipos" });
  for (const [key, value] of Object.entries(params)) {
    if (key === "tab") continue;
    const text = Array.isArray(value) ? value[0] : value;
    if (text) search.set(key, text);
  }
  redirect(`/control-maquinaria?${search.toString()}`);
}
