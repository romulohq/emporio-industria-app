import Link from "next/link";
import { headers } from "next/headers";
import { Smartphone } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { LiveRefresh } from "@/components/logistics/live-refresh";
import { CopyLinkButton } from "@/components/logistics/copy-link-button";
import { fortalezaDateISO, formatBrDate, weekdayOfISODate } from "@/lib/dates";
import { WEEKDAY_LABELS } from "@/lib/format/labels";
import { ensureDayTrips, loadDay } from "@/lib/logistics/day";
import { APP_COLOR_CHOICES, DEFAULT_APP_COLOR, parseAppColor } from "@/lib/logistics/driver-auth";
import { pickDate } from "@/lib/logistics/format";
import {
  createDriver,
  createVehicle,
  deleteDriver,
  deleteVehicle,
  removeDriverLogin,
  saveAppColor,
  saveDriverLogin,
  saveTripAssignment,
  setDriverActive,
  setVehicleActive,
} from "../actions";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, { text: string; ok: boolean }> = {
  "acesso-salvo": { text: "Acesso do motorista salvo.", ok: true },
  "usuario-em-uso": { text: "Esse usuário já é de outro motorista. Escolha outro.", ok: false },
  "dados-invalidos": { text: "Usuário: 3 a 30 letras, números, ponto, traço ou sublinhado. Senha: no mínimo 6 caracteres.", ok: false },
  "cor-invalida": { text: "Escolha uma das cores da lista.", ok: false },
};

const field = "h-8 rounded-md border border-neutral-300 bg-white px-2 text-sm";
const card = "rounded-2xl border border-neutral-200 bg-white";
const small = "inline-flex h-7 items-center rounded-md border border-neutral-200 bg-white px-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50";

