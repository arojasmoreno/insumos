import { redirect } from "next/navigation";

/** Usage records now live in the "Uso y registro" tab of Control de maquinaria. */
export default async function MachineHistoryRedirectPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const search = new URLSearchParams({ tab: "uso" });
  for (const [key, value] of Object.entries(params)) {
    if (key === "tab") continue;
    const text = Array.isArray(value) ? value[0] : value;
    if (text) search.set(key, text);
  }
  redirect(`/control-maquinaria?${search.toString()}`);
}
