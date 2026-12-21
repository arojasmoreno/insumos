import { redirect } from "next/navigation";

/** The machine list now lives in the "Control de maquinaria" tab. */
export default async function MachinesRedirectPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const search = new URLSearchParams({ tab: "maquinaria" });
  for (const [key, value] of Object.entries(params)) {
    if (key === "tab") continue;
    const text = Array.isArray(value) ? value[0] : value;
    if (text) search.set(key, text);
  }
  redirect(`/control-maquinaria?${search.toString()}`);
}