export default async function MotoristasPage({ searchParams }: { searchParams: Promise<{ data?: string; aviso?: string }> }) {
  const today = fortalezaDateISO();
  const query = await searchParams;
  const date = pickDate(query.data, today);
  const notice = query.aviso ? NOTICES[query.aviso] : undefined;
  const admin = createAdminClient();
  await ensureDayTrips(admin, date);
  const { trips, drivers, vehicles } = await loadDay(admin, date);

  const [{ data: logins }, { data: colorSetting }] = await Promise.all([
    admin.from("logistics_driver_logins").select("driver_id, username"),
    admin.from("logistics_settings").select("value").eq("key", "driver_app_color").maybeSingle(),
  ]);
  const usernameOf = new Map(((logins ?? []) as { driver_id: string; username: string }[]).map((l) => [l.driver_id, l.username]));
  const color = parseAppColor((colorSetting as { value: string } | null)?.value) ?? DEFAULT_APP_COLOR;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const appUrl = `${h.get("x-forwarded-proto") ?? "https"}://${host}/motorista`;

  return (
    <div className="space-y-6">
      <LiveRefresh />

      {notice && (
        <p className={`rounded-xl px-4 py-2.5 text-sm font-medium ${notice.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{notice.text}</p>
      )}

      {/* app do motorista: o link e a cor */}
      <section className={card}>
        <header className="flex items-center gap-2 border-b border-neutral-100 px-5 py-4">
          <Smartphone className="h-4 w-4 text-neutral-500" />
          <h2 className="text-base font-medium text-neutral-900">App do motorista</h2>
        </header>
        <div className="space-y-4 px-5 py-4">
          <div>
            <p className="mb-1.5 text-xs text-neutral-500">
              Link para mandar aos motoristas. Cada um entra com o próprio usuário e senha (definidos abaixo, na lista de motoristas) e vê a rota que
              estiver na Logística, que atualiza sozinha.
            </p>
            <CopyLinkButton url={appUrl} />
          </div>
          <form action={saveAppColor} className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-neutral-700">Cor do app</span>
            <div className="flex items-center gap-2">
              {APP_COLOR_CHOICES.map((c) => (
                <label key={c.value} title={c.label} className="cursor-pointer">
                  <input type="radio" name="color" value={c.value} defaultChecked={c.value === color} className="peer sr-only" />
                  <span
                    className="block h-8 w-8 rounded-full ring-offset-2 peer-checked:ring-2 peer-focus-visible:ring-2 peer-focus-visible:ring-neutral-400 peer-checked:ring-neutral-900"
                    style={{ backgroundColor: c.value }}
                  />
                </label>
              ))}
            </div>
            <button type="submit" className="h-8 rounded-md bg-[#6b5be6] px-3 text-sm font-medium text-white hover:bg-[#5a4bd1]">
              Salvar cor
            </button>
          </form>
        </div>
      </section>

      {/* viagens do dia: quem dirige e com qual veículo */}
      <section className={card}>
        <header className="flex flex-wrap items-center gap-3 border-b border-neutral-100 px-5 py-4">
          <h2 className="text-base font-medium text-neutral-900">Viagens do dia</h2>
          <form className="flex items-center gap-2">
            <input type="date" name="data" defaultValue={date} className={field} aria-label="Dia das viagens" />
            <button type="submit" className={small}>
              Ir
            </button>
          </form>
          {date !== today && (
            <Link href="/logistica/motoristas" className="text-sm font-medium text-[#6b5be6] hover:underline">
              Hoje
            </Link>
          )}
          <span className="ml-auto text-sm text-neutral-500">
            {WEEKDAY_LABELS[weekdayOfISODate(date)]}, {formatBrDate(date)}
          </span>
        </header>

        {trips.length === 0 ? (
          <p className="px-5 py-6 text-sm text-neutral-400">Nenhuma viagem da Osório neste dia.</p>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {trips.map(({ trip, routeName, stops }) => (
              <li key={trip.id} className="px-5 py-3">
                <form action={saveTripAssignment} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="trip_id" value={trip.id} />
                  <div className="mr-2 min-w-[8rem]">
                    <p className="text-sm font-medium text-neutral-900">{routeName}</p>
                    <p className="text-xs text-neutral-400">{stops.length} paradas</p>
                  </div>
                  <select name="driver_id" defaultValue={trip.driver_id ?? ""} className={field} aria-label={`Motorista de ${routeName}`}>
                    <option value="">Sem motorista</option>
                    {drivers
                      .filter((d) => d.active || d.id === trip.driver_id)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                          {d.active ? "" : " (inativo)"}
                        </option>
                      ))}
                  </select>
                  <select name="vehicle_id" defaultValue={trip.vehicle_id ?? ""} className={field} aria-label={`Veículo de ${routeName}`}>
                    <option value="">Sem veículo</option>
                    {vehicles
                      .filter((v) => v.active || v.id === trip.vehicle_id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {[v.name, v.plate].filter(Boolean).join(" · ")}
                          {v.active ? "" : " (inativo)"}
                        </option>
                      ))}
                  </select>
                  <button type="submit" className="h-8 rounded-md bg-[#6b5be6] px-3 text-sm font-medium text-white hover:bg-[#5a4bd1]">
                    Salvar
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* motoristas */}
        <section className={card}>
          <header className="border-b border-neutral-100 px-5 py-4">
            <h2 className="text-base font-medium text-neutral-900">Motoristas</h2>
          </header>
          <ul className="divide-y divide-neutral-100">
            {drivers.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-medium ${d.active ? "text-neutral-900" : "text-neutral-400 line-through"}`}>{d.name}</p>
                  {d.phone && <p className="text-xs text-neutral-400">{d.phone}</p>}
                  <p className="text-xs text-neutral-400">
                    {usernameOf.has(d.id) ? <>App: usuário <span className="font-medium text-neutral-600">{usernameOf.get(d.id)}</span></> : "Sem acesso ao app"}
                  </p>
                </div>
                <details className="group relative">
                  <summary className={`${small} cursor-pointer list-none`}>{usernameOf.has(d.id) ? "Acesso" : "Criar acesso"}</summary>
                  <div className="absolute right-0 z-10 mt-1 w-72 rounded-xl border border-neutral-200 bg-white p-3 shadow-lg">
                    <form action={saveDriverLogin} className="space-y-2">
                      <input type="hidden" name="driver_id" value={d.id} />
                      <input name="username" defaultValue={usernameOf.get(d.id) ?? ""} placeholder="Usuário (ex.: carlos)" required autoCapitalize="none" className={`${field} w-full`} />
                      <input
                        name="password"
                        type="text"
                        autoComplete="off"
                        placeholder={usernameOf.has(d.id) ? "Nova senha (vazio mantém a atual)" : "Senha (mín. 6 caracteres)"}
                        required={!usernameOf.has(d.id)}
                        className={`${field} w-full`}
                      />
                      <button type="submit" className="h-8 w-full rounded-md bg-[#6b5be6] text-sm font-medium text-white hover:bg-[#5a4bd1]">
                        Salvar acesso
                      </button>
                    </form>
                    {usernameOf.has(d.id) && (
                      <form action={removeDriverLogin} className="mt-2">
                        <input type="hidden" name="driver_id" value={d.id} />
                        <button type="submit" className="w-full text-center text-xs text-red-600 hover:underline">
                          Remover acesso ao app
                        </button>
                      </form>
                    )}
                  </div>
                </details>
                <form action={setDriverActive}>
                  <input type="hidden" name="driver_id" value={d.id} />
                  <input type="hidden" name="active" value={d.active ? "false" : "true"} />
                  <button type="submit" className={small}>
                    {d.active ? "Desativar" : "Reativar"}
                  </button>
                </form>
                <form action={deleteDriver}>
                  <input type="hidden" name="driver_id" value={d.id} />
                  <button type="submit" className={`${small} hover:border-red-200 hover:text-red-600`}>
                    Excluir
                  </button>
                </form>
              </li>
            ))}
            {drivers.length === 0 && <li className="px-5 py-4 text-sm text-neutral-400">Nenhum motorista cadastrado.</li>}
          </ul>
          <form action={createDriver} className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-5 py-3">
            <input name="name" placeholder="Nome do motorista" required minLength={2} maxLength={80} className={`${field} min-w-[10rem] flex-1`} />
            <input name="phone" placeholder="Telefone" maxLength={30} className={`${field} w-36`} />
            <button type="submit" className="h-8 rounded-md bg-[#6b5be6] px-3 text-sm font-medium text-white hover:bg-[#5a4bd1]">
              Cadastrar
            </button>
          </form>
        </section>

        {/* veículos */}
        <section className={card}>
          <header className="border-b border-neutral-100 px-5 py-4">
            <h2 className="text-base font-medium text-neutral-900">Veículos</h2>
          </header>
          <ul className="divide-y divide-neutral-100">
            {vehicles.map((v) => (
              <li key={v.id} className="flex items-center gap-3 px-5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-medium ${v.active ? "text-neutral-900" : "text-neutral-400 line-through"}`}>{v.name}</p>
                  {v.plate && <p className="text-xs text-neutral-400">{v.plate}</p>}
                </div>
                <form action={setVehicleActive}>
                  <input type="hidden" name="vehicle_id" value={v.id} />
                  <input type="hidden" name="active" value={v.active ? "false" : "true"} />
                  <button type="submit" className={small}>
                    {v.active ? "Desativar" : "Reativar"}
                  </button>
                </form>
                <form action={deleteVehicle}>
                  <input type="hidden" name="vehicle_id" value={v.id} />
                  <button type="submit" className={`${small} hover:border-red-200 hover:text-red-600`}>
                    Excluir
                  </button>
                </form>
              </li>
            ))}
            {vehicles.length === 0 && <li className="px-5 py-4 text-sm text-neutral-400">Nenhum veículo cadastrado.</li>}
          </ul>
          <form action={createVehicle} className="flex flex-wrap items-center gap-2 border-t border-neutral-100 px-5 py-3">
            <input name="name" placeholder="Veículo (ex.: Baú 01)" required minLength={2} maxLength={80} className={`${field} min-w-[10rem] flex-1`} />
            <input name="plate" placeholder="Placa" maxLength={12} className={`${field} w-28 uppercase`} />
            <button type="submit" className="h-8 rounded-md bg-[#6b5be6] px-3 text-sm font-medium text-white hover:bg-[#5a4bd1]">
              Cadastrar
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
