import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/server";
import { RouteForm } from "@/components/admin/route-form";
import { UnitFilter } from "@/components/orders/unit-filter";
import { WeeklyScheduleEditor } from "@/components/admin/weekly-schedule-editor";
import { CarDefaults } from "@/components/admin/car-defaults";
import { createAdminClient } from "@/lib/supabase/admin";
import { CARS } from "@/lib/logistics/cars";
import { saveUnitSchedule } from "./actions";
import { BRAND_ACCENT, BRANDS, SHEET_THEME, parseBrand, sheetVars } from "@/lib/stores/brand";
import { FabriBrandLogo } from "@/components/layout/fabri-brand-logo";
import { BrandWordmark } from "@/components/layout/brand-wordmark";
import Link from "next/link";
import { formatBrDate, fortalezaDateISO, weekdayOfISODate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type {
  DeliveryRoute,
  LogisticsCar,
  LogisticsDriver,
  LogisticsVehicle,
  ProductionUnit,
  Store,
  StoreDeliveryDay,
} from "@/lib/types/database.types";

export default async function RotasPage({
  searchParams,
}: {
  searchParams: Promise<{ unit?: string; marca?: string }>;
}) {
  const { unit: unitParam, marca } = await searchParams;
  const supabase = await createClient();

  const [{ data: routes }, { data: units }, { data: allStores }] = await Promise.all([
    supabase.from("delivery_routes").select("*").order("name"),
    supabase.from("production_units").select("*").order("slug"),
    supabase.from("stores").select("*").order("name"),
  ]);

  const unitsList = (units ?? []) as ProductionUnit[];
  const routesList = (routes ?? []) as DeliveryRoute[];
  const storesList = (allStores ?? []) as Store[];

  const activeUnitSlug = unitParam ?? "osorio-de-paiva";
  const activeUnit = unitsList.find((u) => u.slug === activeUnitSlug);

  // Osório: "Todas as marcas" (as duas juntas, uma grade por carro, é o que vai para a Logística) e uma subaba por marca
  const isOsorio = activeUnit?.slug === "osorio-de-paiva";
  const activeBrand = isOsorio ? parseBrand(marca) : null;
  const byCar = isOsorio && !activeBrand;
  const unitRouteIds = new Set(
    routesList.filter((r) => r.unit_id === activeUnit?.id && (!activeBrand || r.brand === activeBrand)).map((r) => r.id)
  );
  // a folha impressa: Osório usa a marca da aba; Rui mistura as duas marcas, então fica na paleta do Empório do Pão e as lojas EC saem na cor do Café
  const printBrand = activeBrand ?? "pao";
  const unitStores = storesList.filter((s) => unitRouteIds.has(s.route_id));
  const storeIds = unitStores.map((s) => s.id);

  const { data: deliveryDays } = storeIds.length
    ? await supabase.from("store_delivery_days").select("*").in("store_id", storeIds)
    : { data: [] as StoreDeliveryDay[] };

  // motorista e veículo fixos de cada carro (tabelas da Logística, lidas pelo servidor: quem tem Rotas pode não ter Logística)
  const carHeaders: Record<number, React.ReactNode> = {};
  if (byCar) {
    const admin = createAdminClient();
    const [{ data: cars }, { data: drivers }, { data: vehicles }] = await Promise.all([
      admin.from("logistics_cars").select("*"),
      admin.from("logistics_drivers").select("*").order("name"),
      admin.from("logistics_vehicles").select("*").order("name"),
    ]);
    for (const car of CARS) {
      const current = ((cars ?? []) as LogisticsCar[]).find((c) => c.car === car);
      carHeaders[car] = (
        <CarDefaults
          car={car}
          driverId={current?.driver_id ?? null}
          vehicleId={current?.vehicle_id ?? null}
          drivers={((drivers ?? []) as LogisticsDriver[])
            .filter((d) => d.active || d.id === current?.driver_id)
            .map((d) => ({ id: d.id, label: d.name }))}
          vehicles={((vehicles ?? []) as LogisticsVehicle[])
            .filter((v) => v.active || v.id === current?.vehicle_id)
            .map((v) => ({ id: v.id, label: [v.name, v.plate].filter(Boolean).join(" · ") }))}
        />
      );
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader className="print:hidden" title="Rotas de entrega" subtitle="Dias de entrega e prazos de cada rota." />

      {unitsList.length > 0 && (
        <div className="print:hidden">
          <UnitFilter units={unitsList} active={activeUnitSlug} basePath="/admin/rotas" />
        </div>
      )}

      {isOsorio && (
        <div className="flex gap-1 border-b border-neutral-200 print:hidden">
          <Link
            href="/admin/rotas?unit=osorio-de-paiva"
            className={cn(
              "border-b-2 px-3 py-2 text-sm",
              byCar ? "border-[#6b5be6] font-bold text-neutral-700" : "border-transparent font-medium text-neutral-500 hover:text-neutral-800"
            )}
          >
            Todas as marcas
          </Link>
          {BRANDS.map((b) => (
            <Link
              key={b.key}
              href={`/admin/rotas?unit=osorio-de-paiva&marca=${b.key}`}
              className={cn(
                "border-b-2 px-3 py-2 text-sm",
                activeBrand === b.key ? "font-bold text-neutral-700" : "border-transparent font-medium text-neutral-500 hover:text-neutral-800"
              )}
              style={activeBrand === b.key ? { borderColor: BRAND_ACCENT[b.key] } : undefined}
            >
              Rota {b.label}
            </Link>
          ))}
        </div>
      )}

      {/* Osório: a folha impressa usa as cores da marca da aba (Empório do Pão em marrom, Empório Café em verde-oliva) */}
      <div style={sheetVars(printBrand)}>
        {/* cabeçalho da folha impressa: marca Fabri, o que é a folha e de qual rota */}
        <header className={cn("mb-4 hidden items-center pb-3 print:grid", activeBrand ? "grid-cols-[1fr_auto_1fr]" : "justify-between print:flex")} style={{ borderBottom: "0.5mm solid var(--sheet-main, #6b5be6)" }}>
          <FabriBrandLogo brand={printBrand} heightMm={9} />
          <div className={activeBrand ? "text-center" : "text-right"}>
            <h1 className="text-[5mm] font-semibold leading-tight text-neutral-900" style={{ color: SHEET_THEME[printBrand].dark }}>Rotas de entrega</h1>
            <p className="text-[3.2mm] text-[#6b7390]">
              {[activeUnit?.name, activeBrand ? BRANDS.find((b) => b.key === activeBrand)?.label : byCar ? "Todas as marcas" : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {!activeBrand && (
              <p className="mt-0.5 flex items-center justify-end gap-3 text-[2.8mm] text-[#6b7390]">
                <span className="flex items-center gap-1"><span className="inline-block h-[2.4mm] w-[2.4mm] rounded-sm [-webkit-print-color-adjust:exact] [print-color-adjust:exact]" style={{ backgroundColor: SHEET_THEME.pao.main }} />Empório do Pão</span>
                <span className="flex items-center gap-1"><span className="inline-block h-[2.4mm] w-[2.4mm] rounded-sm [-webkit-print-color-adjust:exact] [print-color-adjust:exact]" style={{ backgroundColor: SHEET_THEME.cafe.main }} />Empório Café</span>
              </p>
            )}
          </div>
          {activeBrand && (
            <div className="justify-self-end">
              <BrandWordmark brand={activeBrand} heightMm={13} />
            </div>
          )}
        </header>
        <h2 className="mb-2 text-sm font-semibold text-neutral-900 print:hidden">
          Dias de entrega
          {activeBrand && <span className="font-normal text-neutral-500"> — {BRANDS.find((b) => b.key === activeBrand)?.label}</span>}
          {byCar && <span className="font-normal text-neutral-500"> — Todas as marcas</span>}
        </h2>
        {byCar && (
          <p className="mb-3 text-xs text-neutral-500 print:hidden">
            É daqui que a Logística monta a rota de cada carro. O que entrar ou sair aqui vale também para a aba da marca
            O número em cada loja é a ordem das paradas.
          </p>
        )}
        {unitStores.length === 0 ? (
          <p className="text-sm text-neutral-500">
            {activeBrand
              ? `Nenhuma loja nas rotas do ${BRANDS.find((b) => b.key === activeBrand)?.label} ainda. Cadastre ou edite a loja em Lojas e escolha uma rota desta marca.`
              : "Nenhuma loja cadastrada nesta unidade ainda."}
          </p>
        ) : (
          <WeeklyScheduleEditor
            // each unit has its own schedule: switching the tab must start the editor again, never keep the other unit's days on screen
            key={`${activeUnit?.id ?? "none"}:${activeBrand ?? ""}`}
            unitId={activeUnit?.id ?? ""}
            brand={activeBrand ?? undefined}
            byCar={byCar}
            carHeaders={carHeaders}
            today={weekdayOfISODate(fortalezaDateISO())}
            cookChillEnabled={isOsorio}
            stores={unitStores.map((s) => ({ id: s.id, name: s.name }))}
            initialEntries={(deliveryDays ?? []) as StoreDeliveryDay[]}
            saveAction={saveUnitSchedule}
          />
        )}
      </div>

      <p className="hidden text-center text-[2.8mm] text-[#6b7390] print:block">
        Fabri · Sistema de gestão · Emitido em {formatBrDate(fortalezaDateISO())}/{fortalezaDateISO().slice(0, 4)}
      </p>

      <details className="rounded-lg border border-neutral-200 bg-white print:hidden">
        <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium text-neutral-700">
          Gerenciar rotas cadastradas
        </summary>
        <div className="space-y-4 border-t border-neutral-100 p-4">
          <ul className="grid gap-2 sm:grid-cols-2">
            {routesList
              .filter((r) => r.unit_id === activeUnit?.id && (!activeBrand || r.brand === activeBrand))
              .map((route) => (
                <li
                  key={route.id}
                  className="rounded-lg border border-neutral-200 bg-white p-3 text-sm font-medium text-neutral-900"
                >
                  {route.name}
                </li>
              ))}
          </ul>
          <RouteForm units={unitsList} defaultUnitId={activeUnit?.id} defaultBrand={activeBrand ?? undefined} />
        </div>
      </details>
    </div>
  );
}
